const state = {
  user: null,
  lists: [],
  activeListId: null,
  items: [],
  filter: "all",
  mode: "login"
};

const el = (id) => document.getElementById(id);

const dom = {
  authView: el("auth-view"),
  workspace: el("workspace"),
  authForm: el("auth-form"),
  authError: el("auth-error"),
  authTitle: el("auth-title"),
  authSub: el("auth-sub"),
  authSubmit: el("auth-submit"),
  identifierField: el("field-identifier"),
  emailField: el("field-email"),
  usernameField: el("field-username"),
  identifier: el("auth-identifier"),
  email: el("auth-email"),
  username: el("auth-username"),
  password: el("auth-password"),
  who: el("who"),
  signOut: el("sign-out"),
  themeToggle: el("theme-toggle"),
  listForm: el("list-form"),
  listName: el("list-name"),
  listError: el("list-error"),
  listNav: el("list-nav"),
  panelTitle: el("panel-title"),
  panelSub: el("panel-sub"),
  panelActions: el("panel-actions"),
  renameList: el("rename-list"),
  deleteList: el("delete-list"),
  itemForm: el("item-form"),
  itemText: el("item-text"),
  itemDue: el("item-due"),
  toolbar: el("toolbar"),
  clearDone: el("clear-done"),
  status: el("status"),
  emptyState: el("empty-state"),
  itemList: el("item-list"),
  demoCredentials: el("demo-credentials")
};

function announce(message, tone) {
  dom.status.textContent = message;
  if (tone) {
    dom.status.setAttribute("data-tone", tone);
  } else {
    dom.status.removeAttribute("data-tone");
  }
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    method: options.method ?? "GET",
    credentials: "same-origin",
    headers: options.body ? { "Content-Type": "application/json" } : {},
    body: options.body ? JSON.stringify(options.body) : undefined
  });
  let payload = null;
  if (response.status !== 204) {
    payload = await response.json().catch(() => null);
  }
  if (!response.ok) {
    const error = new Error(payload?.error?.message ?? "Something went wrong.");
    error.code = payload?.error?.code ?? "unknown";
    error.status = response.status;
    throw error;
  }
  return payload;
}

/* ---------- theme ---------- */

function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  dom.themeToggle.textContent = theme === "dark" ? "Light" : "Dark";
  try {
    localStorage.setItem("dxbridge-warmup.theme", theme);
  } catch {
    /* storage is optional */
  }
}

dom.themeToggle.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme") === "dark" ? "dark" : "light";
  applyTheme(current === "dark" ? "light" : "dark");
});

let storedTheme = null;
try {
  storedTheme = localStorage.getItem("dxbridge-warmup.theme");
} catch {
  storedTheme = null;
}
applyTheme(
  storedTheme ??
    (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")
);

/* ---------- auth ---------- */

function setMode(mode) {
  state.mode = mode;
  const signup = mode === "signup";
  el("tab-login").classList.toggle("is-active", !signup);
  el("tab-signup").classList.toggle("is-active", signup);
  el("tab-login").setAttribute("aria-selected", String(!signup));
  el("tab-signup").setAttribute("aria-selected", String(signup));
  dom.identifierField.hidden = signup;
  dom.emailField.hidden = !signup;
  dom.usernameField.hidden = !signup;
  dom.password.setAttribute("autocomplete", signup ? "new-password" : "current-password");
  dom.authTitle.textContent = signup ? "Create your account" : "Sign in";
  dom.authSub.textContent = signup
    ? "One account for your lists. Your data stays on the server."
    : "Sign in to reach your lists.";
  dom.authSubmit.textContent = signup ? "Create account" : "Sign in";
  dom.authError.hidden = true;
}

el("tab-login").addEventListener("click", () => setMode("login"));
el("tab-signup").addEventListener("click", () => setMode("signup"));

dom.authForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  dom.authError.hidden = true;
  dom.authSubmit.disabled = true;
  try {
    const body =
      state.mode === "signup"
        ? { email: dom.email.value, username: dom.username.value, password: dom.password.value }
        : { identifier: dom.identifier.value, password: dom.password.value };
    const result = await api("/api/auth/" + (state.mode === "signup" ? "signup" : "login"), {
      method: "POST",
      body
    });
    state.user = result.user;
    dom.authForm.reset();
    await enterWorkspace();
  } catch (error) {
    dom.authError.textContent = error.message;
    dom.authError.hidden = false;
  } finally {
    dom.authSubmit.disabled = false;
  }
});

