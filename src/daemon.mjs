import { spawn } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { collectSearchRoots, launchBrowser, loadPlaywright } from "./browser.mjs";
import { runProbe, runProbeBatch } from "./probe.mjs";

const DEFAULT_IDLE_MS = 300000;
const BIN_ENTRY_PATH = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "bin", "loupe.mjs");

export function getDaemonStatePath() {
    return process.env.LOUPE_DAEMON_STATE_PATH || path.join(os.tmpdir(), "loupe-daemon-state.json");
}

function readStateFile() {
    const statePath = getDaemonStatePath();
    if (!fs.existsSync(statePath)) {
        return null;
    }
    try {
        const parsed = JSON.parse(fs.readFileSync(statePath, "utf8"));
        if (!parsed || typeof parsed.port !== "number" || typeof parsed.token !== "string") {
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
}

function writeStateFile(state) {
    const statePath = getDaemonStatePath();
    const tempPath = `${statePath}.${process.pid}.tmp`;
    fs.writeFileSync(tempPath, JSON.stringify(state, null, 2), { encoding: "utf8", mode: 0o600 });
    fs.renameSync(tempPath, statePath);
}

function removeStateFile(expectedPid = null) {
    const statePath = getDaemonStatePath();
    if (!fs.existsSync(statePath)) {
        return;
    }
    try {
        if (expectedPid !== null) {
            const current = readStateFile();
            if (current && current.pid !== expectedPid) {
                return;
            }
        }
        fs.unlinkSync(statePath);
    } catch {
        // ignore cleanup race
    }
}

function requestDaemonJson(state, method, endpoint, body = null, timeoutMs = 60000) {
    return new Promise((resolve, reject) => {
        const payload = body === null ? null : Buffer.from(JSON.stringify(body), "utf8");
        const headers = {
            Authorization: `Bearer ${state.token}`,
        };
        if (payload !== null) {
            headers["Content-Type"] = "application/json";
            headers["Content-Length"] = String(payload.length);
        }
        const request = http.request(
            {
                hostname: "127.0.0.1",
                port: state.port,
                path: endpoint,
                method,
                headers,
                timeout: timeoutMs,
            },
            (response) => {
                const chunks = [];
                response.on("data", (chunk) => chunks.push(chunk));
                response.on("end", () => {
                    const text = Buffer.concat(chunks).toString("utf8");
                    let json = null;
                    try {
                        json = text ? JSON.parse(text) : {};
                    } catch {
                        reject(new Error(`Daemon returned invalid JSON (${response.statusCode})`));
                        return;
                    }
                    if ((response.statusCode || 500) >= 400) {
                        reject(new Error(json.error || `Daemon request failed (${response.statusCode})`));
                        return;
                    }
                    resolve(json);
                });
            }
        );
        request.on("timeout", () => {
            request.destroy(new Error(`Daemon request timed out after ${timeoutMs}ms`));
        });
        request.on("error", reject);
        if (payload !== null) {
            request.write(payload);
        }
        request.end();
    });
}

function readRequestBody(request) {
    return new Promise((resolve, reject) => {
        const chunks = [];
        request.on("data", (chunk) => chunks.push(chunk));
        request.on("end", () => {
            try {
                const text = Buffer.concat(chunks).toString("utf8");
                resolve(text ? JSON.parse(text) : {});
            } catch (error) {
                reject(error);
            }
        });
        request.on("error", reject);
    });
}

function sendJson(response, statusCode, payload) {
    const body = Buffer.from(JSON.stringify(payload), "utf8");
    response.writeHead(statusCode, {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Length": String(body.length),
    });
    response.end(body);
}

function waitMilliseconds(durationMs) {
    return new Promise((resolve) => setTimeout(resolve, durationMs));
}

export async function getDaemonStatus() {
    const state = readStateFile();
    if (!state) {
        return { running: false };
    }
    try {
        const health = await requestDaemonJson(state, "GET", "/health", null, 1500);
        return { running: true, ...health };
    } catch {
        removeStateFile(state.pid);
        return { running: false };
    }
}

export async function startDaemon() {
    const existing = await getDaemonStatus();
    if (existing.running) {
        return existing;
    }
    const child = spawn(process.execPath, [BIN_ENTRY_PATH, "daemon", "__serve"], {
        detached: true,
        stdio: "ignore",
        windowsHide: true,
        env: process.env,
    });
    child.unref();

    const deadline = Date.now() + 8000;
    while (Date.now() < deadline) {
        await waitMilliseconds(80);
        const status = await getDaemonStatus();
        if (status.running) {
            return status;
        }
    }
    throw new Error("Timed out waiting for loupe daemon to start.");
}

export async function stopDaemon() {
    const state = readStateFile();
    if (!state) {
        return { stopped: false, reason: "not-running" };
    }
    try {
        await requestDaemonJson(state, "POST", "/stop", {}, 3000);
    } catch {
        removeStateFile(state.pid);
        return { stopped: true, stale: true };
    }
    const deadline = Date.now() + 3000;
    while (Date.now() < deadline) {
        if (!readStateFile()) {
            return { stopped: true, pid: state.pid };
        }
        await waitMilliseconds(60);
    }
    removeStateFile(state.pid);
    return { stopped: true, pid: state.pid };
}

export async function runViaDaemon(payload, endpoint = "/probe") {
    await startDaemon();
    const state = readStateFile();
    if (!state) {
        throw new Error("Daemon state missing right after start.");
    }
    try {
        return await requestDaemonJson(state, "POST", endpoint, payload, 120000);
    } catch (error) {
        const message = String(error?.message || error);
        if (!/ECONNREFUSED|ECONNRESET|socket hang up/i.test(message)) {
            throw error;
        }
        removeStateFile(state.pid);
        await startDaemon();
        const freshState = readStateFile();
        return requestDaemonJson(freshState, "POST", endpoint, payload, 120000);
    }
}

export async function serveDaemon() {
    const configuredIdle = Number(process.env.LOUPE_DAEMON_IDLE_MS);
    const idleMs = Number.isFinite(configuredIdle) && configuredIdle > 0 ? configuredIdle : DEFAULT_IDLE_MS;
    const token = crypto.randomBytes(32).toString("hex");
    const startedAt = Date.now();
    let requestCount = 0;
    let shuttingDown = false;
    let browserPromise = null;
    let idleTimer = null;

    const getBrowser = async () => {
        if (!browserPromise) {
            const playwright = loadPlaywright(collectSearchRoots(process.cwd()));
            browserPromise = launchBrowser(playwright).then((launched) => {
                launched.on("disconnected", () => {
                    browserPromise = null;
                });
                return launched;
            });
        }
        return browserPromise;
    };

    const server = http.createServer();

    const shutdown = async () => {
        if (shuttingDown) {
            return;
        }
        shuttingDown = true;
        clearTimeout(idleTimer);
        removeStateFile(process.pid);
        server.close();
        if (browserPromise) {
            try {
                const browser = await browserPromise;
                await browser.close();
            } catch {
                // ignore browser shutdown error
            }
        }
        process.exit(0);
    };

    const resetIdleTimer = () => {
        clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
            shutdown();
        }, idleMs);
        idleTimer.unref?.();
    };

    server.on("request", async (request, response) => {
        const authHeader = request.headers.authorization || "";
        if (authHeader !== `Bearer ${token}`) {
            sendJson(response, 401, { error: "Unauthorized" });
            return;
        }
        resetIdleTimer();
        const pathname = (request.url || "/").split("?")[0];

        if (request.method === "GET" && pathname === "/health") {
            sendJson(response, 200, {
                ok: true,
                pid: process.pid,
                port: server.address().port,
                startedAt,
                requests: requestCount,
                idleMs,
            });
            return;
        }

        if (request.method === "POST" && pathname === "/stop") {
            sendJson(response, 200, { ok: true });
            setImmediate(() => shutdown());
            return;
        }

        if (request.method === "POST" && (pathname === "/probe" || pathname === "/batch")) {
            requestCount += 1;
            try {
                const payload = await readRequestBody(request);
                const browser = await getBrowser();
                if (pathname === "/probe") {
                    const result = await runProbe({ ...payload, browser, onProgress: null });
                    sendJson(response, 200, result);
                } else {
                    const result = await runProbeBatch(payload.targets || [], {
                        ...(payload.options || {}),
                        browser,
                        onProgress: null,
                    });
                    sendJson(response, 200, result);
                }
            } catch (error) {
                sendJson(response, 400, { error: error.message });
            }
            return;
        }

        sendJson(response, 404, { error: `Unknown endpoint ${pathname}` });
    });

    await new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(0, "127.0.0.1", resolve);
    });

    const address = server.address();
    writeStateFile({ pid: process.pid, port: address.port, token, startedAt });
    process.on("SIGINT", () => shutdown());
    process.on("SIGTERM", () => shutdown());
    resetIdleTimer();
    await getBrowser().catch(() => {});
}
