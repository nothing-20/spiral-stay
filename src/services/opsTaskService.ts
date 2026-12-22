import { cloudSyncService, COLLECTION_CACHE_MAP } from "./cloudSyncService";

export interface OpsTaskItem {
  id: string;
  title: string;
  dueDate: string;
  priority: "High" | "Medium" | "Low";
  completed: boolean;
  notes?: string;
}

const TASKS_KEY = COLLECTION_CACHE_MAP.opsTasks;

const SEED_TASKS: OpsTaskItem[] = [
  {
    id: "TSK-01",
    title: "Collect pending Aadhaar docs from Arun Singh",
    dueDate: "2026-07-17",
    priority: "High",
    completed: false,
    notes: "Contact via WhatsApp.",
  },
  {
    id: "TSK-02",
    title: "Verify kitchen detergent stock levels",
    dueDate: "2026-07-16",
    priority: "Medium",
    completed: false,
  },
  {
    id: "TSK-03",
    title: "Audit Room 102 water taps",
    dueDate: "2026-07-18",
    priority: "Low",
    completed: false,
  },
];

export const opsTaskService = {
  getTasks(): OpsTaskItem[] {
    const stored = localStorage.getItem(TASKS_KEY);
    if (stored) {
      return JSON.parse(stored) as OpsTaskItem[];
    }
    if (!cloudSyncService.isCloudEnabled()) {
      localStorage.setItem(TASKS_KEY, JSON.stringify(SEED_TASKS));
      return SEED_TASKS;
    }
    return [];
  },

  addTask(input: Omit<OpsTaskItem, "id">): OpsTaskItem {
    const newTask: OpsTaskItem = {
      ...input,
      id: `TSK-${Math.floor(Math.random() * 900) + 100}`,
    };
    const updated = [...opsTaskService.getTasks(), newTask];
    localStorage.setItem(TASKS_KEY, JSON.stringify(updated));
    void cloudSyncService.persistDoc("opsTasks", newTask.id, { ...newTask });
    return newTask;
  },

  toggleTask(taskId: string): OpsTaskItem[] {
    const current = opsTaskService.getTasks();
    let toggled: OpsTaskItem | undefined;
    const updated = current.map((t) => {
      if (t.id === taskId) {
        toggled = { ...t, completed: !t.completed };
        return toggled;
      }
      return t;
    });
    localStorage.setItem(TASKS_KEY, JSON.stringify(updated));
    if (toggled) {
      void cloudSyncService.persistDoc("opsTasks", toggled.id, { ...toggled });
    }
    return updated;
  },

  deleteTask(taskId: string): OpsTaskItem[] {
    const updated = opsTaskService.getTasks().filter((t) => t.id !== taskId);
    localStorage.setItem(TASKS_KEY, JSON.stringify(updated));
    void cloudSyncService.removeDoc("opsTasks", taskId);
    return updated;
  },
};
