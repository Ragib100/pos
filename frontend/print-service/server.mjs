import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

import {
  buildDrawerKickBytes,
  buildReceiptBytes,
  buildTestPrintBytes,
  emulateEscPos,
  normalizePaperWidth,
} from "./escpos.mjs";
import { checkLatestRelease } from "./updater.mjs";

export const SERVICE_VERSION = "0.1.0";
export const DEFAULT_PORT = 19100;
const MAX_BODY_BYTES = 256 * 1024;

function safeEqual(a, b) {
  const left = Buffer.from(String(a || ""), "utf8");
  const right = Buffer.from(String(b || ""), "utf8");
  if (left.length !== right.length || left.length === 0) return false;
  return crypto.timingSafeEqual(left, right);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error("BODY_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (chunks.length === 0) return resolve({});
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });
    req.on("error", reject);
  });
}

/** Sends raw ESC/POS bytes to a LAN thermal printer over TCP (default port 9100). */
export function sendToNetworkPrinter(bytes, host, port = 9100, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const socket = net.createConnection({ host, port });
    socket.setTimeout(timeoutMs);
    socket.on("connect", () => {
      socket.write(Buffer.from(bytes), () => {
        socket.end();
        resolve({ transport: "network", host, port, bytes: bytes.length });
      });
    });
    socket.on("timeout", () => {
      socket.destroy();
      reject(new Error(`Printer at ${host}:${port} timed out`));
    });
    socket.on("error", (err) => {
      socket.destroy();
      reject(err);
    });
  });
}

/** Sends raw ESC/POS bytes to a USB device path or Windows shared printer path. */
export function sendToUsbPrinter(bytes, devicePath) {
  return new Promise((resolve, reject) => {
    if (!devicePath) return reject(new Error("USB printer path is required"));
    fs.writeFile(devicePath, Buffer.from(bytes), (err) => {
      if (err) return reject(err);
      resolve({ transport: "usb", devicePath, bytes: bytes.length });
    });
  });
}

/**
 * Emulator transport (D-059): writes raw ESC/POS bytes (.bin) and rendered text preview (.txt)
 * to `outputDir`, and returns the emulated receipt structure.
 */
