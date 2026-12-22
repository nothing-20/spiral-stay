// SOP Service for managing templates and instances
import { eventBus } from "./eventBus";
import { HostelEventType } from "../types/event";
import { SOPTemplate, SOPInstance, SOPInstanceStep } from "../types/sop";
import { cloudSyncService } from "./cloudSyncService";

// Local storage keys
const SOP_TEMPLATES_KEY = "hostelos_db_sop_templates";
const SOP_INSTANCES_KEY = "hostelos_db_sop_instances";

// Helper to load data
const loadTemplates = (): SOPTemplate[] => {
  const data = localStorage.getItem(SOP_TEMPLATES_KEY);
  return data ? JSON.parse(data) : [];
};
const loadInstances = (): SOPInstance[] => {
  const data = localStorage.getItem(SOP_INSTANCES_KEY);
  return data ? JSON.parse(data) : [];
};

// Persist helpers
const saveTemplates = (templates: SOPTemplate[]) => {
  const prev = loadTemplates();
  localStorage.setItem(SOP_TEMPLATES_KEY, JSON.stringify(templates));
  const ids = new Set(templates.map((t) => t.id));
  for (const tpl of templates) {
    void cloudSyncService.persistDoc(
      "sopTemplates",
      tpl.id,
      tpl as unknown as Record<string, unknown>
    );
  }
  for (const old of prev) {
    if (!ids.has(old.id)) {
      void cloudSyncService.removeDoc("sopTemplates", old.id);
    }
  }
};
const saveInstances = (instances: SOPInstance[]) => {
  const prev = loadInstances();
  localStorage.setItem(SOP_INSTANCES_KEY, JSON.stringify(instances));
  const ids = new Set(instances.map((i) => i.id));
  for (const inst of instances) {
    void cloudSyncService.persistDoc(
      "sopInstances",
      inst.id,
      inst as unknown as Record<string, unknown>
    );
  }
  for (const old of prev) {
    if (!ids.has(old.id)) {
      void cloudSyncService.removeDoc("sopInstances", old.id);
    }
  }
};

export const sopService = {
  // ------------------- TEMPLATE API -------------------
  getTemplates: (): SOPTemplate[] => loadTemplates(),

  getTemplateById: (id: string): SOPTemplate | undefined =>
    loadTemplates().find((t) => t.id === id),

  createTemplate: (
    template: Omit<SOPTemplate, "id" | "version" | "createdAt" | "updatedAt">
  ): SOPTemplate => {
    const templates = loadTemplates();
    const newTemplate: SOPTemplate = {
      ...template,
      id: `SOP-${Date.now()}`,
      version: 1,
      enabled: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    templates.push(newTemplate);
    saveTemplates(templates);
    return newTemplate;
  },

  updateTemplate: (
    id: string,
    updates: Partial<Omit<SOPTemplate, "id" | "createdAt">>
  ): SOPTemplate | undefined => {
    const templates = loadTemplates();
    const idx = templates.findIndex((t) => t.id === id);
    if (idx === -1) return undefined;
    const upd = {
      ...templates[idx],
      ...updates,
      updatedAt: new Date().toISOString(),
    } as SOPTemplate;
    templates[idx] = upd;
    saveTemplates(templates);
    return upd;
  },

  deleteTemplate: (id: string): boolean => {
    const templates = loadTemplates();
    const filtered = templates.filter((t) => t.id !== id);
    if (filtered.length === templates.length) return false;
    saveTemplates(filtered);
    return true;
  },

  cloneTemplate: (id: string): SOPTemplate | undefined => {
    const original = sopService.getTemplateById(id);
    if (!original) return undefined;
    const templates = loadTemplates();
    const cloned: SOPTemplate = {
      ...original,
      id: `SOP-${Date.now()}`,
      version: original.version + 1,
      name: `${original.name} (v${original.version + 1})`,
      enabled: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    templates.push(cloned);
    saveTemplates(templates);
    return cloned;
  },

  // ------------------- INSTANCE API -------------------
  getInstances: (): SOPInstance[] => loadInstances(),

  getInstanceById: (id: string): SOPInstance | undefined =>
    loadInstances().find((i) => i.id === id),

  startInstance: (
    templateId: string,
    initiatedBy: string,
    relatedEntityId?: string
  ): SOPInstance | undefined => {
    const template = sopService.getTemplateById(templateId);
    if (!template) return undefined;
    const instances = loadInstances();
    const instanceSteps: SOPInstanceStep[] = template.steps.map((s) => ({
      ...s,
      status: "Pending",
    }));
    const newInstance: SOPInstance = {
      id: `SOPINST-${Date.now()}`,
      templateId: template.id,
      templateVersion: template.version,
      startedAt: new Date().toISOString(),
      status: "InProgress",
      steps: instanceSteps,
      initiatedBy,
      relatedEntityId,
    };
    instances.push(newInstance);
    saveInstances(instances);
    // Publish SOPStarted event
    eventBus.publish({
      eventType: "SOPStarted" as HostelEventType,
      user: initiatedBy,
      module: "sop",
      entityId: newInstance.id,
      payloadSummary: `SOP ${template.name} started`,
      payload: { instanceId: newInstance.id, templateId },
    });
    return newInstance;
  },

  completeStep: (
    instanceId: string,
    stepId: string,
    notes?: string,
    attachedDocumentIds?: string[]
  ): SOPInstance | undefined => {
    const instances = loadInstances();
    const idx = instances.findIndex((i) => i.id === instanceId);
    if (idx === -1) return undefined;
    const instance = instances[idx];
    const step = instance.steps.find((s) => s.id === stepId);
    if (!step) return undefined;
    if (step.status !== "Pending") return instance;
    step.status = "Completed";
    step.completedAt = new Date().toISOString();
    if (notes) step.notes = notes;
    if (attachedDocumentIds) step.attachedDocumentIds = attachedDocumentIds;
    // Publish step completed event
    eventBus.publish({
      eventType: "SOPStepCompleted" as HostelEventType,
      user: instance.initiatedBy,
      module: "sop",
      entityId: instance.id,
      payloadSummary: `Step ${step.title} completed`,
      payload: { instanceId, stepId },
    });
    const allDone = instance.steps.every((s) => s.status === "Completed");
    if (allDone) {
      instance.status = "Completed";
      instance.completedAt = new Date().toISOString();
      eventBus.publish({
        eventType: "SOPCompleted" as HostelEventType,
        user: instance.initiatedBy,
        module: "sop",
        entityId: instance.id,
        payloadSummary: `SOP instance completed`,
        payload: { instanceId },
      });
    }
    instances[idx] = instance;
    saveInstances(instances);
    return instance;
  },

  cancelInstance: (instanceId: string, cancelledBy: string): boolean => {
    const instances = loadInstances();
    const idx = instances.findIndex((i) => i.id === instanceId);
    if (idx === -1) return false;
    const instance = instances[idx];
    if (instance.status !== "InProgress") return false;
    instance.status = "Cancelled";
    instance.completedAt = new Date().toISOString();
    // Publish cancellation (reusing SOPCompleted with note)
    eventBus.publish({
      eventType: "SOPCompleted" as HostelEventType,
      user: cancelledBy,
      module: "sop",
      entityId: instance.id,
      payloadSummary: `SOP instance cancelled`,
      payload: { instanceId },
    });
    instances[idx] = instance;
    saveInstances(instances);
    return true;
  },
};
