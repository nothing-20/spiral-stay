// src/services/customizationService.ts

import { CustomizationConfig, CustomField, CustomForm, CustomStatus, CustomLabel, CustomMenuItem, DashboardLayout, CustomValidation, CustomAction } from "../types/customization";
import { eventBus } from "./eventBus";
import { HostelEventType } from "../types/event";

const CONFIG_KEY = "hostelos_customization";

function loadConfig(): CustomizationConfig {
  const data = localStorage.getItem(CONFIG_KEY);
  if (data) {
    try {
      return JSON.parse(data) as CustomizationConfig;
    } catch (e) {
      console.error("Failed to parse customization config", e);
    }
  }
  // default empty config
  return {
    fields: [],
    forms: [],
    statuses: [],
    labels: [],
    menus: [],
    dashboards: [],
    validations: [],
    actions: [],
  };
}

function saveConfig(config: CustomizationConfig) {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
  // publish generic update event for any change
  eventBus.publish({
    eventType: "CustomizationUpdated" as HostelEventType,
    user: "System",
    module: "customization",
    entityId: "global",
    payloadSummary: "Customization configuration updated",
    payload: config,
    timestamp: new Date().toISOString(),
    status: "Success",
    id: `EVT-${Math.random().toString(36).substr(2, 9)}`,
  });
}

// ---------- Field APIs ----------
export const customizationService = {
  // generic getters
  getConfig: (): CustomizationConfig => loadConfig(),

  // Fields
  addField: (field: CustomField) => {
    const cfg = loadConfig();
    cfg.fields.push(field);
    saveConfig(cfg);
    eventBus.publish({
      eventType: "CustomizationCreated" as HostelEventType,
      user: "System",
      module: "customization",
      entityId: field.id,
      payloadSummary: `Custom field ${field.label} created for ${field.entity}`,
      payload: field,
      timestamp: new Date().toISOString(),
      status: "Success",
      id: `EVT-${Math.random().toString(36).substr(2, 9)}`,
    });
  },
  updateField: (field: CustomField) => {
    const cfg = loadConfig();
    const idx = cfg.fields.findIndex((f) => f.id === field.id);
    if (idx >= 0) {
      cfg.fields[idx] = field;
      saveConfig(cfg);
      eventBus.publish({
        eventType: "CustomizationUpdated" as HostelEventType,
        user: "System",
        module: "customization",
        entityId: field.id,
        payloadSummary: `Custom field ${field.label} updated`,
        payload: field,
        timestamp: new Date().toISOString(),
        status: "Success",
        id: `EVT-${Math.random().toString(36).substr(2, 9)}`,
      });
    }
  },
  deleteField: (fieldId: string) => {
    const cfg = loadConfig();
    cfg.fields = cfg.fields.filter((f) => f.id !== fieldId);
    saveConfig(cfg);
    eventBus.publish({
      eventType: "CustomizationDeleted" as HostelEventType,
      user: "System",
      module: "customization",
      entityId: fieldId,
      payloadSummary: `Custom field ${fieldId} deleted`,
      payload: {},
      timestamp: new Date().toISOString(),
      status: "Success",
      id: `EVT-${Math.random().toString(36).substr(2, 9)}`,
    });
  },

  // Forms (basic replace whole form for an entity)
  saveForm: (form: CustomForm) => {
    const cfg = loadConfig();
    const idx = cfg.forms.findIndex((f) => f.entity === form.entity);
    if (idx >= 0) cfg.forms[idx] = form; else cfg.forms.push(form);
    saveConfig(cfg);
  },

  // Statuses
  setStatuses: (entity: string, statuses: CustomStatus[]) => {
    const cfg = loadConfig();
    // remove existing for entity
    cfg.statuses = cfg.statuses.filter((s) => s.entity !== entity);
    cfg.statuses.push(...statuses.map((s) => ({ ...s, entity })));
    saveConfig(cfg);
  },

  // Labels
  setLabel: (label: CustomLabel) => {
    const cfg = loadConfig();
    // replace if exists
    cfg.labels = cfg.labels.filter((l) => l.original !== label.original);
    cfg.labels.push(label);
    saveConfig(cfg);
  },

  // Menus
  setMenus: (menus: CustomMenuItem[]) => {
    const cfg = loadConfig();
    cfg.menus = menus;
    saveConfig(cfg);
  },

  // Dashboards
  saveDashboard: (layout: DashboardLayout) => {
    const cfg = loadConfig();
    const idx = cfg.dashboards.findIndex((d) => d.id === layout.id);
    if (idx >= 0) cfg.dashboards[idx] = layout; else cfg.dashboards.push(layout);
    saveConfig(cfg);
  },

  // Validations
  setValidations: (entity: string, rules: CustomValidation) => {
    const cfg = loadConfig();
    cfg.validations = cfg.validations.filter((v) => v.entity !== entity);
    cfg.validations.push({ entity, rules: rules.rules });
    saveConfig(cfg);
  },

  // Actions
  setActions: (actions: CustomAction[]) => {
    const cfg = loadConfig();
    cfg.actions = actions;
    saveConfig(cfg);
  },

  // Export / Import
  exportConfig: (): string => JSON.stringify(loadConfig(), null, 2),
  importConfig: (json: string) => {
    try {
      const cfg = JSON.parse(json) as CustomizationConfig;
      saveConfig(cfg);
    } catch (e) {
      console.error("Invalid customization import", e);
    }
  },
};

export default customizationService;
