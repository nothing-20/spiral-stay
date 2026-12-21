// src/types/customization.ts

import { UserRole } from "../types/user";

// --------------------------------------------------
// Custom Field Types
// --------------------------------------------------
export type CustomFieldType =
  | "text"
  | "number"
  | "currency"
  | "date"
  | "time"
  | "email"
  | "phone"
  | "dropdown"
  | "multiSelect"
  | "checkbox"
  | "radio"
  | "fileUpload"
  | "image"
  // future types
  | "signature"
  | "gps";

export interface CustomFieldOption {
  label: string;
  value: string;
}

export interface CustomField {
  id: string; // uuid
  entity: string; // e.g., "Student", "Staff"
  name: string; // internal key
  label: string; // displayed label
  type: CustomFieldType;
  required: boolean;
  // optional default value
  defaultValue?: unknown;
  // for dropdown, multiSelect, radio, checkbox
  options?: CustomFieldOption[];
  // ordering in the form
  order: number;
}

// --------------------------------------------------
// Custom Form Layout
// --------------------------------------------------
export interface FormSection {
  id: string;
  title: string;
  order: number;
  fields: string[]; // array of CustomField.id
}

export interface FormTab {
  id: string;
  title: string;
  order: number;
  sections: FormSection[];
}

export interface CustomForm {
  entity: string;
  version: number;
  tabs: FormTab[];
  // optional global hide/reorder can be derived from tabs/sections
}

// --------------------------------------------------
// Custom Statuses
// --------------------------------------------------
export interface CustomStatus {
  entity: string;
  name: string;
  color?: string; // optional UI color
}

// --------------------------------------------------
// Custom Labels (module renaming)
// --------------------------------------------------
export interface CustomLabel {
  original: string; // e.g., "Student"
  replacement: string; // e.g., "Resident"
}

// --------------------------------------------------
// Custom Menu Items
// --------------------------------------------------
export interface CustomMenuItem {
  id: string; // matches navigation item id if needed
  title: string;
  path: string;
  icon?: string; // optional icon name
  order: number;
  hidden: boolean;
  pinned: boolean;
}

// --------------------------------------------------
// Dashboard Layout
// --------------------------------------------------
export interface DashboardWidget {
  id: string;
  type: string; // widget type identifier
  x: number;
  y: number;
  w: number;
  h: number;
  props?: Record<string, unknown>;
}

export interface DashboardLayout {
  id: string;
  name: string;
  ownerRole: UserRole; // who can view/edit
  widgets: DashboardWidget[];
}

// --------------------------------------------------
// Custom Validations
// --------------------------------------------------
export interface ValidationRule {
  fieldId: string; // references CustomField.id
  type: "required" | "min" | "max" | "pattern" | "custom";
  value?: unknown; // e.g., min number, regex pattern
  message?: string;
  // conditional validation can be expressed via a simple expression
  condition?: string; // e.g., "otherField == 'Yes'"
}

export interface CustomValidation {
  entity: string;
  rules: ValidationRule[];
}

// --------------------------------------------------
// Custom Actions (quick actions)
// --------------------------------------------------
export interface CustomAction {
  id: string;
  name: string;
  entity: string; // the target entity type
  // a simple description of the action; actual execution is handled by the workflow engine
  description: string;
  // optional preset parameters
  parameters?: Record<string, unknown>;
}

export interface CustomizationConfig {
  fields: CustomField[];
  forms: CustomForm[];
  statuses: CustomStatus[];
  labels: CustomLabel[];
  menus: CustomMenuItem[];
  dashboards: DashboardLayout[];
  validations: CustomValidation[];
  actions: CustomAction[];
}
