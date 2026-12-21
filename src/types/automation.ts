import { HostelEventType } from "./event";

export type ConditionOperator = "equals" | "greater_than" | "less_than" | "contains";

export interface RuleCondition {
  field: string; // e.g. "category", "amount", "currentStock"
  operator: ConditionOperator;
  value: string | number;
}

export type ActionType = 
  | "Create Task" 
  | "Generate Alert" 
  | "Create Timeline Entry" 
  | "Create Internal Note";

export interface RuleAction {
  type: ActionType;
  payload: Record<string, unknown>; // e.g. { title: "Reorder", notes: "Check inventory" }
}

export interface AutomationRule {
  id: string;
  name: string;
  trigger: HostelEventType;
  conditions: RuleCondition[];
  actions: RuleAction[];
  enabled: boolean;
  lastRun?: string;
  executionCount: number;
}

export interface RuleExecutionLog {
  id: string; // e.g. "LOG-93821"
  ruleId: string;
  ruleName: string;
  triggerEvent: string;
  conditionsEvaluated: string;
  actionsExecuted: string;
  timestamp: string;
  result: "Success" | "Failed";
  errorDetails?: string;
}
