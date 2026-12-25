import { spawn, spawnSync } from "node:child_process";

const LOCAL_URL_PATTERN = /https?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\]):(\d{2,5})(?:\/[^\s"'<>)]*)?/i;
const MAX_LOG_LINES = 40;

function normalizeLocalUrl(rawUrl) {
    return String(rawUrl || "").replace("://0.0.0.0:", "://127.0.0.1:").replace("://[::1]:", "://127.0.0.1:");
}

function appendLogLines(buffer, chunk) {
    const text = String(chunk || "");
    const lines = text.split(/\r?\n/).filter((line) => line.trim().length > 0);
    for (const line of lines) {
        buffer.push(line.replace(/\x1b\[[0-9;]*m/g, "").trim());
        if (buffer.length > MAX_LOG_LINES) {
            buffer.shift();
        }
    }
}

async function isUrlReachable(targetUrl, timeoutMs = 1500) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
        const response = await fetch(targetUrl, { method: "GET", signal: controller.signal, redirect: "manual" });
        return response.status >= 100 && response.status < 500;
    } catch {
        return false;
    } finally {
        clearTimeout(timer);
    }
}

function killProcessTree(child) {
    if (!child || child.exitCode !== null || !child.pid) {
        return;
    }
    try {
        if (process.platform === "win32") {
            spawnSync("taskkill", ["/T", "/F", "/PID", String(child.pid)], { stdio: "ignore" });
        } else {
            try {
                process.kill(-child.pid, "SIGTERM");
            } catch {
                child.kill("SIGTERM");
            }
        }
    } catch {
        // Ignore termination failures if process already exited.
    }
}

export async function startManagedServer({ command, url = "", cwd = process.cwd(), timeoutMs = 30000 } = {}) {
    if (!command || typeof command !== "string" || !command.trim()) {
        throw new Error("Pass a non-empty command to --serve.");
    }

    const logs = [];
    let discoveredUrl = url ? normalizeLocalUrl(url) : "";
    let childExited = false;
    let exitCode = null;

    const child = spawn(command, {
        cwd,
        shell: true,
        detached: process.platform !== "win32",
        stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, FORCE_COLOR: "0" },
    });

    const handleChunk = (chunk) => {
        appendLogLines(logs, chunk);
        if (!discoveredUrl) {
            const match = LOCAL_URL_PATTERN.exec(String(chunk || ""));
            if (match) {
                discoveredUrl = normalizeLocalUrl(match[0]);
            }
        }
    };

    child.stdout?.on("data", handleChunk);
    child.stderr?.on("data", handleChunk);
    child.once("exit", (code) => {
        childExited = true;
        exitCode = code;
    });

    const deadline = Date.now() + Math.max(2000, timeoutMs);
    while (Date.now() < deadline) {
        if (childExited) {
            const tail = logs.slice(-15).join("\n");
            throw new Error(`--serve command exited early (code=${exitCode}): ${command}${tail ? `\n${tail}` : ""}`);
        }
        if (discoveredUrl && (await isUrlReachable(discoveredUrl, 1200))) {
            return {
                url: discoveredUrl,
                pid: child.pid,
                logs,
                close() {
                    killProcessTree(child);
                },
            };
        }
        await new Promise((resolve) => setTimeout(resolve, 200));
    }

    killProcessTree(child);
    const tail = logs.slice(-15).join("\n");
    throw new Error(
        `--serve timed out after ${timeoutMs}ms waiting for ${discoveredUrl || "a localhost URL"} from "${command}".${tail ? `\n${tail}` : ""}`
    );
}