dom.signOut.addEventListener("click", async () => {
  try {
    await api("/api/auth/logout", { method: "POST" });
  } catch {
    /* the session is dropped on the server either way */
  }
  window.history.replaceState({}, "", "/login");
  state.user = null;
  state.lists = [];
  state.items = [];
  state.activeListId = null;
  // Clear what is on screen so that nothing of the previous account is left
  // in the page after signing out.
  dom.listNav.textContent = "";
  dom.itemList.textContent = "";
  dom.panelTitle.textContent = "No list selected";
  dom.panelSub.textContent = "Sign in to reach your lists.";
  dom.itemForm.hidden = true;
  dom.toolbar.hidden = true;
  dom.panelActions.hidden = true;
  dom.workspace.hidden = true;
  dom.authView.hidden = false;
  dom.who.hidden = true;
  dom.signOut.hidden = true;
  setMode("login");
});

/* ---------- workspace ---------- */

async function enterWorkspace() {
  if (window.location.pathname !== "/") {
    window.history.replaceState({}, "", "/");
  }
  dom.authView.hidden = true;
  dom.workspace.hidden = false;
  dom.who.hidden = false;
  dom.signOut.hidden = false;
  dom.who.textContent = state.user.username;
  dom.listNav.textContent = "";
  dom.itemList.textContent = "";
  await loadLists();
}

async function loadLists() {
  const result = await api("/api/lists");
  state.lists = result.lists;
  if (!state.lists.some((list) => list.id === state.activeListId)) {
    state.activeListId = state.lists.length ? state.lists[0].id : null;
  }
  renderLists();
  await loadItems();
}

function renderLists() {
  dom.listNav.textContent = "";
  if (!state.lists.length) {
    const empty = document.createElement("li");
    empty.className = "empty-state";
    empty.textContent = "No lists yet. Name one above.";
    dom.listNav.appendChild(empty);
    return;
  }
  state.lists.forEach((list) => {
    const item = document.createElement("li");
    const button = document.createElement("button");
    button.type = "button";
    button.setAttribute("aria-current", String(list.id === state.activeListId));
    const name = document.createElement("span");
    name.className = "name";
    name.textContent = list.name;
    const count = document.createElement("span");
    count.className = "count";
    count.textContent = list.openCount + " open";
    button.appendChild(name);
    button.appendChild(count);
    button.addEventListener("click", () => {
      state.activeListId = list.id;
      renderLists();
      loadItems();
    });
    item.appendChild(button);
    dom.listNav.appendChild(item);
  });
}

async function loadItems() {
  const list = state.lists.find((entry) => entry.id === state.activeListId);
  if (!list) {
    state.items = [];
    dom.itemList.textContent = "";
    dom.panelTitle.textContent = "No list selected";
    dom.panelSub.textContent = "Create a list to start adding items.";
    dom.panelActions.hidden = true;
    dom.itemForm.hidden = true;
    dom.toolbar.hidden = true;
    dom.emptyState.hidden = false;
    dom.emptyState.textContent = "Create a list to start adding items.";
    return;
  }
  dom.panelTitle.textContent = list.name;
  const open = list.openCount;
  dom.panelSub.textContent = open === 1 ? "1 item open" : open + " items open";
  dom.panelActions.hidden = false;
  dom.itemForm.hidden = false;
  dom.toolbar.hidden = false;

  const result = await api("/api/lists/" + list.id + "/items");
  state.items = result.items;
  renderItems();
}

