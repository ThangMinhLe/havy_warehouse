import fs from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_PORT } from "./config.js";
import { SyncService } from "./lib/syncService.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, "public");
const IMG_DIR = path.join(__dirname, "IMG");

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png"
};

const syncService = new SyncService();
const sseClients = new Set();

function sendJson(res, statusCode, data) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(JSON.stringify(data));
}

function broadcastSse(event, data) {
  const payload = `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  for (const client of sseClients) {
    client.write(payload);
  }
}

syncService.on("update", (state) => broadcastSse("report", state));
syncService.on("status", (status) => broadcastSse("status", status));

async function readJsonBody(req) {
  const chunks = [];
  for await (const chunk of req) {
    chunks.push(chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  return raw ? JSON.parse(raw) : {};
}

async function serveStatic(res, reqPath) {
  const relativePath = reqPath === "/" ? "index.html" : reqPath.replace(/^\/+/, "");
  const baseDir = relativePath.startsWith("IMG/")
    ? IMG_DIR
    : PUBLIC_DIR;
  const baseRelativePath = relativePath.startsWith("IMG/")
    ? relativePath.slice("IMG/".length)
    : relativePath;
  const safePath = path.normalize(path.join(baseDir, baseRelativePath));
  if (!safePath.startsWith(baseDir)) {
    res.writeHead(403);
    res.end("Forbidden");
    return;
  }

  try {
    const content = await fs.readFile(safePath);
    const ext = path.extname(safePath).toLowerCase();
    res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
    res.end(content);
  } catch {
    res.writeHead(404);
    res.end("Not Found");
  }
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const { pathname } = url;

  if (pathname === "/health") {
    sendJson(res, 200, {
      status: "ok",
      syncMode: syncService.state.syncMode,
      lastSuccessAt: syncService.state.lastSuccessAt,
      clients: sseClients.size
    });
    return;
  }

  if (pathname === "/api/report" && req.method === "GET") {
    sendJson(res, 200, syncService.getPublicState());
    return;
  }

  if (pathname === "/api/sync" && req.method === "POST") {
    const state = await syncService.syncNow();
    sendJson(res, 200, state);
    return;
  }

  if (pathname === "/api/config" && req.method === "POST") {
    try {
      const body = await readJsonBody(req);
      syncService.setConfig(body);
      const state = await syncService.syncNow();
      sendJson(res, 200, state);
    } catch (err) {
      sendJson(res, 400, { error: err.message });
    }
    return;
  }

  if (pathname === "/api/events" && req.method === "GET") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache",
      Connection: "keep-alive"
    });
    res.write(`event: report\ndata: ${JSON.stringify(syncService.getPublicState())}\n\n`);
    sseClients.add(res);

    const heartbeat = setInterval(() => {
      res.write(": ping\n\n");
    }, 20000);

    req.on("close", () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
    return;
  }

  await serveStatic(res, pathname);
});

await syncService.init();

server.listen(DEFAULT_PORT, "127.0.0.1", () => {
  console.log(`Dashboard dang chay tai http://127.0.0.1:${DEFAULT_PORT}`);
});

const shutdown = () => {
  syncService.stop();
  server.close(() => process.exit(0));
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
