const STORAGE_KEY = "dxbridge-warmup.tasks.v1";
const PRIORITIES = ["low", "normal", "high"];

export function createId() {
  return "task_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
}

export function normalisePriority(value) {
  const text = String(value || "normal").toLowerCase();
  return PRIORITIES.indexOf(text) === -1 ? "normal" : text;
}

export function createTask(input, now) {
  const title = String((input && input.title) || "").trim();
  if (!title) {
    throw new Error("A task needs a title");
  }
  const stamp = (now || (() => new Date().toISOString()))();
  return {
    id: (input && input.id) || createId(),
    title: title.slice(0, 140),
    notes: String((input && input.notes) || "").slice(0, 1000),
    dueDate: (input && input.dueDate) || null,
    priority: normalisePriority(input && input.priority),
    completed: Boolean(input && input.completed),
    createdAt: stamp,
    updatedAt: stamp,
    completedAt: (input && input.completed) ? stamp : null
  };
}

export function visibleTasks(state) {
  const filter = state.filter || "all";
  if (filter === "active") {
    return state.tasks.filter((task) => !task.completed);
  }
  if (filter === "completed") {
    return state.tasks.filter((task) => task.completed);
  }
  return state.tasks.slice();
}

export function counts(state) {
  const active = state.tasks.filter((task) => !task.completed).length;
  const completed = state.tasks.length - active;
  return { all: state.tasks.length, active: active, completed: completed };
}

function readStorage(storage) {
  if (!storage) {
    return [];
  }
  let raw;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch (error) {
    return [];
  }
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((task) => task && typeof task.title === "string");
  } catch (error) {
    return [];
  }
}

export function createStore(options) {
  const settings = options || {};
  const storage = settings.storage === undefined ? safeLocalStorage() : settings.storage;
  const now = settings.now || (() => new Date().toISOString());
  let state = { tasks: [], filter: "all" };
  const listeners = [];

  function safeLocalStorage() {
    try {
      if (typeof window === "undefined" || !window.localStorage) {
        return null;
      }
      return window.localStorage;
    } catch (error) {
      return null;
    }
  }

  function emit() {
    listeners.forEach((listener) => listener(state));
  }

  function persist() {
    if (!storage) {
      return;
    }
    try {
      storage.setItem(STORAGE_KEY, JSON.stringify(state.tasks));
    } catch (error) {
      /* storage full or unavailable: the app keeps working in memory */
    }
  }

  function commit(next) {
    state = next;
    persist();
    emit();
    return state;
  }

  function load() {
    const tasks = readStorage(storage).map((task) => createTask(task, () => task.createdAt || now()));
    commit({ tasks: tasks, filter: "all" });
  }

  load();

  return {
    getState() {
      return state;
    },
    subscribe(listener) {
      listeners.push(listener);
      listener(state);
      return () => {
        const index = listeners.indexOf(listener);
        if (index !== -1) {
          listeners.splice(index, 1);
        }
      };
    },
    addTask(input) {
      const task = createTask(input, now);
      const committed = commit({ tasks: state.tasks.concat([task]), filter: state.filter });
      return committed.tasks[committed.tasks.length - 1];
    },
    toggleTask(id) {
      const stamp = now();
      const tasks = state.tasks.map((task) => {
        if (task.id !== id) {
          return task;
        }
        const completed = !task.completed;
        return Object.assign({}, task, {
          completed: completed,
          completedAt: completed ? stamp : null,
          updatedAt: stamp
        });
      });
      commit({ tasks: tasks, filter: state.filter });
    },
    editTask(id, changes) {
      const stamp = now();
      const tasks = state.tasks.map((task) => {
        if (task.id !== id) {
          return task;
        }
        const merged = Object.assign({}, task, changes || {});
        return createTask(Object.assign({}, merged, { id: task.id, createdAt: task.createdAt }), () => stamp);
      });
      commit({ tasks: tasks, filter: state.filter });
    },
    removeTask(id) {
      commit({ tasks: state.tasks.filter((task) => task.id !== id), filter: state.filter });
    },
    clearCompleted() {
      commit({ tasks: state.tasks.filter((task) => !task.completed), filter: state.filter });
    },
    setFilter(filter) {
      commit({ tasks: state.tasks, filter: filter === "active" || filter === "completed" ? filter : "all" });
    },
    exportJSON() {
      return JSON.stringify({ exportedAt: now(), tasks: state.tasks }, null, 2);
    },
    importJSON(text) {
      let parsed;
      try {
        parsed = JSON.parse(text);
      } catch (error) {
        throw new Error("That file is not valid JSON");
      }
      const list = Array.isArray(parsed) ? parsed : parsed && parsed.tasks;
      if (!Array.isArray(list)) {
        throw new Error("That file does not contain tasks");
      }
      const tasks = list.map((task) => createTask(task, now));
      commit({ tasks: tasks, filter: state.filter });
      return tasks.length;
    }
  };
}