function renderItems() {
  const counts = { all: state.items.length, open: 0, done: 0 };
  state.items.forEach((item) => {
    if (item.done) counts.done += 1;
    else counts.open += 1;
  });
  document.querySelectorAll("[data-count]").forEach((counter) => {
    const key = counter.dataset.count;
    counter.textContent = String(counts[key] ?? 0);
  });
  document.querySelectorAll("[data-filter]").forEach((chip) => {
    const active = chip.dataset.filter === state.filter;
    chip.classList.toggle("is-active", active);
    chip.setAttribute("aria-pressed", String(active));
  });

  dom.itemList.textContent = "";
  const visible = state.items.filter((item) => {
    if (state.filter === "open") return !item.done;
    if (state.filter === "done") return item.done;
    return true;
  });
  const sorted = visible.slice().sort((a, b) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    return a.position - b.position;
  });

  if (!sorted.length) {
    dom.emptyState.hidden = false;
    dom.emptyState.textContent = state.items.length
      ? "Nothing in this filter."
      : "Nothing here yet. Add the first item above.";
    return;
  }
  dom.emptyState.hidden = true;

  sorted.forEach((item) => {
    dom.itemList.appendChild(itemRow(item));
  });
}

function itemRow(item) {
  const row = document.createElement("li");
  row.className = "task";
  row.dataset.id = item.id;
  row.dataset.done = String(item.done);

  const check = document.createElement("input");
  check.type = "checkbox";
  check.className = "task-check";
  check.checked = item.done;
  check.setAttribute("aria-label", (item.done ? "Mark not done: " : "Mark done: ") + item.text);
  check.addEventListener("change", async () => {
    await patchItem(item.id, { done: check.checked });
  });

  const body = document.createElement("div");
  body.className = "task-body";

  const text = document.createElement("button");
  text.type = "button";
  text.className = "task-text";
  text.textContent = item.text;
  text.title = "Edit this item";
  text.addEventListener("click", () => startEdit(row, item));

  const meta = document.createElement("div");
  meta.className = "task-meta";
  if (item.dueDate) {
    const due = document.createElement("span");
    const formatted = formatDate(item.dueDate);
    if (formatted) {
      due.textContent = "Due " + formatted;
      if (isOverdue(item)) {
        due.className = "overdue";
        due.textContent += " - overdue";
      }
      meta.appendChild(due);
    }
  }

  const actions = document.createElement("div");
  actions.className = "task-actions";
  const edit = document.createElement("button");
  edit.type = "button";
  edit.className = "icon-button";
  edit.textContent = "Edit";
  edit.addEventListener("click", () => startEdit(row, item));
  const remove = document.createElement("button");
  remove.type = "button";
  remove.className = "icon-button danger";
  remove.textContent = "Delete";
  remove.addEventListener("click", async () => {
    try {
      await api("/api/items/" + item.id, { method: "DELETE" });
      announce("Item deleted.");
      await loadLists();
    } catch (error) {
      announce(error.message, "error");
    }
  });
  actions.appendChild(edit);
  actions.appendChild(remove);

  body.appendChild(text);
  if (meta.childNodes.length) body.appendChild(meta);
  body.appendChild(actions);
  row.appendChild(check);
  row.appendChild(body);
  return row;
}

function startEdit(row, item) {
  if (row.querySelector(".task-edit")) return;
  const form = document.createElement("form");
  form.className = "task-edit";
  const input = document.createElement("input");
  input.type = "text";
  input.value = item.text;
  input.maxLength = 200;
  input.setAttribute("aria-label", "Item text");
  const save = document.createElement("button");
  save.type = "submit";
  save.className = "button button-primary";
  save.textContent = "Save";
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "button";
  cancel.textContent = "Cancel";
  cancel.addEventListener("click", () => renderItems());
  form.appendChild(input);
  form.appendChild(save);
  form.appendChild(cancel);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const value = input.value.trim();
    if (!value) {
      announce("An item needs text.", "error");
      return;
    }
    await patchItem(item.id, { text: value });
  });
  row.querySelector(".task-body").appendChild(form);
  input.focus();
}

async function patchItem(itemId, patch) {
  try {
    await api("/api/items/" + itemId, { method: "PATCH", body: patch });
    announce("Item updated.");
    await loadLists();
  } catch (error) {
    announce(error.message, "error");
    await loadLists();
  }
}

