import { WorkflowTemplate, WorkflowInstance, TimelineEvent } from "../types/workflow";
import { cloudSyncService } from "./cloudSyncService";

const KEYS = {
  INSTANCES: "hostelos_db_workflow_instances",
  TIMELINE: "hostelos_db_timeline_events",
};

// Seed workflow templates (read-only blueprints)
export const WORKFLOW_TEMPLATES: WorkflowTemplate[] = [
  {
    id: "TPL-ADMISSION",
    name: "Student Admission Workflow",
    description: "Orchestrates tenant onboarding, document audits, room allocation, and financial registration.",
    steps: [
      { id: "adm-info", title: "Student Information", description: "Collect student bio-data and contact details.", status: "Pending", requiredPermission: "write:operations" },
      { id: "adm-docs", title: "Document Collection", description: "Upload Aadhaar, PAN, and college IDs.", status: "Pending", requiredPermission: "write:operations" },
      { id: "adm-property", title: "Property Selection", description: "Select building block and floor level.", status: "Pending", requiredPermission: "write:operations" },
      { id: "adm-bed", title: "Bed Selection", description: "Query and select vacant beds.", status: "Pending", requiredPermission: "write:operations" },
      { id: "adm-plan", title: "Rent Plan Selection", description: "Bind rent and billing schedule.", status: "Pending", requiredPermission: "write:operations" },
      { id: "adm-payment", title: "Deposit Collection", description: "Log advance security deposit payment.", status: "Pending", requiredPermission: "write:finance" },
      { id: "adm-receipt", title: "Receipt Generation", description: "Print digital cash receipt.", status: "Pending", requiredPermission: "write:finance" },
      { id: "adm-review", title: "Admission Review", description: "Verify all checklist elements.", status: "Pending", requiredPermission: "write:operations" },
      { id: "adm-complete", title: "Completion", description: "Approve admission ledger.", status: "Pending", requiredPermission: "write:operations" },
    ],
  },
  {
    id: "TPL-RENT-COLLECT",
    name: "Monthly Rent Collection Workflow",
    description: "Coordinates rent collection, updates tenant balances, and logs cash/online invoices.",
    steps: [
      { id: "rc-select", title: "Select Student", description: "Lookup active resident details.", status: "Pending", requiredPermission: "write:finance" },
      { id: "rc-ledger", title: "Review Ledger", description: "Verify due balance and penalties.", status: "Pending", requiredPermission: "write:finance" },
      { id: "rc-bill", title: "Generate Bill", description: "Review and freeze monthly invoice.", status: "Pending", requiredPermission: "write:finance" },
      { id: "rc-payment", title: "Collect Payment", description: "Log cash, card, or UPI reference.", status: "Pending", requiredPermission: "write:finance" },
      { id: "rc-receipt", title: "Generate Receipt", description: "Print or email rent receipt.", status: "Pending", requiredPermission: "write:finance" },
      { id: "rc-update", title: "Update Ledger", description: "Apply transaction credit.", status: "Pending", requiredPermission: "write:finance" },
      { id: "rc-complete", title: "Complete Process", description: "Finalize monthly transaction.", status: "Pending", requiredPermission: "write:finance" },
    ],
  },
  {
    id: "TPL-CHECKOUT",
    name: "Student Checkout Workflow",
    description: "Manages student vacation, room inspection audits, and deposit refunds.",
    steps: [
      { id: "co-req", title: "Checkout Request", description: "Review checkout dates.", status: "Pending", requiredPermission: "write:operations" },
      { id: "co-inspect", title: "Room Inspection", description: "Audit wall paints and furniture conditions.", status: "Pending", requiredPermission: "write:operations" },
      { id: "co-damage", title: "Damage Assessment", description: "Record asset damage penalties.", status: "Pending", requiredPermission: "write:operations" },
      { id: "co-refund", title: "Deposit Refund", description: "Refund security deposit after adjustments.", status: "Pending", requiredPermission: "write:finance" },
      { id: "co-release", title: "Bed Release", description: "Mark allocated bed as Available.", status: "Pending", requiredPermission: "write:operations" },
      { id: "co-archive", title: "Archive Student", description: "Transfer tenant record to archives.", status: "Pending", requiredPermission: "write:operations" },
      { id: "co-complete", title: "Completion", description: "Approve vacation ledger.", status: "Pending", requiredPermission: "write:operations" },
    ],
  },
  {
    id: "TPL-PURCHASE",
    name: "Inventory Purchase Workflow",
    description: "Logs grocery or hardware purchases, updates stock counts, and registers business expenses.",
    steps: [
      { id: "ip-supplier", title: "Supplier Selection", description: "Choose vendor profile.", status: "Pending", requiredPermission: "write:operations" },
      { id: "ip-items", title: "Item Selection", description: "Add hardware or grocery lines.", status: "Pending", requiredPermission: "write:operations" },
      { id: "ip-qty", title: "Quantity", description: "Declare stock counts.", status: "Pending", requiredPermission: "write:operations" },
      { id: "ip-cost", title: "Cost Details", description: "Verify unit prices and totals.", status: "Pending", requiredPermission: "write:operations" },
      { id: "ip-stock", title: "Stock Update", description: "Add items to storage levels.", status: "Pending", requiredPermission: "write:operations" },
      { id: "ip-expense", title: "Expense Recording", description: "Log cash outflow to expenses registry.", status: "Pending", requiredPermission: "write:finance" },
      { id: "ip-complete", title: "Completion", description: "Approve stock update ledger.", status: "Pending", requiredPermission: "write:operations" },
    ],
  },
];

