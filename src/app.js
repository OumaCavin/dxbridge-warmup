import { createStore, visibleTasks, counts } from "./store.js";

const store = createStore();

const form = document.getElementById("task-form");
const titleInput = document.getElementById("task-title");
const priorityInput = document.getElementById("task-priority");
const dueInput = document.getElementById("task-due");
const list = document.getElementById("task-list");
const emptyState = document.getElementById("empty-state");
const status = document.getElementById("status");
const chips = Array.from(document.querySelectorAll(".chip"));
const clearCompletedButton = document.getElementById("clear-completed");
const exportButton = document.getElementById("export-tasks");
const importInput = document.getElementById("import-tasks");

function announce(message, tone) {
  status.textContent = message;
  if (tone) {
    status.setAttribute("data-tone", tone);
  } else {
    status.removeAttribute("data-tone");
  }
}

function formatDate(value) {
  const date = new Date(String(value) + "T00:00:00");
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  return date.toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

function isOverdue(task) {
  if (!task.dueDate || task.completed) {
    return false;
  }
  const today = new Date();
  const due = new Date(task.dueDate + "T23:59:59");
  return due.getTime() < today.getTime();
}

function taskItem(task) {
  const item = document.createElement("li");
  item.className = "task" + (task.completed ? " is-completed" : "");
  item.dataset.id = task.id;
  item.dataset.priority = task.priority;

  const check = document.createElement("input");
  check.type = "checkbox";
  check.className = "task-check";
  check.checked = task.completed;
  check.setAttribute("aria-label", (task.completed ? "Mark incomplete: " : "Mark complete: ") + task.title);
  check.addEventListener("change", () => {
    store.toggleTask(task.id);
    announce(task.completed ? "Task reopened." : "Task completed.");
  });

  const body = document.createElement("div");
  body.className = "task-body";

  const title = document.createElement("span");
  title.className = "task-title";
  title.textContent = task.title;
  body.appendChild(title);

  const meta = document.createElement("div");
  meta.className = "task-meta";
  const priority = document.createElement("span");
  priority.textContent = "Priority: " + task.priority;
  meta.appendChild(priority);
  if (task.dueDate) {
    const due = document.createElement("span");
    const formatted = formatDate(task.dueDate);
    if (formatted) {
      due.textContent = "Due " + formatted;
      if (isOverdue(task)) {
        due.className = "overdue";
        due.textContent += " - overdue";
      }
      meta.appendChild(due);
    }
  }
  body.appendChild(meta);

  const actions = document.createElement("div");
  actions.className = "task-actions";

  const editButton = document.createElement("button");
  editButton.type = "button";
  editButton.className = "icon-button";
  editButton.dataset.action = "edit";
  editButton.textContent = "Edit";
  editButton.addEventListener("click", () => startEdit(item, task));
  actions.appendChild(editButton);

  const deleteButton = document.createElement("button");
  deleteButton.type = "button";
  deleteButton.className = "icon-button";
  deleteButton.dataset.action = "delete";
  deleteButton.textContent = "Delete";
  deleteButton.addEventListener("click", () => {
    store.removeTask(task.id);
    announce("Task deleted.");
  });
  actions.appendChild(deleteButton);

  body.appendChild(actions);
  item.appendChild(check);
  item.appendChild(body);
  return item;
}

function startEdit(item, task) {
  if (item.querySelector(".task-edit")) {
    return;
  }
  const form = document.createElement("form");
  form.className = "task-edit";

  const input = document.createElement("input");
  input.type = "text";
  input.value = task.title;
  input.maxLength = 140;
  input.setAttribute("aria-label", "Task title");

  const save = document.createElement("button");
  save.type = "submit";
  save.className = "button button-primary";
  save.textContent = "Save";

  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.className = "button";
  cancel.textContent = "Cancel";
  cancel.addEventListener("click", () => render(store.getState()));

  form.appendChild(input);
  form.appendChild(save);
  form.appendChild(cancel);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const value = input.value.trim();
    if (!value) {
      announce("A task needs a title.", "error");
      return;
    }
    store.editTask(task.id, { title: value });
    announce("Task updated.");
  });

  item.querySelector(".task-body").appendChild(form);
  input.focus();
}

function render(state) {
  list.textContent = "";
  const tasks = visibleTasks(state);
  tasks.forEach((task) => list.appendChild(taskItem(task)));

  const total = counts(state);
  chips.forEach((chip) => {
    const filter = chip.dataset.filter;
    const active = filter === state.filter;
    chip.classList.toggle("is-active", active);
    chip.setAttribute("aria-pressed", active ? "true" : "false");
    const counter = chip.querySelector("[data-count]");
    if (counter) {
      counter.textContent = String(total[filter] === undefined ? total.all : total[filter]);
    }
  });

  const filterLabel = state.filter === "all" ? "all" : state.filter;
  emptyState.hidden = state.tasks.length > 0;
  if (state.tasks.length === 0) {
    emptyState.textContent = "Nothing here yet. Add the first task above.";
  } else if (tasks.length === 0) {
    emptyState.textContent = "No " + filterLabel + " tasks.";
  }
}

store.subscribe(render);

form.addEventListener("submit", (event) => {
  event.preventDefault();
  const title = titleInput.value.trim();
  if (!title) {
    announce("A task needs a title.", "error");
    titleInput.focus();
    return;
  }
  store.addTask({
    title: title,
    priority: priorityInput.value,
    dueDate: dueInput.value || null
  });
  titleInput.value = "";
  dueInput.value = "";
  titleInput.focus();
  announce("Task added.");
});

chips.forEach((chip) => {
  chip.addEventListener("click", () => {
    store.setFilter(chip.dataset.filter);
  });
});

clearCompletedButton.addEventListener("click", () => {
  const completed = counts(store.getState()).completed;
  if (completed === 0) {
    announce("There are no completed tasks to clear.");
    return;
  }
  store.clearCompleted();
  announce(completed + " completed task(s) cleared.");
});

exportButton.addEventListener("click", () => {
  const blob = new Blob([store.exportJSON()], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "tasklist-export.json";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  announce("Tasks exported.");
});

importInput.addEventListener("change", () => {
  const file = importInput.files && importInput.files[0];
  if (!file) {
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const count = store.importJSON(String(reader.result));
      announce(count + " task(s) imported.", "ok");
    } catch (error) {
      announce(error.message || "That file could not be imported.", "error");
    }
    importInput.value = "";
  };
  reader.readAsText(file);
});

document.addEventListener("keydown", (event) => {
  const tag = (event.target && event.target.tagName) || "";
  const typing = tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT";
  if (!typing && event.key === "n") {
    event.preventDefault();
    titleInput.focus();
  }
});

render(store.getState());
