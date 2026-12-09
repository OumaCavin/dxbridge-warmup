import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { createApp, seedDemoData, seedDemoUser } from "../server/index.js";

async function startApp() {
  const dir = mkdtempSync(join(tmpdir(), "tasklist-test-"));
  const app = createApp({ dbFile: join(dir, "test.db"), secureCookies: false });
  const address = await app.listen(0, "127.0.0.1");
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return { app, baseUrl, dir };
}

function client(baseUrl) {
  const jar = new Map();

  async function request(path, options = {}) {
    const headers = { ...(options.headers ?? {}) };
    if (options.body !== undefined) headers["Content-Type"] = "application/json";
    if (jar.size) {
      headers.Cookie = Array.from(jar.entries())
        .map(([key, value]) => `${key}=${value}`)
        .join("; ");
    }
    const response = await fetch(baseUrl + path, {
      method: options.method ?? "GET",
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      redirect: "manual"
    });
    const setCookies = response.headers.getSetCookie ? response.headers.getSetCookie() : [];
    for (const cookie of setCookies) {
      const pair = cookie.split(";")[0];
      const index = pair.indexOf("=");
      if (index < 0) continue;
      const key = pair.slice(0, index);
      const value = pair.slice(index + 1);
      if (value === "") jar.delete(key);
      else jar.set(key, value);
    }
    let body = null;
    if (response.status !== 204) {
      body = await response.json().catch(() => null);
    }
    return { status: response.status, body, headers: response.headers };
  }

  request.jar = jar;
  return request;
}

async function signUp(request, overrides = {}) {
  const body = {
    email: "ada@example.com",
    username: "ada",
    password: "correct horse battery",
    ...overrides
  };
  const response = await request("/api/auth/signup", { method: "POST", body });
  return { response, body };
}

test("accounts: sign up, sign in, sign out and the session in between", async (t) => {
  const { app, baseUrl } = await startApp();
  t.after(() => app.close());
  const request = client(baseUrl);

  await t.test("a new user can sign up and is signed in straight away", async () => {
    const { response } = await signUp(request);
    assert.equal(response.status, 201);
    assert.equal(response.body.user.email, "ada@example.com");
    assert.equal(response.body.user.username, "ada");
    assert.ok(!("password" in response.body.user));
  });

  await t.test("the session survives a refresh", async () => {
    const me = await request("/api/me");
    assert.equal(me.status, 200);
    assert.equal(me.body.user.username, "ada");
  });

  await t.test("signing out ends the session", async () => {
    const out = await request("/api/auth/logout", { method: "POST" });
    assert.equal(out.status, 200);
    const me = await request("/api/me");
    assert.equal(me.status, 200);
    assert.equal(me.body.user, null);
  });

  await t.test("a registered user can sign in again with the password", async () => {
    const response = await request("/api/auth/login", {
      method: "POST",
      body: { identifier: "ada@example.com", password: "correct horse battery" }
    });
    assert.equal(response.status, 200);
    assert.equal(response.body.user.username, "ada");
  });
});

test("accounts: clear errors for bad input", async (t) => {
  const { app, baseUrl } = await startApp();
  t.after(() => app.close());
  const request = client(baseUrl);

  await t.test("a duplicate email is refused", async () => {
    await signUp(request, { email: "grace@example.com", username: "grace" });
    const second = await signUp(request, { email: "grace@example.com", username: "grace2" });
    assert.equal(second.response.status, 409);
    assert.equal(second.response.body.error.code, "email_taken");
    assert.match(second.response.body.error.message, /already registered/i);
  });

  await t.test("a duplicate username is refused", async () => {
    const second = await signUp(request, { email: "other@example.com", username: "grace" });
    assert.equal(second.response.status, 409);
    assert.equal(second.response.body.error.code, "username_taken");
    assert.match(second.response.body.error.message, /taken/i);
  });

  await t.test("empty fields are refused", async () => {
    const response = await request("/api/auth/signup", {
      method: "POST",
      body: { email: "", username: "", password: "" }
    });
    assert.equal(response.status, 400);
    assert.ok(response.body.error.message.length > 0);
  });

  await t.test("a short password is refused", async () => {
    const response = await request("/api/auth/signup", {
      method: "POST",
      body: { email: "short@example.com", username: "short", password: "abc" }
    });
    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, "weak_password");
  });

  await t.test("a wrong password is refused", async () => {
    const response = await request("/api/auth/login", {
      method: "POST",
      body: { identifier: "grace@example.com", password: "not the password" }
    });
    assert.equal(response.status, 401);
    assert.match(response.body.error.message, /wrong email or password/i);
  });

  await t.test("an unknown account gives the same message, so accounts cannot be guessed", async () => {
    const response = await request("/api/auth/login", {
      method: "POST",
      body: { identifier: "nobody@example.com", password: "not the password" }
    });
    assert.equal(response.status, 401);
    assert.match(response.body.error.message, /wrong email or password/i);
  });
});

