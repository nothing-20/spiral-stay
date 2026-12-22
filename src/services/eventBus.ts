import { HostelEvent, HostelEventType, EventCallback } from "../types/event";
import { cloudSyncService } from "./cloudSyncService";

const HISTORY_KEY = "hostelos_db_event_history";

// Pre-seeded events to display in history logs on start
const SEED_HISTORY: HostelEvent[] = [
  {
    id: "EVT-SYS-101",
    eventType: "StudentAdmitted",
    timestamp: "2026-07-16T10:15:00Z",
    user: "Warden Operator",
    module: "student",
    entityId: "STU-94821",
    payloadSummary: "Ramesh Kumar admitted to Alpha Block Room 101.",
    payload: { name: "Ramesh Kumar", bedId: "BD-101-A" },
    status: "Success",
  },
  {
    id: "EVT-SYS-102",
    eventType: "BedOccupied",
    timestamp: "2026-07-16T11:45:00Z",
    user: "Warden Operator",
    module: "property",
    entityId: "BD-101-A",
    payloadSummary: "Bed space claimed: BD-101-A.",
    payload: { bedId: "BD-101-A", studentId: "STU-94821" },
    status: "Success",
  },
  {
    id: "EVT-SYS-103",
    eventType: "RentCollected",
    timestamp: "2026-07-16T14:20:00Z",
    user: "Accountant Professional",
    module: "finance",
    entityId: "TXN-8392",
    payloadSummary: "UPI Collection credit ₹9,500.",
    payload: { amount: 9500, mode: "UPI" },
    status: "Success",
  },
];

const initializeEventHistory = () => {
  if (!localStorage.getItem(HISTORY_KEY)) {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(SEED_HISTORY));
  }
};

initializeEventHistory();

// Global Subscription Map
const subscriptions: Record<string, EventCallback[]> = {};

export const eventBus = {
  // Subscribe to an event
  subscribe: (eventType: HostelEventType, callback: EventCallback): void => {
    if (!subscriptions[eventType]) {
      subscriptions[eventType] = [];
    }
    subscriptions[eventType].push(callback);
  },

  // Unsubscribe from an event
  unsubscribe: (eventType: HostelEventType, callback: EventCallback): void => {
    if (!subscriptions[eventType]) return;
    subscriptions[eventType] = subscriptions[eventType].filter((cb) => cb !== callback);
  },

  // Publish an event
  publish: async (event: Omit<HostelEvent, "id" | "timestamp" | "status">): Promise<HostelEvent> => {
    const newEvent: HostelEvent = {
      ...event,
      id: `EVT-${Math.floor(Math.random() * 90000) + 10000}`,
      timestamp: new Date().toISOString(),
      status: "Success",
    };

    // Save to Event History List
    const history = eventBus.getEventHistory();
    localStorage.setItem(HISTORY_KEY, JSON.stringify([newEvent, ...history].slice(0, 200)));
    void cloudSyncService.persistDoc(
      "events",
      newEvent.id,
      newEvent as unknown as Record<string, unknown>
    );

    // Dispatch Event callbacks asynchronously
    const callbacks = subscriptions[newEvent.eventType] || [];
    for (const cb of callbacks) {
      try {
        await cb(newEvent);
      } catch (err) {
        console.error(`Error in event callback for ${newEvent.eventType}:`, err);
        newEvent.status = "Failed";
      }
    }

    // Trigger custom window notification event for observers
    window.dispatchEvent(new Event("hostelos_event_published"));

    return newEvent;
  },

  // Fetch Event History logs
  getEventHistory: (): HostelEvent[] => {
    const data = localStorage.getItem(HISTORY_KEY);
    if (data) return JSON.parse(data);
    return cloudSyncService.isCloudEnabled() ? [] : SEED_HISTORY;
  },
};
