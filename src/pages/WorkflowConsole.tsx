import React, { useState } from "react";
import { workflowService, WORKFLOW_TEMPLATES } from "../services/workflowService";
import { propertyService } from "../services/propertyService";
import { configService } from "../services/configService";
import { eventBus } from "../services/eventBus";
import { useWorkflow } from "../hooks/useWorkflow";
import { useToast } from "../hooks/useToast";
import { WorkflowInstance, TimelineEvent } from "../types/workflow";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { 
  Stepper, 
  ProgressTracker, 
  ValidationSummary, 
  ReviewScreen, 
  ConfirmationScreen
} from "../components/workflow/WorkflowUI";
import { 
  Play, 
  History, 
  FileText, 
  Pause, 
  ArrowRight, 
  ArrowLeft, 
  UserPlus, 
  IndianRupee, 
  LogOut, 
  ShoppingCart
} from "lucide-react";

export const WorkflowConsole: React.FC = () => {
  const toast = useToast();
  
  const [instances, setInstances] = useState<WorkflowInstance[]>(() => workflowService.getInstances());
  const [timeline, setTimeline] = useState<TimelineEvent[]>(() => workflowService.getTimeline());
  
  // Execution State
  const [activeInstance, setActiveInstance] = useState<WorkflowInstance | null>(null);

  const reloadConsole = () => {
    setInstances(workflowService.getInstances());
    setTimeline(workflowService.getTimeline());
  };

  const handleStartWorkflow = (tplId: string) => {
    try {
      const inst = workflowService.createInstanceFromTemplate(tplId, "Warden Operator");
      setActiveInstance(inst);
      toast.success(`Workflow instance started: ${inst.name}`);
    } catch {
      toast.error("Failed to boot workflow template.");
    }
  };

  const handleResumeWorkflow = (inst: WorkflowInstance) => {
    setActiveInstance(inst);
    toast.info(`Resuming workflow progress for instance: ${inst.id}`);
  };

  const handleDeletePaused = (id: string) => {
    workflowService.deleteInstance(id);
    toast.success("Instance memory deleted.");
    reloadConsole();
  };

  return (
    <div className="space-y-8">
      {/* Title */}
      <div>
        <h1 className="font-display font-bold text-3xl tracking-tight leading-none text-neutral-900 dark:text-white">
          Business Workflow Engine
        </h1>
        <p className="text-sm text-muted-foreground mt-2">
          Orchestrate multi-step operational tasks, resume paused workflows, and track the Universal Timeline.
        </p>
      </div>

      {/* Conditional: Either show Console lists or show active Workflow executor */}
      {!activeInstance ? (
        <div className="grid gap-8 grid-cols-1 lg:grid-cols-3 items-start select-none">
          
          {/* Col 1 & 2: Templates and Paused list */}
          <div className="lg:col-span-2 space-y-6">
            
            {/* Active Workflow Templates Initiation Panel */}
            <Card className="border-border/60">
              <CardHeader>
                <CardTitle>Initiation Blueprints</CardTitle>
                <CardDescription>Select a workflow template to spin up a sequential process.</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-4 grid-cols-1 sm:grid-cols-2">
                {WORKFLOW_TEMPLATES.map((tpl) => {
                  const Icon = {
                    "TPL-ADMISSION": UserPlus,
                    "TPL-RENT-COLLECT": IndianRupee,
                    "TPL-CHECKOUT": LogOut,
                    "TPL-PURCHASE": ShoppingCart,
                  }[tpl.id] || FileText;

                  return (
                    <div 
                      key={tpl.id} 
                      className="border border-border/60 hover:border-neutral-300 dark:hover:border-neutral-700 rounded-xl p-4 space-y-3 bg-neutral-50/10 hover:shadow-sm transition-all flex flex-col justify-between"
                    >
                      <div className="space-y-1.5">
                        <div className="h-8 w-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                          <Icon className="h-4.5 w-4.5" />
                        </div>
                        <span className="font-display font-semibold text-xs text-foreground block">{tpl.name}</span>
                        <p className="text-[10px] text-muted-foreground leading-normal">{tpl.description}</p>
                      </div>
                      <Button size="sm" className="w-full text-[10px] h-8 space-x-1.5" onClick={() => handleStartWorkflow(tpl.id)}>
                        <Play className="h-3 w-3 fill-current" />
                        <span>Launch Flow</span>
                      </Button>
                    </div>
                  );
                })}
              </CardContent>
            </Card>

            {/* Paused/Interrupted instances shelf */}
            <Card className="border-border/60">
              <CardHeader>
                <CardTitle>Resumption Shelf</CardTitle>
                <CardDescription>Resume paused workflows exactly where operators paused them.</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                {instances.length === 0 ? (
                  <div className="p-8 text-center text-xs text-muted-foreground">No paused workflows currently waiting.</div>
                ) : (
                  <div className="divide-y divide-border/60">
                    {instances.map((inst) => {
                      const template = WORKFLOW_TEMPLATES.find((t) => t.id === inst.templateId);
                      const totalSteps = template?.steps.length || 0;
                      const percentage = totalSteps > 0 ? Math.round((inst.currentStepIndex / totalSteps) * 100) : 0;

                      return (
                        <div key={inst.id} className="p-4 flex items-center justify-between gap-4 text-xs font-semibold">
                          <div className="space-y-1">
                            <span className="text-foreground block">{inst.name}</span>
                            <div className="flex items-center space-x-2 text-[10px] text-muted-foreground font-medium">
                              <span className="font-mono">{inst.id}</span>
                              <span>•</span>
                              <span>Step {inst.currentStepIndex + 1} of {totalSteps} ({percentage}%)</span>
                            </div>
                          </div>
                          
                          <div className="flex items-center space-x-2">
                            <Button size="sm" variant="outline" className="h-8 text-[11px]" onClick={() => handleResumeWorkflow(inst)}>
                              Resume
                            </Button>
                            <Button size="sm" variant="ghost" className="h-8 text-destructive text-[11px]" onClick={() => handleDeletePaused(inst.id)}>
                              Discard
                            </Button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

          </div>

          {/* Col 3: Universal timeline */}
          <div className="space-y-6">
            <Card className="border-border/60">
              <CardHeader className="flex flex-row items-center justify-between pb-3">
                <div>
                  <CardTitle>Universal Timeline</CardTitle>
                  <CardDescription>Live operations audit feed.</CardDescription>
                </div>
                <History className="h-4.5 w-4.5 text-muted-foreground/60" />
              </CardHeader>
              <CardContent className="p-0">
                <div className="md:max-h-[500px] md:overflow-y-auto divide-y divide-border/40">
                  {timeline.map((evt) => (
                    <div key={evt.id} className="p-3 text-xs space-y-1 hover:bg-neutral-50/30 dark:hover:bg-neutral-900/5 transition-colors">
                      <div className="flex items-center justify-between text-[9px] text-muted-foreground">
                        <span>{new Date(evt.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                        <span className="font-mono">{evt.referenceId}</span>
                      </div>
                      <span className="font-semibold block text-neutral-800 dark:text-neutral-200">{evt.action}</span>
                      <div className="flex justify-between items-center text-[10px] text-muted-foreground font-medium pt-0.5">
                        <span>{evt.workflowName}</span>
                        <span>{evt.user}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </CardContent>
            </Card>
          </div>

        </div>
      ) : (
        /* Active Workflow Execution Frame */
        <ActiveWorkflowFrame 
          instance={activeInstance} 
          onExit={() => {
            setActiveInstance(null);
            reloadConsole();
          }} 
        />
      )}

    </div>
  );
};

// --- SUB COMPONENT: THE ACTIVE WORKFLOW EXECUTOR SCREEN ---
interface ActiveWorkflowFrameProps {
  instance: WorkflowInstance;
  onExit: () => void;
}

const ActiveWorkflowFrame: React.FC<ActiveWorkflowFrameProps> = ({ instance, onExit }) => {
  const toast = useToast();
  
  const {
    steps,
    currentStep,
    updateData,
    goToNextStep,
    goToPrevStep,
    pauseWorkflow,
    completeWorkflow,
    progressPercentage,
    instance: liveInstance,
  } = useWorkflow(instance, onExit);

  const [validationErrors, setValidationErrors] = useState<string[]>([]);

  // Form Fields shortcut
  const fd = liveInstance.data;
  const fdStr = (key: string, fallback = ""): string => {
    const val = fd[key];
    return val === undefined || val === null ? fallback : String(val);
  };
  const fdBool = (key: string): boolean => Boolean(fd[key]);

  // Render form screens based on template + step ID
  const renderStepForm = () => {
    if (!currentStep) return null;

    // 1. ADMISSION WORKFLOW FORMS
    if (liveInstance.templateId === "TPL-ADMISSION") {
      switch (currentStep.id) {
        case "adm-info":
          return (
            <div className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="adm-stdName">Student Name</Label>
                <Input id="adm-stdName" placeholder="Ramesh Kumar" value={fdStr("studentName")} onChange={(e) => updateData("studentName", e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="adm-stdPhone">Contact Phone</Label>
                  <Input id="adm-stdPhone" placeholder="+91 99999 88888" value={fdStr("studentPhone")} onChange={(e) => updateData("studentPhone", e.target.value)} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="adm-stdEmail">Email Address</Label>
                  <Input id="adm-stdEmail" placeholder="ramesh@gmail.com" value={fdStr("studentEmail")} onChange={(e) => updateData("studentEmail", e.target.value)} />
                </div>
              </div>
            </div>
          );
        case "adm-docs":
          return (
            <div className="space-y-3 pt-2">
              <Label>Identity Documents Checklist</Label>
              <div className="space-y-2 border border-border/60 rounded-xl p-4 bg-neutral-50/20 dark:bg-neutral-900/10">
                <label className="flex items-center space-x-2.5 cursor-pointer text-xs font-semibold">
                  <input type="checkbox" checked={fdBool("aadhaarChecked")} onChange={(e) => updateData("aadhaarChecked", e.target.checked)} className="rounded border-border text-primary focus:ring-primary h-4 w-4" />
                  <span>Aadhaar Card copy uploaded and audited</span>
                </label>
                <label className="flex items-center space-x-2.5 cursor-pointer text-xs font-semibold">
                  <input type="checkbox" checked={fdBool("panChecked")} onChange={(e) => updateData("panChecked", e.target.checked)} className="rounded border-border text-primary focus:ring-primary h-4 w-4" />
                  <span>PAN Card verification status logged</span>
                </label>
                <label className="flex items-center space-x-2.5 cursor-pointer text-xs font-semibold">
                  <input type="checkbox" checked={fdBool("collegeIdChecked")} onChange={(e) => updateData("collegeIdChecked", e.target.checked)} className="rounded border-border text-primary focus:ring-primary h-4 w-4" />
                  <span>College Admission Letter / Student ID saved</span>
                </label>
              </div>
            </div>
          );
        case "adm-property": {
          const buildings = propertyService.getBuildings();
          return (
            <div className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="adm-bld">Select Building Block</Label>
                <select id="adm-bld" value={String(fd.buildingId || "")} onChange={(e) => updateData("buildingId", e.target.value)} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
                  <option value="">Choose block...</option>
                  {buildings.map((b) => (
                    <option key={b.id} value={b.id}>{b.name} ({b.code})</option>
                  ))}
                </select>
              </div>
            </div>
          );
        }
        case "adm-bed": {
          const rooms = propertyService.getRooms();
          const beds = propertyService.getBeds().filter(b => b.status === "Available");
          return (
            <div className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="adm-bed">Select Vacant Bed Assignment</Label>
                <select id="adm-bed" value={String(fd.bedId || "")} onChange={(e) => updateData("bedId", e.target.value)} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
                  <option value="">Choose bed position...</option>
                  {beds.map((b) => {
                    const room = rooms.find(r => r.id === b.roomId);
                    return (
                      <option key={b.id} value={b.id}>
                        {room ? `Room ${room.roomNumber}` : "Room Detail"} - {b.bedNumber}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>
          );
        }
        case "adm-plan": {
          const plans = configService.getRentPlans();
          return (
            <div className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="adm-plan">Select Billing Plan</Label>
                <select id="adm-plan" value={String(fd.rentPlanId || "")} onChange={(e) => {
                  const selectedPlan = plans.find(p => p.id === e.target.value);
                  updateData("rentPlanId", e.target.value);
                  if (selectedPlan) {
                    updateData("depositPaid", selectedPlan.deposit);
                  }
                }} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
                  <option value="">Choose billing structure...</option>
                  {plans.map((p) => (
                    <option key={p.id} value={p.id}>{p.name} (Deposit: ₹{p.deposit})</option>
                  ))}
                </select>
              </div>
            </div>
          );
        }
        case "adm-payment":
          return (
            <div className="space-y-4 pt-2">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="adm-dep">Security Deposit Amount (₹)</Label>
                  <Input id="adm-dep" type="number" value={fdStr("depositPaid")} onChange={(e) => updateData("depositPaid", Number(e.target.value))} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="adm-payMode">Payment Mode</Label>
                  <select id="adm-payMode" value={fdStr("paymentMode", "Cash")} onChange={(e) => updateData("paymentMode", e.target.value)} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
                    <option value="Cash">Cash Ledger</option>
                    <option value="UPI">UPI Digital Payment</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                  </select>
                </div>
              </div>
            </div>
          );
        case "adm-receipt":
          return (
            <div className="space-y-4 pt-2">
              <Label>Generated Cash Receipt Preview</Label>
              <div className="border border-border/70 rounded-xl p-4 bg-white dark:bg-neutral-900 font-mono text-[11px] leading-relaxed shadow-sm">
                <div className="text-center border-b pb-2 mb-2">
                  <h5 className="font-bold text-xs uppercase">HostelOS Elite Residency</h5>
                  <span>Onboarding Receipt</span>
                </div>
                <div className="space-y-1">
                  <div><strong>Student Name:</strong> {fdStr("studentName")}</div>
                  <div><strong>Phone No:</strong> {fdStr("studentPhone")}</div>
                  <div><strong>Deposit Amount:</strong> ₹{fdStr("depositPaid", "0")}</div>
                  <div><strong>Mode:</strong> {fdStr("paymentMode", "Cash")}</div>
                  <div><strong>Date Generated:</strong> {new Date().toLocaleDateString()}</div>
                </div>
                <div className="text-center border-t pt-2 mt-4 text-[10px] text-muted-foreground">
                  System Generated Cash Invoice.
                </div>
              </div>
            </div>
          );
        case "adm-review":
          return (
            <ReviewScreen
              title="Verify Student Bio-Data & Allocations"
              data={fd}
              labelsMap={{
                studentName: "Student Full Name",
                studentPhone: "Contact Phone",
                buildingId: "Selected Building ID",
                bedId: "Assigned Bed ID",
                rentPlanId: "Selected Rent Plan ID",
                depositPaid: "Security Deposit Collected (₹)",
                paymentMode: "Deposit Method",
              }}
            />
          );
        case "adm-complete":
          return (
            <ConfirmationScreen
              message="Approve and submit this onboarding admission form? This will allocate the bed space and record transaction."
              confirmLabel="Authorize Admission"
              onConfirm={() => {
                const referenceId = `TEN-${Math.floor(Math.random() * 9000) + 1000}`;
                eventBus.publish({
                  eventType: "StudentAdmitted",
                  user: "Warden Operator",
                  module: "student",
                  entityId: referenceId,
                  payloadSummary: `New Onboarding: ${fd.studentName} admitted.`,
                  payload: { ...fd }
                });
                toast.success(`Event 'StudentAdmitted' published onto system bus.`);
                completeWorkflow(`Student Admitted: ${fd.studentName}`, referenceId);
              }}
              onBack={goToPrevStep}
            />
          );
        default:
          return null;
      }
    }

    // 2. MONTHLY RENT COLLECTION WORKFLOW FORMS
    if (liveInstance.templateId === "TPL-RENT-COLLECT") {
      switch (currentStep.id) {
        case "rc-select":
          return (
            <div className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="rc-std">Search Resident Student</Label>
                <Input id="rc-std" placeholder="Search ramesh, geetha..." value={fdStr("studentId")} onChange={(e) => updateData("studentId", e.target.value)} />
              </div>
            </div>
          );
        case "rc-ledger":
          return (
            <div className="space-y-3 pt-2">
              <Label>Active Outstanding Balances</Label>
              <div className="border border-border/60 rounded-xl p-4 bg-neutral-50/20 dark:bg-neutral-900/10 space-y-2 text-xs">
                <div className="flex justify-between"><span>Default Rent:</span> <span className="font-semibold">₹9,500</span></div>
                <div className="flex justify-between"><span>Penalties Dues:</span> <span className="font-semibold text-amber-600">₹0</span></div>
                <div className="flex justify-between pt-2 border-t font-bold text-sm"><span>Total Due Balance:</span> <span>₹9,500</span></div>
              </div>
            </div>
          );
        case "rc-bill":
          return (
            <div className="space-y-4 pt-2">
              <Label>Freeze Monthly Invoice Specifications</Label>
              <div className="border border-border/60 rounded-xl p-4 space-y-3 bg-neutral-50/10">
                <div className="flex justify-between items-center text-xs">
                  <span>Cycle Date: July 2026</span>
                  <span className="font-bold text-primary">Invoiced</span>
                </div>
              </div>
            </div>
          );
        case "rc-payment":
          return (
            <div className="space-y-4 pt-2">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="rc-amt">Amount Paid (₹)</Label>
                  <Input id="rc-amt" type="number" placeholder="9500" value={fdStr("amountPaid")} onChange={(e) => updateData("amountPaid", Number(e.target.value))} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="rc-mode">Payment Method</Label>
                  <select id="rc-mode" value={fdStr("paymentMode", "UPI")} onChange={(e) => updateData("paymentMode", e.target.value)} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
                    <option value="UPI">UPI Payment</option>
                    <option value="Cash">Cash Ledger</option>
                    <option value="Net Banking">Net Banking</option>
                  </select>
                </div>
              </div>
            </div>
          );
        case "rc-receipt":
          return (
            <div className="space-y-4 pt-2">
              <div className="border border-border/70 rounded-xl p-4 bg-white dark:bg-neutral-900 font-mono text-[11px] leading-relaxed shadow-sm">
                <div className="text-center border-b pb-2 mb-2">
                  <h5 className="font-bold uppercase">HostelOS Receipt</h5>
                </div>
                <div>Amount Paid: ₹{fdStr("amountPaid", "0")} via {fdStr("paymentMode", "UPI")}</div>
              </div>
            </div>
          );
        case "rc-update":
          return (
            <ReviewScreen
              title="Verify Rent Credit Details"
              data={fd}
              labelsMap={{
                studentId: "Student Identifier",
                amountPaid: "Amount Paid (₹)",
                paymentMode: "Payment Method",
              }}
            />
          );
        case "rc-complete":
          return (
            <ConfirmationScreen
              message="Approve payment log and credit balance in tenant ledger?"
              confirmLabel="Post Payment"
              onConfirm={() => completeWorkflow(`Rent Collected: ₹${fd.amountPaid}`, `TXN-${Math.floor(Math.random()*90000)+10000}`)}
              onBack={goToPrevStep}
            />
          );
        default:
          return null;
      }
    }

    // 3. CHECKOUT WORKFLOW FORMS
    if (liveInstance.templateId === "TPL-CHECKOUT") {
      switch (currentStep.id) {
        case "co-req":
          return (
            <div className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="co-std">Select Student Vacating</Label>
                <Input id="co-std" placeholder="Enter student name..." value={fdStr("studentName")} onChange={(e) => updateData("studentName", e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="co-date">Vacating Date</Label>
                <Input id="co-date" type="date" value={fdStr("checkoutDate")} onChange={(e) => updateData("checkoutDate", e.target.value)} />
              </div>
            </div>
          );
        case "co-inspect":
          return (
            <div className="space-y-3 pt-2">
              <Label>Room Damage Checklist</Label>
              <div className="space-y-3 border border-border/60 rounded-xl p-4 bg-neutral-50/20 dark:bg-neutral-900/10 text-xs">
                <label className="flex items-center space-x-2.5 cursor-pointer font-semibold">
                  <input type="checkbox" checked={fdBool("wallsOk")} onChange={(e) => updateData("wallsOk", e.target.checked)} className="rounded border-border text-primary focus:ring-primary h-4 w-4" />
                  <span>Walls paint clean status passed</span>
                </label>
                <label className="flex items-center space-x-2.5 cursor-pointer font-semibold">
                  <input type="checkbox" checked={fdBool("keysReturned")} onChange={(e) => updateData("keysReturned", e.target.checked)} className="rounded border-border text-primary focus:ring-primary h-4 w-4" />
                  <span>Room keys returned</span>
                </label>
                <div className="pt-2 border-t flex items-center justify-between">
                  <span>Audit Pass status:</span>
                  <select value={fd.inspectPassed !== undefined ? String(fd.inspectPassed) : ""} onChange={(e) => updateData("inspectPassed", e.target.value === "true")} className="rounded border bg-background px-2 py-1">
                    <option value="">Select status...</option>
                    <option value="true">Audit Passed</option>
                    <option value="false">Audit Failed</option>
                  </select>
                </div>
              </div>
            </div>
          );
        case "co-damage":
          return (
            <div className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="co-dmgAmt">Adjusted Damage Penalty (₹)</Label>
                <Input id="co-dmgAmt" type="number" placeholder="0" value={fdStr("damageAmt")} onChange={(e) => updateData("damageAmt", Number(e.target.value))} />
              </div>
            </div>
          );
        case "co-refund":
          return (
            <div className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="co-refAmt">Refund security deposit amount (₹)</Label>
                <Input id="co-refAmt" type="number" placeholder="10000" value={fdStr("refundAmt")} onChange={(e) => updateData("refundAmt", Number(e.target.value))} />
              </div>
            </div>
          );
        case "co-release":
          return (
            <div className="space-y-3 pt-2">
              <Label>Bed Release Confirmation</Label>
              <div className="border border-border/60 rounded-xl p-4 bg-neutral-50/20 text-xs">
                <span>The assigned bed will immediately be marked as <strong>Available</strong> for future bookings upon completion.</span>
              </div>
            </div>
          );
        case "co-archive":
          return (
            <ReviewScreen
              title="Verify Tenant Vacation Ledger"
              data={fd}
              labelsMap={{
                studentName: "Student Name",
                checkoutDate: "Vacation Date",
                damageAmt: "Damage Charges Collected (₹)",
                refundAmt: "Refund Sent (₹)",
              }}
            />
          );
        case "co-complete":
          return (
            <ConfirmationScreen
              message="Archive resident and vacancy bed allocations?"
              confirmLabel="De-register Student"
              onConfirm={() => {
                const referenceId = `TEN-${Math.floor(Math.random() * 9000) + 1000}`;
                eventBus.publish({
                  eventType: "StudentArchived",
                  user: "Warden Operator",
                  module: "student",
                  entityId: referenceId,
                  payloadSummary: `Checkout processed: ${fd.studentName} vacated.`,
                  payload: { ...fd }
                });
                toast.success(`Event 'StudentArchived' published onto system bus.`);
                completeWorkflow(`Student Checked Out: ${fd.studentName}`, referenceId);
              }}
              onBack={goToPrevStep}
            />
          );
        default:
          return null;
      }
    }

    // 4. INVENTORY PURCHASE WORKFLOW FORMS
    if (liveInstance.templateId === "TPL-PURCHASE") {
      switch (currentStep.id) {
        case "ip-supplier":
          return (
            <div className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="ip-sup">Select Supplier Vendor</Label>
                <Input id="ip-sup" placeholder="Bangalore Groceries Ltd." value={fdStr("supplierName")} onChange={(e) => updateData("supplierName", e.target.value)} />
              </div>
            </div>
          );
        case "ip-items":
          return (
            <div className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="ip-item">Item Name / Code</Label>
                <Input id="ip-item" placeholder="White LED Bulbs 15W" value={fdStr("itemName")} onChange={(e) => updateData("itemName", e.target.value)} />
              </div>
            </div>
          );
        case "ip-qty":
          return (
            <div className="space-y-4 pt-2">
              <div className="space-y-1.5">
                <Label htmlFor="ip-qty">Quantity</Label>
                <Input id="ip-qty" type="number" placeholder="10" value={fdStr("qty")} onChange={(e) => updateData("qty", Number(e.target.value))} />
              </div>
            </div>
          );
        case "ip-cost":
          return (
            <div className="space-y-4 pt-2">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="ip-cost">Unit Cost (₹)</Label>
                  <Input id="ip-cost" type="number" placeholder="180" value={fdStr("unitCost")} onChange={(e) => updateData("unitCost", Number(e.target.value))} />
                </div>
                <div className="space-y-1.5">
                  <Label>Total Expense</Label>
                  <div className="h-9 border bg-neutral-100 rounded px-3 py-2 text-xs font-mono font-bold leading-none flex items-center">
                    ₹{(Number(fd.qty || 0) * Number(fd.unitCost || 0))}
                  </div>
                </div>
              </div>
            </div>
          );
        case "ip-stock":
          return (
            <div className="space-y-3 pt-2">
              <Label>Stock Category Directory Selection</Label>
              <div className="space-y-2">
                <select value={fdStr("invCategory", "Electrical")} onChange={(e) => updateData("invCategory", e.target.value)} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
                  <option value="Electrical">Electrical Fittings</option>
                  <option value="Kitchen">Kitchen Utensils</option>
                  <option value="Cleaning">Cleaning Liquids</option>
                </select>
              </div>
            </div>
          );
        case "ip-expense":
          return (
            <ReviewScreen
              title="Review Purchase & Outflow ledger details"
              data={{
                ...fd,
                totalCost: (Number(fd.qty || 0) * Number(fd.unitCost || 0)),
              }}
              labelsMap={{
                supplierName: "Vendor Supplier",
                itemName: "Asset Item",
                qty: "Stock Quantity",
                unitCost: "Unit Cost (₹)",
                totalCost: "Total Outflow Amount (₹)",
                invCategory: "Inventory Directory",
              }}
            />
          );
        case "ip-complete": {
          const tot = (Number(fd.qty || 0) * Number(fd.unitCost || 0));
          return (
            <ConfirmationScreen
              message={`Authorizing this purchase will log ₹${tot} in expenses and add quantity to Stock.`}
              confirmLabel="Post Purchase Log"
              onConfirm={() => {
                const referenceId = `EXP-${Math.floor(Math.random() * 9000) + 1000}`;
                eventBus.publish({
                  eventType: "PurchaseCompleted",
                  user: "Warden Operator",
                  module: "inventory",
                  entityId: referenceId,
                  payloadSummary: `Purchased item: ${fd.itemName} (Qty ${fd.qty}) from ${fd.supplierName}.`,
                  payload: { ...fd }
                });
                toast.success(`Event 'PurchaseCompleted' published onto system bus.`);
                completeWorkflow(`Inventory Purchased: ${fd.itemName} (Qty ${fd.qty})`, referenceId);
              }}
              onBack={goToPrevStep}
            />
          );
        }
        default:
          return null;
      }
    }

    return null;
  };

  const handleNextClick = () => {
    const res = goToNextStep();
    if (!res.isValid) {
      setValidationErrors(res.errors);
      toast.warning("Verification criteria failed. Fix checklist errors.");
    } else {
      setValidationErrors([]);
    }
  };

  const isFinalStep = liveInstance.currentStepIndex === steps.length - 1;

  return (
    <Card className="border-border/60 max-w-4xl mx-auto shadow-md overflow-hidden select-none">
      
      {/* Frame Header */}
      <div className="bg-neutral-50 dark:bg-neutral-900 border-b p-5 flex items-center justify-between gap-4 select-none">
        <div className="space-y-1">
          <span className="text-[10px] text-muted-foreground font-bold uppercase tracking-wider">Active execution console</span>
          <h2 className="font-display font-semibold text-lg text-foreground leading-none">{liveInstance.name}</h2>
        </div>
        <div className="flex items-center space-x-2">
          <Button variant="outline" size="sm" className="h-8 space-x-1.5 text-muted-foreground" onClick={pauseWorkflow}>
            <Pause className="h-3.5 w-3.5" />
            <span>Pause & Exit</span>
          </Button>
        </div>
      </div>

      {/* Frame Layout splits: timeline steps list + Form details */}
      <div className="flex flex-col md:flex-row min-h-[420px] select-none">
        {/* Left pane stepper */}
        <aside className="w-full md:w-64 border-r border-border/40 p-5 bg-neutral-50/15 shrink-0">
          <Stepper steps={steps} currentStepIndex={liveInstance.currentStepIndex} />
        </aside>

        {/* Right pane active form screen */}
        <main className="flex-1 p-6 flex flex-col justify-between">
          <div className="space-y-6">
            <ProgressTracker percentage={progressPercentage} />
            <ValidationSummary errors={validationErrors} />
            
            {/* Form details scroll block */}
            <div className="py-2">
              {renderStepForm()}
            </div>
          </div>

          {/* Action bottom rows */}
          <div className="pt-6 border-t border-border/40 flex justify-between items-center select-none">
            <Button
              variant="ghost"
              size="sm"
              onClick={goToPrevStep}
              disabled={liveInstance.currentStepIndex === 0 || isFinalStep}
              className="space-x-1.5 hover:bg-neutral-100"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>Back Step</span>
            </Button>

            {!isFinalStep && (
              <Button
                size="sm"
                onClick={handleNextClick}
                className="space-x-1.5 shadow-sm"
              >
                <span>Continue Step</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            )}
          </div>
        </main>
      </div>

    </Card>
  );
};
