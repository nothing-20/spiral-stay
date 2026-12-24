import React, { useState, useEffect, useMemo } from "react";
import { automationService } from "../services/automationService";
import { eventBus } from "../services/eventBus";
import { useToast } from "../hooks/useToast";
import { useDialog } from "../hooks/useDialog";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "../components/ui/Table";
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "../components/ui/Dialog";
import { EmptyState } from "../components/ui/EmptyState";
import { StatCardWidget } from "../components/dashboard/widgets/StatCardWidget";
import { 
  Play, 
  Plus, 
  Trash2, 
  Copy, 
  CheckCircle, 
  XCircle, 
  Cpu, 
  Settings, 
  ToggleLeft,
  ToggleRight,
  GitCommit
} from "lucide-react";
import { AutomationRule, RuleExecutionLog, RuleCondition, RuleAction, ActionType, ConditionOperator } from "../types/automation";
import { HostelEventType } from "../types/event";

export const AutomationConsole: React.FC = () => {
  const toast = useToast();
  const dialog = useDialog();

  const [rules, setRules] = useState<AutomationRule[]>(() => automationService.getRules());
  const [logs, setLogs] = useState<RuleExecutionLog[]>(() => automationService.getLogs());

  // Dialog state
  const [isBuilderOpen, setIsBuilderOpen] = useState(false);
  const [ruleName, setRuleName] = useState("");
  const [ruleTrigger, setRuleTrigger] = useState<HostelEventType>("LowStockDetected");
  
  // Single Condition Form
  const [condField, setCondField] = useState("stockRemaining");
  const [condOperator, setCondOperator] = useState<ConditionOperator>("less_than");
  const [condValue, setCondValue] = useState("");

  // Action Form
  const [actionType, setActionType] = useState<ActionType>("Create Task");
  const [actionTitle, setActionTitle] = useState("");
  const [actionPriority, setActionPriority] = useState("Medium");

  const loadData = () => {
    setRules(automationService.getRules());
    setLogs(automationService.getLogs());
  };

  useEffect(() => {
    const handleEventUpdate = () => {
      loadData();
    };
    window.addEventListener("hostelos_automation_executed", handleEventUpdate);
    return () => {
      window.removeEventListener("hostelos_automation_executed", handleEventUpdate);
    };
  }, []);

  // Compute stats
  const stats = useMemo(() => {
    const today = new Date().toISOString().split("T")[0];

    const activeRules = rules.filter(r => r.enabled).length;
    const disabledRules = rules.filter(r => !r.enabled).length;

    const executionsToday = logs
      .filter((l) => l.result === "Success" && l.timestamp.startsWith(today)).length;
    
    const failedExecutions = logs
      .filter((l) => l.result === "Failed" && l.timestamp.startsWith(today)).length;

    return {
      activeRules,
      disabledRules,
      executionsToday,
      failedExecutions,
    };
  }, [rules, logs]);

  // Toggle Rule Status
  const toggleRuleEnabled = (ruleId: string, current: boolean) => {
    const updated = rules.map((r) => (r.id === ruleId ? { ...r, enabled: !current } : r));
    setRules(updated);
    automationService.saveRules(updated);
    toast.success(`Rule ${current ? "disabled" : "enabled"} successfully.`);
  };

  // Delete Rule
  const handleDeleteRule = async (ruleId: string, name: string) => {
    const confirmed = await dialog.confirm({
      title: "Delete Automation Rule",
      message: `Confirm deletion of rule '${name}'?`,
      confirmLabel: "Delete Rule",
      variant: "destructive"
    });
    if (confirmed) {
      const updated = rules.filter(r => r.id !== ruleId);
      setRules(updated);
      automationService.saveRules(updated);
      toast.success("Rule cleared from system registry.");
    }
  };

  // Clone Rule
  const handleCloneRule = (rule: AutomationRule) => {
    const cloned: AutomationRule = {
      ...rule,
      id: `RUL-${Math.floor(Math.random() * 900) + 100}`,
      name: `${rule.name} (Cloned)`,
      executionCount: 0,
      lastRun: undefined
    };
    const updated = [...rules, cloned];
    setRules(updated);
    automationService.saveRules(updated);
    toast.success(`Rule cloned: '${cloned.name}'`);
  };

  // Manual Trigger Run
  const handleManualRun = async (rule: AutomationRule) => {
    toast.info(`Manual trigger: Simulating event for ${rule.trigger}`);
    try {
      await eventBus.publish({
        eventType: rule.trigger,
        user: "Manual Test Run",
        module: "system",
        entityId: "MAN-9301",
        payloadSummary: `Manual trigger execution of rule: ${rule.name}`,
        payload: {
          stockRemaining: 15,
          studentName: "Test Student",
          qty: 2,
          amount: 6000,
          itemName: "Sunflower Oil"
        }
      });
      toast.success("Manual simulation complete. Fired conditions evaluates.");
      loadData();
    } catch {
      toast.error("Execution failed.");
    }
  };

  // Submit Add Rule
  const handleAddRule = () => {
    if (!ruleName || !actionTitle) {
      toast.warning("Rule Name and Action Title are required.");
      return;
    }

    const conditions: RuleCondition[] = condValue ? [
      {
        field: condField,
        operator: condOperator,
        value: isNaN(Number(condValue)) ? condValue : Number(condValue),
      }
    ] : [];

    const actions: RuleAction[] = [
      {
        type: actionType,
        payload: {
          title: actionTitle,
          priority: actionPriority,
        }
      }
    ];

    const newRule: AutomationRule = {
      id: `RUL-${Math.floor(Math.random() * 900) + 100}`,
      name: ruleName,
      trigger: ruleTrigger,
      conditions,
      actions,
      enabled: true,
      executionCount: 0
    };

    const updated = [...rules, newRule];
    setRules(updated);
    automationService.saveRules(updated);
    setIsBuilderOpen(false);
    
    // reset form
    setRuleName("");
    setActionTitle("");
    setCondValue("");
    
    toast.success(`Rule '${newRule.name}' registered.`);
  };

  // Available triggers options
  const eventTypes: HostelEventType[] = [
    "StudentAdmitted", "StudentArchived", "StudentTransferred",
    "RoomCreated", "BedOccupied", "BedReleased",
    "RentGenerated", "RentCollected", "ExpenseRecorded",
    "InventoryPurchased", "InventoryLowStock", "ComplaintCreated",
    "ComplaintResolved", "MaintenanceRequested", "MaintenanceCompleted",
    "VisitorCheckedIn", "VisitorCheckedOut", "LowStockDetected", "WasteRecorded"
  ];

  return (
    <div className="space-y-8 select-none text-xs">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between space-y-4 md:space-y-0">
        <div>
          <h1 className="font-display font-bold text-3xl tracking-tight leading-none text-neutral-900 dark:text-white">
            Automation & Rules Engine
          </h1>
          <p className="text-sm text-muted-foreground mt-2">
            Configure trigger conditions and automatic operations without modifying codebase parameters.
          </p>
        </div>
        <div className="flex items-center space-x-2">
          <Button size="sm" className="space-x-1.5 shadow-sm font-semibold" onClick={() => setIsBuilderOpen(true)}>
            <Plus className="h-4 w-4" />
            <span>Create Rule</span>
          </Button>
        </div>
      </div>

      {/* KPI Stats widgets */}
      <div className="grid gap-4 grid-cols-1 md:grid-cols-4 select-none">
        <StatCardWidget title="Active Rules" value={stats.activeRules} description="Enabled automation check-points" icon={Cpu} />
        <StatCardWidget title="Disabled Rules" value={stats.disabledRules} description="Muted rules in active storage" icon={Settings} />
        <StatCardWidget title="Executions Today" value={stats.executionsToday} description="Successful rule runs today" icon={CheckCircle} />
        <StatCardWidget title="Failed Actions" value={stats.failedExecutions} description="Runs reporting action failures" icon={XCircle} />
      </div>

      {/* Rules Registry List Table */}
      <Card className="border-border/60">
        <CardHeader>
          <CardTitle className="text-sm">Automation Rules Registry</CardTitle>
          <CardDescription>Rules evaluated when matching events publish.</CardDescription>
        </CardHeader>
        <CardContent className="p-0 overflow-hidden">
          {rules.length === 0 ? (
            <div className="p-6"><EmptyState title="No Rules configured" description="Click Create Rule to build one." /></div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Rule Title</TableHead>
                  <TableHead>Trigger Event</TableHead>
                  <TableHead>Conditions Count</TableHead>
                  <TableHead>Actions Executed</TableHead>
                  <TableHead>Total Runs</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Operations Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rules.map((rule) => (
                  <TableRow key={rule.id} className="hover:bg-neutral-50/50">
                    <TableCell className="font-semibold">{rule.name}</TableCell>
                    
                    <TableCell>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold border border-border/80 bg-neutral-50/50 font-mono">
                        {rule.trigger}
                      </span>
                    </TableCell>

                    <TableCell className="font-mono text-muted-foreground">{rule.conditions.length} block(s)</TableCell>
                    
                    <TableCell className="text-muted-foreground font-semibold">
                      {rule.actions.map(a => `${a.type} (${a.payload.title || "Custom"})`).join(", ")}
                    </TableCell>

                    <TableCell className="font-mono">{rule.executionCount} run(s)</TableCell>

                    <TableCell>
                      <button onClick={() => toggleRuleEnabled(rule.id, rule.enabled)} className="cursor-pointer">
                        {rule.enabled ? (
                          <span className="flex items-center text-emerald-600 space-x-1">
                            <ToggleRight className="h-5.5 w-5.5" /> <span className="text-[10px]">Active</span>
                          </span>
                        ) : (
                          <span className="flex items-center text-muted-foreground space-x-1">
                            <ToggleLeft className="h-5.5 w-5.5" /> <span className="text-[10px]">Muted</span>
                          </span>
                        )}
                      </button>
                    </TableCell>

                    <TableCell className="text-right space-x-1.5" onClick={(e) => e.stopPropagation()}>
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-neutral-800" onClick={() => handleManualRun(rule)} title="Execute Manual Test Trigger">
                        <Play className="h-3.5 w-3.5 fill-current" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-neutral-800" onClick={() => handleCloneRule(rule)} title="Clone Rule">
                        <Copy className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-rose-600 hover:text-rose-700" onClick={() => handleDeleteRule(rule.id, rule.name)} title="Delete Rule">
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Rules Execution History Logger Table */}
      <Card className="border-border/60">
        <CardHeader>
          <CardTitle className="text-sm">Automation Executions History Logs</CardTitle>
          <CardDescription>Central rules engine audit logs stream.</CardDescription>
        </CardHeader>
        <CardContent className="p-0 overflow-hidden">
          {logs.length === 0 ? (
            <div className="p-6"><EmptyState title="No logs logged in database" description="Simulate triggers to run rules." /></div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Log ID</TableHead>
                  <TableHead>Rule Evaluated</TableHead>
                  <TableHead>Trigger Event</TableHead>
                  <TableHead>Conditions Evaluated</TableHead>
                  <TableHead>Actions Executed</TableHead>
                  <TableHead>Timestamp</TableHead>
                  <TableHead>Result</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {logs.map((log) => (
                  <TableRow key={log.id} className="hover:bg-neutral-50/50">
                    <TableCell className="font-mono text-muted-foreground">{log.id}</TableCell>
                    <TableCell className="font-semibold">{log.ruleName}</TableCell>
                    
                    <TableCell>
                      <span className="px-2 py-0.5 rounded text-[10px] font-bold border border-border/80 bg-neutral-50/50 font-mono">
                        {log.triggerEvent}
                      </span>
                    </TableCell>

                    <TableCell className="text-muted-foreground font-mono text-[10px]">{log.conditionsEvaluated}</TableCell>
                    <TableCell className="font-medium text-neutral-800">{log.actionsExecuted}</TableCell>
                    
                    <TableCell className="text-muted-foreground font-mono text-[10px]">
                      {new Date(log.timestamp).toLocaleString()}
                    </TableCell>

                    <TableCell>
                      <span className={`font-bold text-[10px] ${
                        log.result === "Success" ? "text-emerald-600" : "text-rose-600"
                      }`}>
                        {log.result}
                      </span>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* DIALOG: Automation Builder Modal */}
      <Dialog isOpen={isBuilderOpen} onClose={() => setIsBuilderOpen(false)}>
        <DialogHeader>
          <DialogTitle>Visual Automation Builder</DialogTitle>
          <DialogDescription>Setup trigger rules conditions and responsive tasks generation.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2 text-xs font-semibold">
          
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="bld-name">Rule Title / Name</Label>
              <Input id="bld-name" placeholder="Auto welcome kit task" value={ruleName} onChange={(e) => setRuleName(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bld-trg">Trigger Domain Event</Label>
              <select
                id="bld-trg"
                value={ruleTrigger}
                onChange={(e) => setRuleTrigger(e.target.value as HostelEventType)}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none"
              >
                {eventTypes.map(t => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>
          </div>

          {/* Conditions block */}
          <div className="border border-border/80 rounded-xl p-4 bg-neutral-50/15 space-y-3">
            <span className="block text-[10px] tracking-wider font-bold text-muted-foreground uppercase flex items-center space-x-1.5">
              <GitCommit className="h-4 w-4 text-primary" />
              <span>Define Condition block (Optional)</span>
            </span>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="cond-fld">Field Attribute</Label>
                <select
                  id="cond-fld"
                  value={condField}
                  onChange={(e) => setCondField(e.target.value)}
                  className="flex h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-[11px] focus-visible:outline-none"
                >
                  <option value="amount">amount (Inflow/Rent)</option>
                  <option value="stockRemaining">stockRemaining (Inventory)</option>
                  <option value="itemName">itemName (Name value)</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="cond-opr">Operator</Label>
                <select
                  id="cond-opr"
                  value={condOperator}
                  onChange={(e) => setCondOperator(e.target.value as ConditionOperator)}
                  className="flex h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-[11px]"
                >
                  <option value="equals">Equals</option>
                  <option value="contains">Contains</option>
                  <option value="greater_than">&gt; Greater Than</option>
                  <option value="less_than">&lt; Less Than</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="cond-val">Target Value</Label>
                <Input id="cond-val" placeholder="e.g. 5000 / Milk" value={condValue} onChange={(e) => setCondValue(e.target.value)} className="h-8 text-[11px]" />
              </div>
            </div>
          </div>

          {/* Action block */}
          <div className="border border-border/80 rounded-xl p-4 bg-neutral-50/15 space-y-3">
            <span className="block text-[10px] tracking-wider font-bold text-muted-foreground uppercase flex items-center space-x-1.5">
              <CheckCircle className="h-4 w-4 text-primary" />
              <span>Define Action Triggered</span>
            </span>
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label htmlFor="act-type">Action Type</Label>
                <select
                  id="act-type"
                  value={actionType}
                  onChange={(e) => setActionType(e.target.value as ActionType)}
                  className="flex h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-[11px]"
                >
                  <option value="Create Task">Create Shift Task checklist</option>
                  <option value="Create Timeline Entry">Create Timeline Entry audit</option>
                  <option value="Create Internal Note">Create Internal Note</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="act-pri">Task Priority</Label>
                <select
                  id="act-pri"
                  value={actionPriority}
                  onChange={(e) => setActionPriority(e.target.value)}
                  className="flex h-8 w-full rounded-md border border-input bg-transparent px-2.5 text-[11px]"
                >
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="act-title">Action Title / Alert message</Label>
              <Input id="act-title" placeholder="Urgent: prepare check-in documents" value={actionTitle} onChange={(e) => setActionTitle(e.target.value)} />
            </div>
          </div>

        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setIsBuilderOpen(false)}>Cancel</Button>
          <Button size="sm" onClick={handleAddRule}>Save Rule</Button>
        </DialogFooter>
      </Dialog>

    </div>
  );
};