function formatDate(value) {
  const date = new Date(String(value) + "T00:00:00");
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function isOverdue(item) {
  if (!item.dueDate || item.done) return false;
  return new Date(item.dueDate + "T23:59:59").getTime() < Date.now();
}

/* ---------- list and item actions ---------- */

dom.listForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  dom.listError.hidden = true;
  const name = dom.listName.value.trim();
  if (!name) {
    dom.listError.textContent = "Give the list a name.";
    dom.listError.hidden = false;
    return;
  }
  dom.listName.value = "";
  try {
    const result = await api("/api/lists", { method: "POST", body: { name } });
    state.activeListId = result.list.id;
    await loadLists();
    announce("List created.", "ok");
  } catch (error) {
    dom.listName.value = name;
    dom.listError.textContent = error.message;
    dom.listError.hidden = false;
  }
});

dom.renameList.addEventListener("click", async () => {
  const list = state.lists.find((entry) => entry.id === state.activeListId);
  if (!list) return;
  const name = window.prompt("New name for this list", list.name);
  if (name === null) return;
  const trimmed = name.trim();
  if (!trimmed) {
    announce("Give the list a name.", "error");
    return;
  }
  try {
    await api("/api/lists/" + list.id, { method: "PATCH", body: { name: trimmed } });
    announce("List renamed.", "ok");
    await loadLists();
  } catch (error) {
    announce(error.message, "error");
  }
});

dom.deleteList.addEventListener("click", async () => {
  const list = state.lists.find((entry) => entry.id === state.activeListId);
  if (!list) return;
  const ok = window.confirm(
    "Delete the list \"" + list.name + "\" and everything in it? This cannot be undone."
  );
  if (!ok) return;
  try {
    await api("/api/lists/" + list.id, { method: "DELETE" });
    state.activeListId = null;
    announce("List deleted.", "ok");
    await loadLists();
  } catch (error) {
    announce(error.message, "error");
  }
});

dom.itemForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const list = state.lists.find((entry) => entry.id === state.activeListId);
  if (!list) return;
  const text = dom.itemText.value.trim();
  if (!text) {
    announce("Write the item first.", "error");
    dom.itemText.focus();
    return;
  }
  const dueDate = dom.itemDue.value || null;
  // The field is cleared straight away so that the next item can be typed
  // while this one is being saved.
  dom.itemText.value = "";
  dom.itemDue.value = "";
  dom.itemText.focus();
  try {
    await api("/api/lists/" + list.id + "/items", {
      method: "POST",
      body: { text, dueDate }
    });
    announce("Item added.", "ok");
    await loadLists();
  } catch (error) {
    dom.itemText.value = text;
    dom.itemDue.value = dueDate;
    announce(error.message, "error");
  }
});

document.querySelectorAll("[data-filter]").forEach((chip) => {
  chip.addEventListener("click", () => {
    state.filter = chip.dataset.filter;
    renderItems();
  });
});

dom.clearDone.addEventListener("click", async () => {
  const list = state.lists.find((entry) => entry.id === state.activeListId);
  if (!list) return;
  const done = state.items.filter((item) => item.done);
  if (!done.length) {
    announce("There are no completed items to clear.");
    return;
  }
  try {
    for (const item of done) {
      await api("/api/items/" + item.id, { method: "DELETE" });
    }
    announce(done.length + " completed item(s) cleared.", "ok");
    await loadLists();
  } catch (error) {
    announce(error.message, "error");
  }
});

/* ---------- keyboard ---------- */

document.addEventListener("keydown", (event) => {
  const tag = (event.target && event.target.tagName) || "";
  const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
  if (typing || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key === "n" && !dom.workspace.hidden) {
    event.preventDefault();
    dom.itemText.focus();
  }
  if (event.key === "l" && !dom.workspace.hidden) {
    event.preventDefault();
    dom.listName.focus();
  }
});

/* ---------- boot ---------- */

async function boot() {
  try {
    const result = await api("/api/me");
    state.user = result.user;
    await enterWorkspace();
  } catch {
    dom.authView.hidden = false;
    dom.workspace.hidden = true;
    setMode("login");
  }
}

boot();
