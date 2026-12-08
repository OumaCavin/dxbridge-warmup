import test from "node:test";
import assert from "node:assert/strict";
import { createStore, createTask, visibleTasks, counts, normalisePriority } from "../src/store.js";

function memoryStorage() {
  const data = new Map();
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => data.set(key, String(value)),
    removeItem: (key) => data.delete(key)
  };
}

test("a task needs a title", () => {
  assert.throws(() => createTask({ title: "   " }, () => "2026-01-01T00:00:00.000Z"), /title/i);
});

test("a task is created incomplete with normalised fields", () => {
  const task = createTask({ title: "  Ship the proposal  ", priority: "HIGH" }, () => "2026-01-01T00:00:00.000Z");
  assert.equal(task.title, "Ship the proposal");
  assert.equal(task.priority, "high");
  assert.equal(task.completed, false);
  assert.equal(task.completedAt, null);
  assert.equal(task.createdAt, "2026-01-01T00:00:00.000Z");
  assert.ok(task.id.length > 0);
});

test("unknown priorities fall back to normal", () => {
  assert.equal(normalisePriority("urgent"), "normal");
  assert.equal(normalisePriority("low"), "low");
});

test("tasks can be added, completed and reopened", () => {
  const store = createStore({ storage: memoryStorage() });
  const task = store.addTask({ title: "Run the shadow mode" });
  assert.equal(counts(store.getState()).active, 1);

  store.toggleTask(task.id);
  assert.equal(store.getState().tasks[0].completed, true);
  assert.ok(store.getState().tasks[0].completedAt);
  assert.equal(counts(store.getState()).completed, 1);

  store.toggleTask(task.id);
  assert.equal(store.getState().tasks[0].completed, false);
  assert.equal(store.getState().tasks[0].completedAt, null);
});

test("tasks can be edited and deleted", () => {
  const store = createStore({ storage: memoryStorage() });
  const task = store.addTask({ title: "Old title" });
  store.editTask(task.id, { title: "New title" });
  assert.equal(store.getState().tasks[0].title, "New title");
  store.removeTask(task.id);
  assert.equal(store.getState().tasks.length, 0);
});

test("filters split active from completed", () => {
  const store = createStore({ storage: memoryStorage() });
  const first = store.addTask({ title: "One" });
  store.addTask({ title: "Two" });
  store.toggleTask(first.id);

  assert.equal(visibleTasks(store.getState()).length, 2);
  store.setFilter("active");
  assert.equal(visibleTasks(store.getState()).length, 1);
  store.setFilter("completed");
  assert.equal(visibleTasks(store.getState()).length, 1);
  store.setFilter("nonsense");
  assert.equal(store.getState().filter, "all");
});

test("completed tasks can be cleared in one step", () => {
  const store = createStore({ storage: memoryStorage() });
  const first = store.addTask({ title: "One" });
  store.addTask({ title: "Two" });
  store.toggleTask(first.id);
  store.clearCompleted();
  assert.equal(store.getState().tasks.length, 1);
  assert.equal(store.getState().tasks[0].title, "Two");
});

test("tasks survive a reload through storage", () => {
  const storage = memoryStorage();
  const first = createStore({ storage: storage });
  first.addTask({ title: "Persisted" });
  first.addTask({ title: "Also persisted" });

  const second = createStore({ storage: storage });
  assert.equal(second.getState().tasks.length, 2);
  assert.equal(second.getState().tasks[0].title, "Persisted");
});

test("corrupt storage does not break the app", () => {
  const storage = memoryStorage();
  storage.setItem("dxbridge-warmup.tasks.v1", "{not json");
  const store = createStore({ storage: storage });
  assert.equal(store.getState().tasks.length, 0);
});

test("export and import round trip", () => {
  const store = createStore({ storage: memoryStorage() });
  store.addTask({ title: "Exported task", priority: "high", dueDate: "2026-12-20" });
  const json = store.exportJSON();

  const target = createStore({ storage: memoryStorage() });
  const imported = target.importJSON(json);
  assert.equal(imported, 1);
  assert.equal(target.getState().tasks[0].title, "Exported task");
  assert.equal(target.getState().tasks[0].priority, "high");
  assert.equal(target.getState().tasks[0].dueDate, "2026-12-20");
});

test("importing something that is not a task list is refused", () => {
  const store = createStore({ storage: memoryStorage() });
  assert.throws(() => store.importJSON("{}"), /tasks/i);
  assert.throws(() => store.importJSON("not json"), /json/i);
});

test("subscribers are notified on every change", () => {
  const store = createStore({ storage: memoryStorage() });
  let calls = 0;
  const unsubscribe = store.subscribe(() => { calls += 1; });
  store.addTask({ title: "One" });
  store.toggleTask(store.getState().tasks[0].id);
  assert.ok(calls >= 3);
  unsubscribe();
  const before = calls;
  store.addTask({ title: "Two" });
  assert.equal(calls, before);
});
