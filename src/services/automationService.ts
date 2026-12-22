import { AutomationRule, RuleExecutionLog } from "../types/automation";
import { HostelEvent } from "../types/event";
import { workflowService } from "./workflowService";
import { cloudSyncService } from "./cloudSyncService";
import { opsTaskService } from "./opsTaskService";

const RULES_KEY = "hostelos_db_automation_rules";
const LOGS_KEY = "hostelos_db_automation_logs";

// Pre-seeded rules
const SEED_RULES: AutomationRule[] = [
  {
    id: "RUL-101",
    name: "Auto Task on Low Stock Alert",
    trigger: "LowStockDetected",
    conditions: [
      { field: "stockRemaining", operator: "less_than", value: 30 }
    ],
    actions: [
      {
        type: "Create Task",
        payload: { title: "Urgent: Reorder stock items immediately", priority: "High" }
      }
    ],
    enabled: true,
    executionCount: 0
  },
  {
    id: "RUL-102",
    name: "Onboarding Welcome Kit Allocation",
    trigger: "StudentAdmitted",
    conditions: [], // always execute
    actions: [
      {
        type: "Create Task",
        payload: { title: "Prepare resident Welcome toiletries kit bag", priority: "Medium" }
      }
    ],
    enabled: true,
    executionCount: 0
  }
];

const initializeAutomationStorage = () => {
  if (!localStorage.getItem(RULES_KEY)) {
    localStorage.setItem(RULES_KEY, JSON.stringify(SEED_RULES));
    localStorage.setItem(LOGS_KEY, JSON.stringify([]));
  }
};

initializeAutomationStorage();

export const automationService = {
  getRules: (): AutomationRule[] => {
    const data = localStorage.getItem(RULES_KEY);
    if (data) return JSON.parse(data);
    return cloudSyncService.isCloudEnabled() ? [] : SEED_RULES;
  },

  getLogs: (): RuleExecutionLog[] => {
    const data = localStorage.getItem(LOGS_KEY);
    return data ? JSON.parse(data) : [];
  },

  saveRules: (rules: AutomationRule[]): void => {
    const previous = automationService.getRules();
    localStorage.setItem(RULES_KEY, JSON.stringify(rules));
    const currentIds = new Set(rules.map((r) => r.id));
    for (const rule of rules) {
      void cloudSyncService.persistDoc(
        "automationRules",
        rule.id,
        rule as unknown as Record<string, unknown>
      );
    }
    for (const prev of previous) {
      if (!currentIds.has(prev.id)) {
        void cloudSyncService.removeDoc("automationRules", prev.id);
      }
    }
  },

  saveLogs: (logs: RuleExecutionLog[]): void => {
    localStorage.setItem(LOGS_KEY, JSON.stringify(logs));
    if (logs[0]) {
      void cloudSyncService.persistDoc(
        "automationLogs",
        logs[0].id,
        logs[0] as unknown as Record<string, unknown>
      );
    }
  },

  evaluateAndExecute: async (event: HostelEvent): Promise<void> => {
    const rules = automationService.getRules();
    const activeRules = rules.filter(r => r.enabled && r.trigger === event.eventType);

    if (activeRules.length === 0) return;

    const logs = automationService.getLogs();
    const updatedRules = [...rules];

    for (const rule of activeRules) {
      let isMatch = true;

      // Evaluate conditions
      for (const cond of rule.conditions) {
        const val = event.payload ? event.payload[cond.field] : undefined;
        if (val === undefined) {
          isMatch = false;
          break;
        }

        if (cond.operator === "equals" && String(val) !== String(cond.value)) isMatch = false;
        else if (cond.operator === "contains" && !String(val).toLowerCase().includes(String(cond.value).toLowerCase())) isMatch = false;
        else if (cond.operator === "greater_than" && Number(val) <= Number(cond.value)) isMatch = false;
        else if (cond.operator === "less_than" && Number(val) >= Number(cond.value)) isMatch = false;

        if (!isMatch) break;
      }

      if (isMatch) {
        // Execute Actions
        const actionLogs: string[] = [];
        try {
          for (const action of rule.actions) {
            if (action.type === "Create Task") {
              const taskTitle = `${action.payload.title} (Target: ${event.entityId})`;
              const prioRaw = String(action.payload.priority || "Medium");
              const priority: "High" | "Medium" | "Low" =
                prioRaw === "High" || prioRaw === "Low" ? prioRaw : "Medium";
              opsTaskService.addTask({
                title: taskTitle,
                dueDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().split("T")[0],
                priority,
                completed: false,
              });
              actionLogs.push(`Task created: '${taskTitle}'`);
            } else if (action.type === "Create Timeline Entry") {
              const titleText =
                typeof action.payload.title === "string" ? action.payload.title : "Trigger Alert";
              workflowService.addTimelineEvent({
                user: "Automation Rules Engine",
                workflowName: "System Automation Run",
                action: titleText,
                referenceId: event.entityId
              });
              actionLogs.push(`Timeline event generated.`);
            } else {
              actionLogs.push(`Action type ${action.type} simulated.`);
            }
          }

          // Record Log
          const newLog: RuleExecutionLog = {
            id: `LOG-${Math.floor(Math.random() * 90000) + 10000}`,
            ruleId: rule.id,
            ruleName: rule.name,
            triggerEvent: event.eventType,
            conditionsEvaluated: rule.conditions.length > 0 
              ? rule.conditions.map(c => `${c.field} ${c.operator} ${c.value}`).join(" AND ") 
              : "No conditions defined",
            actionsExecuted: actionLogs.join(", "),
            timestamp: new Date().toISOString(),
            result: "Success"
          };

          // Increment Rule counters
          const targetRuleIdx = updatedRules.findIndex(r => r.id === rule.id);
          if (targetRuleIdx !== -1) {
            updatedRules[targetRuleIdx] = {
              ...updatedRules[targetRuleIdx],
              executionCount: updatedRules[targetRuleIdx].executionCount + 1,
              lastRun: new Date().toISOString()
            };
          }

          logs.unshift(newLog);
        } catch (err: unknown) {
          const failLog: RuleExecutionLog = {
            id: `LOG-${Math.floor(Math.random() * 90000) + 10000}`,
            ruleId: rule.id,
            ruleName: rule.name,
            triggerEvent: event.eventType,
            conditionsEvaluated: "Evaluated True",
            actionsExecuted: "Execution aborted",
            timestamp: new Date().toISOString(),
            result: "Failed",
            errorDetails: err instanceof Error ? err.message : "Failed action processing."
          };
          logs.unshift(failLog);
        }
      }
    }

    automationService.saveRules(updatedRules);
    automationService.saveLogs(logs.slice(0, 100)); // cap at 100 logs

    // Dispatch reload trigger
    window.dispatchEvent(new Event("hostelos_automation_executed"));
  }
};
