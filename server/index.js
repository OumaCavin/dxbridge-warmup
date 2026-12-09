import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { createApi } from "./api.js";
import { createDatabase, createStore } from "./db.js";
import { hashPassword } from "./auth.js";
import { parseCookies, securityHeaders } from "./http.js";

const here = fileURLToPath(new URL(".", import.meta.url));
const DEFAULT_PUBLIC_DIR = resolve(here, "..", "public");

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".ico": "image/x-icon",
  ".webmanifest": "application/manifest+json",
  ".txt": "text/plain; charset=utf-8"
};

export function createApp(options = {}) {
  const dbFile = options.dbFile ?? process.env.DATABASE_FILE ?? "./data/app.db";
  const publicDir = resolve(options.publicDir ?? DEFAULT_PUBLIC_DIR);
  const secureCookies = options.secureCookies ?? process.env.SECURE_COOKIES !== "false";
  const sessionSeconds = options.sessionSeconds ?? Number(process.env.SESSION_DAYS ?? 7) * 86400;

  const db = createDatabase(dbFile);
  const store = createStore(db);
  const api = createApi({ store, sessionSeconds, secureCookies });

  async function serveStatic(req, res, pathname) {
    const relative = normalize(pathname).replace(/^(\.\.[/\\])+/, "");
    const filePath = join(publicDir, relative);
    if (!filePath.startsWith(publicDir)) {
      res.writeHead(403).end("Forbidden");
      return;
    }
    let info;
    try {
      info = await stat(filePath);
    } catch {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not found");
      return;
    }
    if (!info.isFile()) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not found");
      return;
    }
    const body = await readFile(filePath);
    const type = CONTENT_TYPES[extname(filePath).toLowerCase()] ?? "application/octet-stream";
    res.writeHead(200, {
      "Content-Type": type,
      "Content-Length": body.length,
      "Cache-Control": type.startsWith("text/html") ? "no-cache" : "public, max-age=300"
    });
    if (req.method === "HEAD") {
      res.end();
      return;
    }
    res.end(body);
  }

  async function handle(req, res) {
    securityHeaders(res);
    req.cookies = parseCookies(req.headers.cookie);

    const url = new URL(req.url, `http://${req.headers.host ?? "localhost"}`);
    const path = url.pathname;

    if (path.startsWith("/api/")) {
      await api.dispatch(req, res, url);
      return;
    }

    const { user } = api.currentSession(req);

    if (path === "/login") {
      if (user) {
        res.writeHead(302, { Location: "/" }).end();
        return;
      }
      await serveStatic(req, res, "/index.html");
      return;
    }

    if (path === "/" || path === "/app" || path === "/app/") {
      if (!user) {
        res.writeHead(302, { Location: "/login" }).end();
        return;
      }
      await serveStatic(req, res, "/index.html");
      return;
    }

    if (path === "/healthz") {
      res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: true }));
      return;
    }

    await serveStatic(req, res, path);
  }

  const server = http.createServer((req, res) => {
    handle(req, res).catch(() => {
      if (!res.headersSent) {
        res.writeHead(500, { "Content-Type": "application/json; charset=utf-8" });
        res.end(JSON.stringify({ error: { code: "server_error", message: "Something went wrong." } }));
      } else {
        res.end();
      }
    });
  });

  const timer = setInterval(() => {
    try {
      store.purgeExpiredSessions();
    } catch {
      /* the next request will surface any real problem */
    }
  }, 3600 * 1000);
  timer.unref?.();

  return {
    server,
    store,
    async listen(port = 0, host = "127.0.0.1") {
      await new Promise((resolveListen) => server.listen(port, host, resolveListen));
      return server.address();
    },
    async close() {
      clearInterval(timer);
      await new Promise((resolveClose) => server.close(resolveClose));
      db.close();
    }
  };
}

export async function seedDemoUser(store, { email, username, password }) {
  const existing = store.findUserByEmail(email.toLowerCase());
  if (existing) {
    return { created: false, user: existing };
  }
  const passwordHash = await hashPassword(password);
  const user = store.createUser({ email: email.toLowerCase(), username, passwordHash });
  return { created: true, user };
}

export async function seedDemoData(store, userId) {
  const list = store.createList(userId, "Site preparation");
  store.createItem(userId, list.id, "Confirm the pilot facility roster", "2026-12-20");
  store.createItem(userId, list.id, "Print the triage worklist forms", "2026-12-18");
  const done = store.createItem(userId, list.id, "Book the partner context call");
  store.updateItem(userId, done.id, { done: true });

  const second = store.createList(userId, "Follow-ups");
  store.createItem(userId, second.id, "Chase the outstanding specimen results", "2026-12-16");
  store.createItem(userId, second.id, "Update the county contact list");
  return { list, second };
}
