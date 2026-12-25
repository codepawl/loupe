import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { MIME_TYPES } from "./constants.mjs";

export function startStaticDirectoryServer(directoryPath) {
    const rootDirectory = path.resolve(directoryPath);
    if (!fs.existsSync(rootDirectory) || !fs.statSync(rootDirectory).isDirectory()) {
        throw new Error(`Directory not found: ${rootDirectory}`);
    }

    return new Promise((resolveServer, rejectServer) => {
        const server = http.createServer((request, response) => {
            const rawUrl = (request.url || "/").split("?")[0];
            if (rawUrl === "/favicon.ico") {
                response.writeHead(204);
                response.end();
                return;
            }
            const relativePath = rawUrl === "/" ? "index.html" : decodeURIComponent(rawUrl.replace(/^\/+/, ""));
            const targetPath = path.resolve(rootDirectory, relativePath);
            const relativePathToRoot = path.relative(rootDirectory, targetPath);
            if (
                relativePathToRoot.startsWith("..") ||
                path.isAbsolute(relativePathToRoot) ||
                !fs.existsSync(targetPath) ||
                fs.statSync(targetPath).isDirectory()
            ) {
                response.writeHead(404);
                response.end("Not found");
                return;
            }
            const extension = path.extname(targetPath).toLowerCase();
            response.writeHead(200, { "Content-Type": MIME_TYPES[extension] || "application/octet-stream" });
            fs.createReadStream(targetPath).pipe(response);
        });
        server.once("error", rejectServer);
        server.listen(0, "127.0.0.1", () => {
            const address = server.address();
            resolveServer({
                url: `http://127.0.0.1:${address.port}`,
                close: () => server.close(),
            });
        });
    });
}

export function startStaticFileServer(filePath) {
    const resolvedFile = path.resolve(filePath);
    if (!fs.existsSync(resolvedFile)) {
        throw new Error(`File not found: ${resolvedFile}`);
    }
    const rootDirectory = path.dirname(resolvedFile);
    const entryName = path.basename(resolvedFile);

    return new Promise((resolveServer, rejectServer) => {
        const server = http.createServer((request, response) => {
            const rawUrl = (request.url || "/").split("?")[0];
            if (rawUrl === "/favicon.ico") {
                response.writeHead(204);
                response.end();
                return;
            }
            const relativePath = rawUrl === "/" ? entryName : decodeURIComponent(rawUrl.replace(/^\/+/, ""));
            const targetPath = path.resolve(rootDirectory, relativePath);
            const relativePathToRoot = path.relative(rootDirectory, targetPath);
            if (relativePathToRoot.startsWith("..") || path.isAbsolute(relativePathToRoot) || !fs.existsSync(targetPath) || fs.statSync(targetPath).isDirectory()) {
                response.writeHead(404);
                response.end("Not found");
                return;
            }
            const extension = path.extname(targetPath).toLowerCase();
            response.writeHead(200, { "Content-Type": MIME_TYPES[extension] || "application/octet-stream" });
            fs.createReadStream(targetPath).pipe(response);
        });
        server.once("error", rejectServer);
        server.listen(0, "127.0.0.1", () => {
            const address = server.address();
            const origin = `http://127.0.0.1:${address.port}`;
            resolveServer({
                url: `${origin}/${encodeURIComponent(entryName)}`,
                close: () => server.close(),
            });
        });
    });
}