export function writeEmulatorOutput(bytes, paperWidth, outputDir) {
  const emulated = emulateEscPos(bytes, paperWidth);
  let file = null;
  if (outputDir) {
    fs.mkdirSync(outputDir, { recursive: true });
    const stamp = `${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
    const binPath = path.join(outputDir, `receipt-${stamp}.bin`);
    const txtPath = path.join(outputDir, `receipt-${stamp}.txt`);
    fs.writeFileSync(binPath, Buffer.from(bytes));
    fs.writeFileSync(txtPath, emulated.text, "utf8");
    file = txtPath;
  }
  return { transport: "emulator", file, ...emulated };
}

/**
 * Creates the local print service HTTP server (D-065).
 * Listens on 127.0.0.1 by default (or LAN IP when relayMode is enabled for Android tablets).
 */
export function createPrintServer(options = {}) {
  const token = options.token || crypto.randomBytes(24).toString("hex");
  const allowedOrigins = new Set(
    options.allowedOrigins || [
      "http://localhost:3000",
      "http://localhost:3100",
      "http://127.0.0.1:3000",
      "http://127.0.0.1:3100",
    ],
  );
  const emulatorDir = options.emulatorDir ?? null;
  const repoSlug = options.githubRepo || "Ragib100/pos";

  const dispatch = async (bytes, paperWidth, target) => {
    const type = target?.type || "emulator";
    if (type === "network") {
      if (!target.host) throw new Error("Network printer host is required");
      return sendToNetworkPrinter(bytes, target.host, Number(target.port || 9100));
    }
    if (type === "usb") {
      return sendToUsbPrinter(bytes, target.devicePath);
    }
    return writeEmulatorOutput(bytes, paperWidth, emulatorDir);
  };

  const server = http.createServer(async (req, res) => {
    const origin = req.headers.origin;
    if (origin) {
      if (!allowedOrigins.has(origin)) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "ORIGIN_NOT_ALLOWED" }));
        return;
      }
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
      res.setHeader("Access-Control-Allow-Headers", "Content-Type, X-Print-Token");
    }

    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = new URL(req.url || "/", "http://127.0.0.1");

    if (req.method === "GET" && url.pathname === "/health") {
      res.writeHead(200, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: true, version: SERVICE_VERSION, mode: "ready" }));
      return;
    }

    // All operational endpoints require the per-device pairing token (D-065).
    const provided = req.headers["x-print-token"];
    if (!safeEqual(provided, token)) {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "INVALID_TOKEN" }));
      return;
    }

    try {
      if (req.method === "GET" && url.pathname === "/printers") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            ok: true,
            transports: ["emulator", "network", "usb"],
            version: SERVICE_VERSION,
          }),
        );
        return;
      }

      if (req.method === "POST" && url.pathname === "/print/receipt") {
        const body = await readJsonBody(req);
        if (!body.receipt) {
          res.writeHead(400, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: false, error: "RECEIPT_REQUIRED" }));
          return;
        }
        const paperWidth = normalizePaperWidth(
          body.paperWidth ?? body.receipt?.template?.paper_width,
        );
        const bytes = buildReceiptBytes(body.receipt, {
          paperWidth,
          openDrawer: Boolean(body.openDrawer),
          cut: body.cut !== false,
        });
        const result = await dispatch(bytes, paperWidth, body.target);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, ...result }));
        return;
      }

      if (req.method === "POST" && url.pathname === "/print/test") {
        const body = await readJsonBody(req);
        const paperWidth = normalizePaperWidth(body.paperWidth);
        const bytes = buildTestPrintBytes({
          paperWidth,
          openDrawer: Boolean(body.openDrawer),
          shopName: body.shopName,
        });
        const result = await dispatch(bytes, paperWidth, body.target);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, ...result }));
        return;
      }

      if (req.method === "POST" && url.pathname === "/drawer/open") {
        const body = await readJsonBody(req);
        const bytes = buildDrawerKickBytes();
        const result = await dispatch(bytes, "80mm", body.target);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, ...result }));
        return;
      }

      if (req.method === "GET" && url.pathname === "/update/check") {
        const update = await checkLatestRelease(repoSlug, SERVICE_VERSION);
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, ...update }));
        return;
      }

      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "NOT_FOUND" }));
    } catch (error) {
      const message = error instanceof Error ? error.message : "PRINT_ERROR";
      const status = message === "INVALID_JSON" || message === "BODY_TOO_LARGE" ? 400 : 500;
      res.writeHead(status, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: message }));
    }
  });

  return { server, token };
}

function loadOrCreateConfig(configPath) {
  if (fs.existsSync(configPath)) {
    return JSON.parse(fs.readFileSync(configPath, "utf8"));
  }
  const created = {
    token: crypto.randomBytes(24).toString("hex"),
    port: DEFAULT_PORT,
    bindHost: "127.0.0.1",
    allowedOrigins: [
      "http://localhost:3000",
      "http://localhost:3100",
      "http://127.0.0.1:3000",
      "http://127.0.0.1:3100",
    ],
  };
  fs.mkdirSync(path.dirname(configPath), { recursive: true });
  fs.writeFileSync(configPath, JSON.stringify(created, null, 2), "utf8");
  return created;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const baseDir = process.env.PRINT_SERVICE_HOME || path.dirname(fileURLToPath(import.meta.url));
  const config = loadOrCreateConfig(path.join(baseDir, "config.json"));
  const host = process.env.BIND_HOST || config.bindHost || "127.0.0.1";
  const port = Number(process.env.PORT || config.port || DEFAULT_PORT);
  const origins = process.env.ALLOWED_ORIGINS
    ? process.env.ALLOWED_ORIGINS.split(",").map((s) => s.trim())
    : config.allowedOrigins;
  const { server, token } = createPrintServer({
    token: process.env.PRINT_TOKEN || config.token,
    allowedOrigins: origins,
    emulatorDir: path.join(baseDir, "emulator-output"),
  });
  server.listen(port, host, () => {
    console.log(`POS print service v${SERVICE_VERSION} listening on http://${host}:${port}`);
    console.log(`Pairing token (stored in config.json): ${token}`);
  });
}