test("signed-out visitors cannot reach any list data", async (t) => {
  const { app, baseUrl } = await startApp();
  t.after(() => app.close());
  const request = client(baseUrl);

  await t.test("the application sends a signed-out visitor to the login page", async () => {
    const response = await fetch(baseUrl + "/", { redirect: "manual" });
    assert.equal(response.status, 302);
    assert.equal(response.headers.get("location"), "/login");
  });

  await t.test("the list API refuses a signed-out request", async () => {
    const response = await request("/api/lists");
    assert.equal(response.status, 401);
    assert.equal(response.body.error.code, "unauthenticated");
  });

  await t.test("a forged item id is refused when signed out", async () => {
    const response = await request("/api/items/abcdef0123456789");
    assert.equal(response.status, 401);
  });
});

test("lists can be created, renamed and deleted", async (t) => {
  const { app, baseUrl } = await startApp();
  t.after(() => app.close());
  const request = client(baseUrl);
  await signUp(request, { email: "lin@example.com", username: "lin" });

  let listId = null;

  await t.test("a list is created with a name", async () => {
    const response = await request("/api/lists", { method: "POST", body: { name: "Site preparation" } });
    assert.equal(response.status, 201);
    assert.equal(response.body.list.name, "Site preparation");
    assert.equal(response.body.list.openCount, 0);
    listId = response.body.list.id;
  });

  await t.test("an empty name is refused", async () => {
    const response = await request("/api/lists", { method: "POST", body: { name: "   " } });
    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, "missing_name");
  });

  await t.test("the list can be renamed", async () => {
    const response = await request("/api/lists/" + listId, {
      method: "PATCH",
      body: { name: "Pilot preparation" }
    });
    assert.equal(response.status, 200);
    assert.equal(response.body.list.name, "Pilot preparation");
  });

  await t.test("the list is deleted", async () => {
    const response = await request("/api/lists/" + listId, { method: "DELETE" });
    assert.equal(response.status, 200);
    const lists = await request("/api/lists");
    assert.equal(lists.body.lists.length, 0);
  });
});

test("items can be added, edited, completed and deleted", async (t) => {
  const { app, baseUrl } = await startApp();
  t.after(() => app.close());
  const request = client(baseUrl);
  await signUp(request, { email: "mei@example.com", username: "mei" });

  const created = await request("/api/lists", { method: "POST", body: { name: "Follow-ups" } });
  const listId = created.body.list.id;
  let itemId = null;

  await t.test("an item is added to a list", async () => {
    const response = await request("/api/lists/" + listId + "/items", {
      method: "POST",
      body: { text: "Chase the specimen results" }
    });
    assert.equal(response.status, 201);
    assert.equal(response.body.item.text, "Chase the specimen results");
    assert.equal(response.body.item.done, false);
    itemId = response.body.item.id;
  });

  await t.test("empty item text is refused", async () => {
    const response = await request("/api/lists/" + listId + "/items", {
      method: "POST",
      body: { text: "  " }
    });
    assert.equal(response.status, 400);
    assert.equal(response.body.error.code, "missing_text");
  });

  await t.test("the item text can be edited", async () => {
    const response = await request("/api/items/" + itemId, {
      method: "PATCH",
      body: { text: "Chase the outstanding specimen results" }
    });
    assert.equal(response.status, 200);
    assert.equal(response.body.item.text, "Chase the outstanding specimen results");
  });

  await t.test("the item can be marked done and not done again", async () => {
    const done = await request("/api/items/" + itemId, { method: "PATCH", body: { done: true } });
    assert.equal(done.body.item.done, true);
    const open = await request("/api/items/" + itemId, { method: "PATCH", body: { done: false } });
    assert.equal(open.body.item.done, false);
  });

  await t.test("the list reports how many items are open", async () => {
    await request("/api/lists/" + listId + "/items", { method: "POST", body: { text: "Second item" } });
    await request("/api/items/" + itemId, { method: "PATCH", body: { done: true } });
    const lists = await request("/api/lists");
    const list = lists.body.lists.find((entry) => entry.id === listId);
    assert.equal(list.openCount, 1);
    assert.equal(list.itemCount, 2);
  });

  await t.test("the item can be deleted", async () => {
    const response = await request("/api/items/" + itemId, { method: "DELETE" });
    assert.equal(response.status, 200);
    const items = await request("/api/lists/" + listId + "/items");
    assert.equal(items.body.items.length, 1);
  });
});

