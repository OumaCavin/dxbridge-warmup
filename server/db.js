import { DatabaseSync } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { randomBytes } from "node:crypto";

const SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  username      TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS lists (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS lists_user ON lists(user_id);

CREATE TABLE IF NOT EXISTS items (
  id         TEXT PRIMARY KEY,
  list_id    TEXT NOT NULL REFERENCES lists(id) ON DELETE CASCADE,
  text       TEXT NOT NULL,
  done       INTEGER NOT NULL DEFAULT 0,
  position   INTEGER NOT NULL DEFAULT 0,
  due_date   TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS items_list ON items(list_id);
`;

export function newId() {
  return randomBytes(16).toString("hex");
}

export function nowIso() {
  return new Date().toISOString();
}

export function createDatabase(file) {
  if (file !== ":memory:") {
    mkdirSync(dirname(file), { recursive: true });
  }
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  return db;
}

export function createStore(db) {
  const q = {
    insertUser: db.prepare(
      "INSERT INTO users (id, email, username, password_hash, created_at) VALUES (?, ?, ?, ?, ?)"
    ),
    byEmail: db.prepare("SELECT * FROM users WHERE email = ?"),
    byUsername: db.prepare("SELECT * FROM users WHERE username = ?"),
    byId: db.prepare("SELECT * FROM users WHERE id = ?"),
    insertSession: db.prepare(
      "INSERT INTO sessions (id, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)"
    ),
    bySession: db.prepare("SELECT * FROM sessions WHERE id = ?"),
    deleteSession: db.prepare("DELETE FROM sessions WHERE id = ?"),
    purgeSessions: db.prepare("DELETE FROM sessions WHERE expires_at < ?"),
    insertList: db.prepare(
      "INSERT INTO lists (id, user_id, name, created_at, updated_at) VALUES (?, ?, ?, ?, ?)"
    ),
    listsOfUser: db.prepare(
      `SELECT l.id, l.name, l.created_at, l.updated_at,
              (SELECT COUNT(*) FROM items i WHERE i.list_id = l.id AND i.done = 0) AS open_count,
              (SELECT COUNT(*) FROM items i WHERE i.list_id = l.id) AS item_count
         FROM lists l WHERE l.user_id = ? ORDER BY l.updated_at DESC`
    ),
    listOwned: db.prepare("SELECT * FROM lists WHERE id = ? AND user_id = ?"),
    renameList: db.prepare(
      "UPDATE lists SET name = ?, updated_at = ? WHERE id = ? AND user_id = ?"
    ),
    deleteList: db.prepare("DELETE FROM lists WHERE id = ? AND user_id = ?"),
    touchList: db.prepare("UPDATE lists SET updated_at = ? WHERE id = ?"),
    insertItem: db.prepare(
      `INSERT INTO items (id, list_id, text, done, position, due_date, created_at, updated_at)
       VALUES (?, ?, ?, 0, ?, ?, ?, ?)`
    ),
    itemsOfList: db.prepare(
      `SELECT i.* FROM items i JOIN lists l ON l.id = i.list_id
        WHERE i.list_id = ? AND l.user_id = ? ORDER BY i.position, i.created_at`
    ),
    itemOwned: db.prepare(
      `SELECT i.* FROM items i JOIN lists l ON l.id = i.list_id
        WHERE i.id = ? AND l.user_id = ?`
    ),
    updateItem: db.prepare(
      "UPDATE items SET text = ?, done = ?, due_date = ?, updated_at = ? WHERE id = ?"
    ),
    deleteItem: db.prepare("DELETE FROM items WHERE id = ?"),
    maxPosition: db.prepare("SELECT COALESCE(MAX(position), 0) AS p FROM items WHERE list_id = ?"),
    openCount: db.prepare(
      "SELECT COUNT(*) AS n FROM items WHERE list_id = ? AND done = 0"
    )
  };

  function userView(row) {
    if (!row) return null;
    return { id: row.id, email: row.email, username: row.username, createdAt: row.created_at };
  }

  function listView(row) {
    if (!row) return null;
    return {
      id: row.id,
      name: row.name,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      openCount: Number(row.open_count ?? 0),
      itemCount: Number(row.item_count ?? 0)
    };
  }

  function itemView(row) {
    if (!row) return null;
    return {
      id: row.id,
      listId: row.list_id,
      text: row.text,
      done: Boolean(row.done),
      position: Number(row.position),
      dueDate: row.due_date || null,
      createdAt: row.created_at,
      updatedAt: row.updated_at
    };
  }

  const store = {
    raw: db,

    createUser({ email, username, passwordHash }) {
      const existingEmail = q.byEmail.get(email);
      if (existingEmail) {
        const error = new Error("That email is already registered.");
        error.code = "email_taken";
        throw error;
      }
      const existingName = q.byUsername.get(username);
      if (existingName) {
        const error = new Error("That username is taken.");
        error.code = "username_taken";
        throw error;
      }
      const id = newId();
      const created = nowIso();
      q.insertUser.run(id, email, username, passwordHash, created);
      return userView(q.byId.get(id));
    },

    findUserByEmail(email) {
      return userView(q.byEmail.get(email));
    },

    findUserByUsername(username) {
      return userView(q.byUsername.get(username));
    },

    findUserById(id) {
      return userView(q.byId.get(id));
    },

    getPasswordHash(userId) {
      const row = q.byId.get(userId);
      return row ? row.password_hash : null;
    },

    createSession(userId, expiresAt) {
      const id = randomBytes(32).toString("hex");
      q.insertSession.run(id, userId, nowIso(), expiresAt);
      return id;
    },

    findSessionUser(sessionId) {
      const row = q.bySession.get(sessionId);
      if (!row) return null;
      if (new Date(row.expires_at).getTime() < Date.now()) {
        q.deleteSession.run(sessionId);
        return null;
      }
      return userView(q.byId.get(row.user_id));
    },

    deleteSession(sessionId) {
      q.deleteSession.run(sessionId);
    },

    purgeExpiredSessions() {
      q.purgeSessions.run(nowIso());
    },

    listLists(userId) {
      return q.listsOfUser.all(userId).map(listView);
    },

    getList(userId, listId) {
      return listView(q.listOwned.get(listId, userId));
    },

    createList(userId, name) {
      const id = newId();
      const now = nowIso();
      q.insertList.run(id, userId, name, now, now);
      return listView(q.listOwned.get(id, userId));
    },

    renameList(userId, listId, name) {
      q.renameList.run(name, nowIso(), listId, userId);
      return listView(q.listOwned.get(listId, userId));
    },

    deleteList(userId, listId) {
      const info = q.deleteList.run(listId, userId);
      return Number(info.changes) > 0;
    },

    listItems(userId, listId) {
      return q.itemsOfList.all(listId, userId).map(itemView);
    },

    getItem(userId, itemId) {
      return itemView(q.itemOwned.get(itemId, userId));
    },

    createItem(userId, listId, text, dueDate) {
      const owned = q.listOwned.get(listId, userId);
      if (!owned) return null;
      const id = newId();
      const now = nowIso();
      const position = Number(q.maxPosition.get(listId).p) + 1;
      q.insertItem.run(id, listId, text, position, dueDate || null, now, now);
      q.touchList.run(now, listId);
      return itemView(q.itemOwned.get(id, userId));
    },

    updateItem(userId, itemId, patch) {
      const current = q.itemOwned.get(itemId, userId);
      if (!current) return null;
      const text = patch.text === undefined ? current.text : patch.text;
      const done = patch.done === undefined ? current.done : patch.done ? 1 : 0;
      const dueDate = patch.dueDate === undefined ? current.due_date : patch.dueDate;
      q.updateItem.run(text, done, dueDate || null, nowIso(), itemId);
      q.touchList.run(nowIso(), current.list_id);
      return itemView(q.itemOwned.get(itemId, userId));
    },

    deleteItem(userId, itemId) {
      const current = q.itemOwned.get(itemId, userId);
      if (!current) return false;
      q.deleteItem.run(itemId);
      q.touchList.run(nowIso(), current.list_id);
      return true;
    },

    openCount(listId) {
      return Number(q.openCount.get(listId).n);
    }
  };

  return store;
}