// Seed timeline events (audit trail)
const SEED_TIMELINE: TimelineEvent[] = [
  { id: "EVT-01", timestamp: "2026-07-16T10:15:00Z", user: "Warden Manager", workflowName: "Student Admission Workflow", action: "Tenant Admitted", referenceId: "TEN-9482" },
  { id: "EVT-02", timestamp: "2026-07-16T11:45:00Z", user: "Warden Manager", workflowName: "Student Admission Workflow", action: "Bed Assigned: Room 101 Bed A", referenceId: "BD-101-A" },
  { id: "EVT-03", timestamp: "2026-07-16T14:20:00Z", user: "Accountant Professional", workflowName: "Monthly Rent Collection Workflow", action: "Rent Collected: ₹9,500", referenceId: "TXN-8392" },
  { id: "EVT-04", timestamp: "2026-07-16T15:10:00Z", user: "Warden Manager", workflowName: "Student Checkout Workflow", action: "Room Vacated: Room 202", referenceId: "TEN-3921" },
  { id: "EVT-05", timestamp: "2026-07-16T16:05:00Z", user: "Warden Manager", workflowName: "Inventory Purchase Workflow", action: "Groceries Inventory Purchased: ₹4,500", referenceId: "EXP-2941" },
];

const initializeWorkflowDb = () => {
  if (!localStorage.getItem(KEYS.TIMELINE)) {
    localStorage.setItem(KEYS.TIMELINE, JSON.stringify(SEED_TIMELINE));
    localStorage.setItem(KEYS.INSTANCES, JSON.stringify([]));
  }
};

initializeWorkflowDb();

export const workflowService = {
  // Timeline events getters
  getTimeline: (): TimelineEvent[] => {
    const list = localStorage.getItem(KEYS.TIMELINE);
    if (list) return JSON.parse(list) as TimelineEvent[];
    return cloudSyncService.isCloudEnabled() ? [] : SEED_TIMELINE;
  },

  addTimelineEvent: (event: Omit<TimelineEvent, "id" | "timestamp">): TimelineEvent => {
    const list = workflowService.getTimeline();
    const newEvent: TimelineEvent = {
      ...event,
      id: `EVT-${Math.floor(Math.random() * 9000) + 1000}`,
      timestamp: new Date().toISOString(),
    };
    localStorage.setItem(KEYS.TIMELINE, JSON.stringify([newEvent, ...list]));
    void cloudSyncService.persistDoc("timelineEvents", newEvent.id, { ...newEvent });
    return newEvent;
  },

  // Active instances CRUD
  getInstances: (): WorkflowInstance[] => {
    const list = localStorage.getItem(KEYS.INSTANCES);
    return list ? JSON.parse(list) : [];
  },

  saveInstance: (instance: WorkflowInstance): void => {
    const list = workflowService.getInstances();
    const exists = list.some((i) => i.id === instance.id);
    const nextInstance: WorkflowInstance = exists
      ? { ...instance, updatedAt: new Date().toISOString() }
      : { ...instance, startedAt: new Date().toISOString(), updatedAt: new Date().toISOString() };
    const updated = exists
      ? list.map((i) => (i.id === instance.id ? nextInstance : i))
      : [...list, nextInstance];

    localStorage.setItem(KEYS.INSTANCES, JSON.stringify(updated));
    void cloudSyncService.persistDoc("workflowInstances", nextInstance.id, { ...nextInstance });
  },

  deleteInstance: (id: string): void => {
    const list = workflowService.getInstances();
    localStorage.setItem(KEYS.INSTANCES, JSON.stringify(list.filter((i) => i.id !== id)));
    void cloudSyncService.removeDoc("workflowInstances", id);
  },

  createInstanceFromTemplate: (templateId: string, operator: string): WorkflowInstance => {
    const tpl = WORKFLOW_TEMPLATES.find((t) => t.id === templateId);
    if (!tpl) throw new Error("Template not found");

    const newInst: WorkflowInstance = {
      id: `WF-${Math.floor(Math.random() * 90000) + 10000}`,
      templateId,
      name: tpl.name,
      currentStepIndex: 0,
      status: "Running",
      data: {},
      startedAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      operator,
    };

    workflowService.saveInstance(newInst);
    return newInst;
  },
};