test("one user can never reach another user's data", async (t) => {
  const { app, baseUrl } = await startApp();
  t.after(() => app.close());
  const ada = client(baseUrl);
  const bob = client(baseUrl);

  await signUp(ada, { email: "ada@example.com", username: "ada" });
  await signUp(bob, { email: "bob@example.com", username: "bob" });

  const list = await ada("/api/lists", { method: "POST", body: { name: "Ada's private list" } });
  const listId = list.body.list.id;
  const item = await ada("/api/lists/" + listId + "/items", {
    method: "POST",
    body: { text: "Ada's private item" }
  });
  const itemId = item.body.item.id;

  await t.test("the second user sees none of the first user's lists", async () => {
    const lists = await bob("/api/lists");
    assert.equal(lists.body.lists.length, 0);
  });

  await t.test("the second user cannot read the first user's items by editing the url", async () => {
    const response = await bob("/api/lists/" + listId + "/items");
    assert.equal(response.status, 404);
  });

  await t.test("the second user cannot rename the first user's list", async () => {
    const response = await bob("/api/lists/" + listId, {
      method: "PATCH",
      body: { name: "Taken over" }
    });
    assert.equal(response.status, 404);
  });

  await t.test("the second user cannot delete the first user's list", async () => {
    const response = await bob("/api/lists/" + listId, { method: "DELETE" });
    assert.equal(response.status, 404);
    const lists = await ada("/api/lists");
    assert.equal(lists.body.lists.length, 1);
  });

  await t.test("the second user cannot change the first user's item", async () => {
    const response = await bob("/api/items/" + itemId, {
      method: "PATCH",
      body: { done: true, text: "Changed by another user" }
    });
    assert.equal(response.status, 404);
    const items = await ada("/api/lists/" + listId + "/items");
    assert.equal(items.body.items[0].done, false);
    assert.equal(items.body.items[0].text, "Ada's private item");
  });
});

test("the judge account is seeded with lists and a mix of done and open items", async (t) => {
  const { app, baseUrl } = await startApp();
  t.after(() => app.close());

  const seeded = await seedDemoUser(app.store, {
    email: "judge@dxbridge.ai",
    username: "judge",
    password: "Tasklist!2026"
  });
  assert.equal(seeded.created, true);
  await seedDemoData(app.store, seeded.user.id);

  const request = client(baseUrl);
  const login = await request("/api/auth/login", {
    method: "POST",
    body: { identifier: "judge@dxbridge.ai", password: "Tasklist!2026" }
  });
  assert.equal(login.status, 200);

  const lists = await request("/api/lists");
  assert.ok(lists.body.lists.length >= 1);

  let done = 0;
  let open = 0;
  for (const list of lists.body.lists) {
    const items = await request("/api/lists/" + list.id + "/items");
    for (const item of items.body.items) {
      if (item.done) done += 1;
      else open += 1;
    }
  }
  assert.ok(done >= 1, "the judge account needs at least one completed item");
  assert.ok(open >= 1, "the judge account needs at least one open item");
});

test("passwords are never stored as text", async (t) => {
  const dir = mkdtempSync(join(tmpdir(), "tasklist-hash-"));
  const file = join(dir, "hash.db");
  const app = createApp({ dbFile: file, secureCookies: false });
  t.after(() => app.close());
  const request = client(`http://127.0.0.1:1`);

  await seedDemoUser(app.store, {
    email: "hash@example.com",
    username: "hash",
    password: "plaintext-password"
  });

  const stored = readFileSync(file).toString("latin1");
  assert.ok(!stored.includes("plaintext-password"), "the password must not appear in the database");
});

test("repeated failed sign-in attempts are throttled", async (t) => {
  const { app, baseUrl } = await startApp();
  t.after(() => app.close());
  const request = client(baseUrl);
  await signUp(request, { email: "throttle@example.com", username: "throttle" });
  await request("/api/auth/logout", { method: "POST" });

  const wrong = () =>
    request("/api/auth/login", {
      method: "POST",
      body: { identifier: "throttle@example.com", password: "wrong" }
    });
  const right = () =>
    request("/api/auth/login", {
      method: "POST",
      body: { identifier: "throttle@example.com", password: "correct horse battery" }
    });

  await t.test("nine wrong passwords are allowed", async () => {
    for (let attempt = 0; attempt < 9; attempt += 1) {
      const response = await wrong();
      assert.equal(response.status, 401);
    }
  });

  await t.test("a correct sign-in still works and clears the counter", async () => {
    const response = await right();
    assert.equal(response.status, 200);
  });

  await t.test("ten wrong passwords in a row lock the account", async () => {
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const response = await wrong();
      assert.equal(response.status, 401);
    }
    const blocked = await wrong();
    assert.equal(blocked.status, 429);
    assert.equal(blocked.body.error.code, "too_many_attempts");
  });
});
