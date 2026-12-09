import {
  HttpError,
  clearSessionCookie,
  readJsonBody,
  sameOrigin,
  sendError,
  sendJson,
  sessionCookie
} from "./http.js";
import { fakeVerify, hashPassword, verifyPassword } from "./auth.js";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_NAME = 80;
const MAX_TEXT = 200;

function cleanText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function normaliseEmail(value) {
  return cleanText(value).toLowerCase();
}

export function createApi({ store, sessionSeconds, secureCookies }) {
  const attempts = new Map();

  function throttle(key, limit, windowMs) {
    const now = Date.now();
    const entry = attempts.get(key);
    if (!entry || now > entry.resetAt) {
      attempts.set(key, { count: 1, resetAt: now + windowMs });
      return true;
    }
    entry.count += 1;
    return entry.count <= limit;
  }

  function resetThrottle(key) {
    attempts.delete(key);
  }

  function currentSession(req) {
    const sid = req.cookies.sid;
    if (!sid) return { user: null, sid: null };
    const user = store.findSessionUser(sid);
    if (!user) return { user: null, sid: null };
    return { user, sid };
  }

  function requireUser(req) {
    const { user } = currentSession(req);
    if (!user) {
      throw new HttpError(401, "unauthenticated", "Please sign in to continue.");
    }
    return user;
  }

  function startSession(res, userId) {
    const expiresAt = new Date(Date.now() + sessionSeconds * 1000).toISOString();
    const sid = store.createSession(userId, expiresAt);
    res.setHeader("Set-Cookie", sessionCookie(sid, { secure: secureCookies, maxAge: sessionSeconds }));
    return sid;
  }

  async function handle(req, res, url) {
    const path = url.pathname.replace(/\/+$/, "") || "/";
    const method = req.method.toUpperCase();

    if (method !== "GET" && !sameOrigin(req)) {
      throw new HttpError(403, "bad_origin", "That request did not come from this site.");
    }

    if (path === "/api/auth/signup" && method === "POST") {
      return signup(req, res);
    }
    if (path === "/api/auth/login" && method === "POST") {
      return login(req, res);
    }
    if (path === "/api/auth/logout" && method === "POST") {
      return logout(req, res);
    }
    if (path === "/api/me" && method === "GET") {
      const { user } = currentSession(req);
      return sendJson(res, 200, { user: user ?? null });
    }

    if (path.startsWith("/api/lists")) {
      return lists(req, res, path, method);
    }
    if (path.startsWith("/api/items")) {
      return items(req, res, path, method);
    }

    throw new HttpError(404, "not_found", "That endpoint does not exist.");
  }

  async function signup(req, res) {
    if (!throttle(`signup:${req.socket.remoteAddress}`, 30, 15 * 60 * 1000)) {
      throw new HttpError(429, "too_many_attempts", "Too many accounts created from this address. Try again later.");
    }
    const body = await readJsonBody(req);
    const email = normaliseEmail(body.email);
    const password = typeof body.password === "string" ? body.password : "";
    let username = cleanText(body.username);

    if (!email && !username) {
      throw new HttpError(400, "missing_fields", "Enter an email address or a username, and a password.");
    }
    if (email && !EMAIL.test(email)) {
      throw new HttpError(400, "invalid_email", "That does not look like an email address.");
    }
    if (!password) {
      throw new HttpError(400, "missing_password", "Enter a password.");
    }
    if (password.length < 8) {
      throw new HttpError(400, "weak_password", "Use at least 8 characters for the password.");
    }
    if (!username) {
      username = email.split("@")[0];
    }
    if (username.length < 3) {
      throw new HttpError(400, "short_username", "Use at least 3 characters for the username.");
    }
    if (username.length > 32) {
      throw new HttpError(400, "long_username", "Use at most 32 characters for the username.");
    }

    const passwordHash = await hashPassword(password);
    let user;
    try {
      user = store.createUser({
        email: email || username.toLowerCase() + "@local.invalid",
        username,
        passwordHash
      });
    } catch (error) {
      if (error.code === "email_taken") {
        throw new HttpError(409, "email_taken", "That email is already registered. Sign in instead.");
      }
      if (error.code === "username_taken") {
        throw new HttpError(409, "username_taken", "That username is taken. Try another one.");
      }
      throw error;
    }
    startSession(res, user.id);
    return sendJson(res, 201, { user });
  }

  async function login(req, res) {
    const body = await readJsonBody(req);
    const identifier = cleanText(body.email || body.identifier || body.username);
    const password = typeof body.password === "string" ? body.password : "";

    if (!identifier || !password) {
      throw new HttpError(400, "missing_fields", "Enter your email or username and your password.");
    }

    // Only failed attempts are counted, so a shared address is not punished
    // for correct use, while one account still cannot be guessed by brute force.
    const attemptKey = `login:${req.socket.remoteAddress}:${identifier.toLowerCase()}`;
    if (!throttle(attemptKey, 10, 15 * 60 * 1000)) {
      throw new HttpError(
        429,
        "too_many_attempts",
        "Too many failed attempts for this account. Try again in a few minutes."
      );
    }

    const user =
      store.findUserByEmail(identifier.toLowerCase()) || store.findUserByUsername(identifier);
    if (!user) {
      await fakeVerify(password);
      throw new HttpError(401, "invalid_credentials", "Wrong email or password.");
    }
    const stored = store.getPasswordHash(user.id);
    const valid = await verifyPassword(password, stored);
    if (!valid) {
      throw new HttpError(401, "invalid_credentials", "Wrong email or password.");
    }
    resetThrottle(attemptKey);
    startSession(res, user.id);
    return sendJson(res, 200, { user });
  }

  async function logout(req, res) {
    const { sid } = currentSession(req);
    if (sid) store.deleteSession(sid);
    res.setHeader("Set-Cookie", clearSessionCookie({ secure: secureCookies }));
    return sendJson(res, 200, { ok: true });
  }

  async function lists(req, res, path, method) {
    const user = requireUser(req);

    if (path === "/api/lists" && method === "GET") {
      return sendJson(res, 200, { lists: store.listLists(user.id) });
    }
    if (path === "/api/lists" && method === "POST") {
      const body = await readJsonBody(req);
      const name = cleanText(body.name);
      if (!name) {
        throw new HttpError(400, "missing_name", "Give the list a name.");
      }
      if (name.length > MAX_NAME) {
        throw new HttpError(400, "name_too_long", `Keep the list name under ${MAX_NAME} characters.`);
      }
      return sendJson(res, 201, { list: store.createList(user.id, name) });
    }

    const itemsMatch = /^\/api\/lists\/([A-Za-z0-9]+)\/items$/.exec(path);
    if (itemsMatch) {
      const listId = itemsMatch[1];
      if (!store.getList(user.id, listId)) {
        throw new HttpError(404, "not_found", "That list does not exist.");
      }
      if (method === "GET") {
        return sendJson(res, 200, { items: store.listItems(user.id, listId) });
      }
      if (method === "POST") {
        const body = await readJsonBody(req);
        const text = cleanText(body.text);
        if (!text) {
          throw new HttpError(400, "missing_text", "Write the item first.");
        }
        if (text.length > MAX_TEXT) {
          throw new HttpError(400, "text_too_long", `Keep the item under ${MAX_TEXT} characters.`);
        }
        const dueDate = cleanText(body.dueDate) || null;
        const item = store.createItem(user.id, listId, text, dueDate);
        if (!item) {
          throw new HttpError(404, "not_found", "That list does not exist.");
        }
        return sendJson(res, 201, { item });
      }
      throw new HttpError(405, "method_not_allowed", "That method is not allowed here.");
    }

    const listMatch = /^\/api\/lists\/([A-Za-z0-9]+)$/.exec(path);
    if (listMatch) {
      const listId = listMatch[1];
      if (!store.getList(user.id, listId)) {
        throw new HttpError(404, "not_found", "That list does not exist.");
      }
      if (method === "GET") {
        return sendJson(res, 200, { list: store.getList(user.id, listId) });
      }
      if (method === "PATCH") {
        const body = await readJsonBody(req);
        const name = cleanText(body.name);
        if (!name) {
          throw new HttpError(400, "missing_name", "Give the list a name.");
        }
        if (name.length > MAX_NAME) {
          throw new HttpError(400, "name_too_long", `Keep the list name under ${MAX_NAME} characters.`);
        }
        return sendJson(res, 200, { list: store.renameList(user.id, listId, name) });
      }
      if (method === "DELETE") {
        store.deleteList(user.id, listId);
        return sendJson(res, 200, { ok: true });
      }
      throw new HttpError(405, "method_not_allowed", "That method is not allowed here.");
    }

    throw new HttpError(404, "not_found", "That endpoint does not exist.");
  }

  async function items(req, res, path, method) {
    const user = requireUser(req);
    const match = /^\/api\/items\/([A-Za-z0-9]+)$/.exec(path);
    if (!match) {
      throw new HttpError(404, "not_found", "That endpoint does not exist.");
    }
    const itemId = match[1];
    if (!store.getItem(user.id, itemId)) {
      throw new HttpError(404, "not_found", "That item does not exist.");
    }
    if (method === "PATCH") {
      const body = await readJsonBody(req);
      const patch = {};
      if (body.text !== undefined) {
        const text = cleanText(body.text);
        if (!text) {
          throw new HttpError(400, "missing_text", "Write the item first.");
        }
        if (text.length > MAX_TEXT) {
          throw new HttpError(400, "text_too_long", `Keep the item under ${MAX_TEXT} characters.`);
        }
        patch.text = text;
      }
      if (body.done !== undefined) {
        patch.done = Boolean(body.done);
      }
      if (body.dueDate !== undefined) {
        patch.dueDate = cleanText(body.dueDate) || null;
      }
      return sendJson(res, 200, { item: store.updateItem(user.id, itemId, patch) });
    }
    if (method === "DELETE") {
      store.deleteItem(user.id, itemId);
      return sendJson(res, 200, { ok: true });
    }
    throw new HttpError(405, "method_not_allowed", "That method is not allowed here.");
  }

  async function dispatch(req, res, url) {
    try {
      await handle(req, res, url);
    } catch (error) {
      if (error instanceof HttpError) {
        sendError(res, error.status, error.code, error.message);
        return;
      }
      sendError(res, 500, "server_error", "Something went wrong on the server.");
    }
  }

  return { dispatch, currentSession };
}
