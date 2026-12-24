import React, { useState, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { studentService } from "../services/studentService";
import { financeService } from "../services/financeService";
import { inventoryService } from "../services/inventoryService";
import { eventBus } from "../services/eventBus";
import { opsTaskService, OpsTaskItem } from "../services/opsTaskService";
import { useToast } from "../hooks/useToast";
import { usePaymentSubmissionKey } from "../utils/paymentRequestKey";
import { HasPermission } from "../components/HasPermission";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "../components/ui/Dialog";
import { EmptyState } from "../components/ui/EmptyState";
import { StatCardWidget } from "../components/dashboard/widgets/StatCardWidget";
import { 
  ClipboardList, 
  Plus, 
  Calendar, 
  Play, 
  ArrowRightLeft, 
  ShoppingCart, 
  CheckCircle, 
  Trash2, 
  UserPlus, 
  ArrowUpRight,
  IndianRupee
} from "lucide-react";
import { Student } from "../types/student";
import { InventoryItem } from "../types/inventory";

export const OperationsDashboard: React.FC = () => {
  const toast = useToast();

  const [students, setStudents] = useState<Student[]>(() => studentService.getStudents());
  const [inventoryItems, setInventoryItems] = useState<InventoryItem[]>(() => inventoryService.getItems());
  const [tasks, setTasks] = useState<OpsTaskItem[]>(() => opsTaskService.getTasks());
  
  // Work queue selector state
  const [activeQueueTab, setActiveQueueTab] = useState<"admissions" | "docs" | "dues" | "stocks">("admissions");
  
  // Tasks Form Modal
  const [isTaskModalOpen, setIsTaskModalOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDueDate, setTaskDueDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [taskPriority, setTaskPriority] = useState<"High" | "Medium" | "Low">("Medium");

  // Collect Payment Form Modal
  const [isPayModalOpen, setIsPayModalOpen] = useState(false);
  const [payStudentId, setPayStudentId] = useState("");
  const [payAmount, setPayAmount] = useState<number>(0);
  const [payMode, setPayMode] = useState("UPI");
  const paySubmit = usePaymentSubmissionKey(isPayModalOpen, payStudentId, "PAY");

  const loadData = () => {
    setStudents(studentService.getStudents());
    setInventoryItems(inventoryService.getItems());
    setTasks(opsTaskService.getTasks());
  };

  useEffect(() => {
    const handleEventUpdate = () => {
      loadData();
    };
    window.addEventListener("hostelos_event_published", handleEventUpdate);
    return () => {
      window.removeEventListener("hostelos_event_published", handleEventUpdate);
    };
  }, []);

  // Compute stats
  const stats = useMemo(() => {
    const today = new Date().toISOString().split("T")[0];
    const transactions = financeService.getTransactions();

    const admissionsToday = students.filter(s => s.joinedAt && s.joinedAt.startsWith(today)).length;
    const checkoutsToday = students.filter(s => s.stage === "Archived" && s.activities.some(a => a.timestamp.startsWith(today) && a.action === "Checkout Workflow Finalized")).length;
    
    const collectionsToday = transactions
      .filter(t => t.type === "Credit" && t.status === "Cleared" && t.timestamp.startsWith(today))
      .reduce((acc, t) => acc + t.amount, 0);

    const pendingTasksCount = tasks.filter(t => !t.completed).length;

    return {
      admissionsToday,
      checkoutsToday,
      collectionsToday,
      pendingTasksCount,
    };
  }, [students, tasks]);

  // Compute work queues lists
  const queues = useMemo(() => {
    const admissionsQueue = students.filter(s => s.stage === "Admission In Progress");
    const docsQueue = students.filter(s => s.status === "Active" && (!s.aadhaarUploaded || !s.agreementUploaded));
    const duesQueue = students.filter(s => s.outstandingBalance > 0 && s.status === "Active");
    const stocksQueue = inventoryItems.filter(i => i.currentStock <= i.reorderLevel);

    return {
      admissions: admissionsQueue,
      docs: docsQueue,
      dues: duesQueue,
      stocks: stocksQueue,
    };
  }, [students, inventoryItems]);

  // Handle task complete checkoff
  const toggleTask = (taskId: string) => {
    setTasks(opsTaskService.toggleTask(taskId));
    toast.success("Task status updated.");
  };

  const handleDeleteTask = (taskId: string) => {
    setTasks(opsTaskService.deleteTask(taskId));
    toast.success("Task deleted.");
  };

  const handleAddTask = () => {
    if (!taskTitle) return;
    opsTaskService.addTask({
      title: taskTitle,
      dueDate: taskDueDate,
      priority: taskPriority,
      completed: false,
    });
    setTasks(opsTaskService.getTasks());
    setIsTaskModalOpen(false);
    setTaskTitle("");
    toast.success("Operational task created.");
  };

  // Submit Collect Payment Dues
  const handleCollectPayment = async () => {
    if (!payStudentId || payAmount <= 0) return;

    const clientRequestId = paySubmit.tryBeginSubmit();
    if (!clientRequestId) return;

    try {
      await financeService.recordPayment({
        studentId: payStudentId,
        amount: payAmount,
        mode: payMode,
        category: "Monthly Rent",
        createdBy: "Warden Operator",
        notes: `Quick Payment Collection (${payMode})`,
        clientRequestId,
      });
      paySubmit.markSucceeded();
      toast.success("Dues payment collected.");
      setIsPayModalOpen(false);
      loadData();
    } catch (err: unknown) {
      paySubmit.markFailed();
      toast.error(err instanceof Error ? err.message : "Payment posting failed.");
    }
  };

  const triggerQuickCollect = (studentId: string, balance: number) => {
    setPayStudentId(studentId);
    setPayAmount(balance);
    setIsPayModalOpen(true);
  };

  // Pre-seed operational calendar events for current week
  const calendarEvents = [
    { day: "Today (16 Jul)", event: "Sona Masoori Rice PO delivery due", time: "11:00 AM", type: "Inventory" },
    { day: "Today (16 Jul)", event: "Ramesh Kumar checkout inspection", time: "02:00 PM", type: "Checkout" },
    { day: "Tomorrow (17 Jul)", event: "Sanjay Varma expected admission check-in", time: "10:00 AM", type: "Admission" },
    { day: "19 Jul", event: "Standard rent billing schedule cycle auto run", time: "09:00 AM", type: "Finance" },
  ];

  return (
    <div className="space-y-8 select-none text-xs font-semibold">
      {/* Title Greeting */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between space-y-4 md:space-y-0">
        <div>
          <h1 className="font-display font-bold text-3xl tracking-tight leading-none text-neutral-900 dark:text-white">
            Operations Control Center
          </h1>
          <p className="text-sm text-muted-foreground mt-2">
            Central desk for wardens, receptionists, and staff to execute daily check-ins and audits.
          </p>
        </div>
      </div>

      {/* Today's Stats Indicators Banner */}
      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 md:grid-cols-4 select-none">
        <StatCardWidget title="Admissions Today" value={stats.admissionsToday} description="New check-ins verified today" icon={UserPlus} />
        <StatCardWidget title="Checkouts Today" value={stats.checkoutsToday} description="Vacated resident ledgers archived" icon={CheckCircle} />
        <StatCardWidget title="Collections Today" value={`₹${stats.collectionsToday.toLocaleString()}`} description=" UPI/Cash payments cleared today" icon={IndianRupee} />
        <StatCardWidget title="Shift Pending Tasks" value={stats.pendingTasksCount} description="Uncompleted operational checklist tasks" icon={ClipboardList} />
      </div>

      {/* Quick operational Shortcuts Bar */}
      <Card className="border-border/60">
        <CardHeader>
          <CardTitle className="text-sm">Operations Quick Actions</CardTitle>
          <CardDescription>Daily reception workflows optimized for mobile, tablet, and desktop desks.</CardDescription>
        </CardHeader>
        <CardContent className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-0">
          <Link to="/dashboard/operations/admission-wizard">
            <Button size="sm" className="w-full justify-start space-x-2 font-bold bg-primary hover:bg-primary/90 text-white h-10 border-0">
              <Plus className="h-4 w-4 shrink-0" /> <span>Onboard Resident</span>
            </Button>
          </Link>
          <Button size="sm" variant="outline" className="justify-start space-x-2 border-border/80 text-neutral-800 h-10 font-bold" onClick={() => setIsPayModalOpen(true)}>
            <IndianRupee className="h-4 w-4 shrink-0" /> <span>Collect Rent</span>
          </Button>
          <Link to="/dashboard/owner/rent-collection">
            <Button size="sm" variant="outline" className="w-full justify-start space-x-2 border-border/80 text-neutral-800 h-10 font-bold">
              <IndianRupee className="h-4 w-4 shrink-0 text-emerald-600" /> <span>Payment Links</span>
            </Button>
          </Link>
          <Link to="/dashboard/owner/finance">
            <Button size="sm" variant="outline" className="w-full justify-start space-x-2 border-border/80 text-neutral-800 h-10 font-bold">
              <ArrowUpRight className="h-4 w-4 shrink-0" /> <span>Record Expense</span>
            </Button>
          </Link>
          <Link to="/dashboard/owner/residents">
            <Button size="sm" variant="outline" className="w-full justify-start space-x-2 border-border/80 text-neutral-800 h-10 font-bold">
              <ArrowRightLeft className="h-4 w-4 shrink-0" /> <span>Room Transfer</span>
            </Button>
          </Link>
          <Link to="/dashboard/operations/kitchen">
            <Button size="sm" variant="outline" className="w-full justify-start space-x-2 border-border/80 text-neutral-800 h-10 font-bold">
              <ShoppingCart className="h-4 w-4 shrink-0" /> <span>Kitchen Stock</span>
            </Button>
          </Link>
          <Link to="/dashboard/operations/maintenance">
            <Button size="sm" variant="outline" className="w-full justify-start space-x-2 border-border/80 text-neutral-800 h-10 font-bold">
              <ClipboardList className="h-4 w-4 shrink-0" /> <span>Log Complaint</span>
            </Button>
          </Link>
          <Link to="/dashboard/owner/documents">
            <Button size="sm" variant="outline" className="w-full justify-start space-x-2 border-border/80 text-neutral-800 h-10 font-bold">
              <UserPlus className="h-4 w-4 shrink-0" /> <span>Upload Document</span>
            </Button>
          </Link>
          <Link to="/dashboard/owner/rooms">
            <Button size="sm" variant="outline" className="w-full justify-start space-x-2 border-border/80 text-neutral-800 h-10 font-bold">
              <CheckCircle className="h-4 w-4 shrink-0" /> <span>Beds & Rooms</span>
            </Button>
          </Link>
        </CardContent>
      </Card>

      {/* Main Page Layout Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        
        {/* LEFT COLUMN: ACTIVE WORK QUEUES */}
        <div className="lg:col-span-2 space-y-6">
          
          <Card className="border-border/60">
            <CardHeader className="pb-3 border-b flex flex-col sm:flex-row justify-between sm:items-center gap-3">
              <div>
                <CardTitle className="text-sm">Active Operational Work Queues</CardTitle>
                <CardDescription>Checklists and actions awaiting staff approvals.</CardDescription>
              </div>
              
              {/* Queue toggles */}
              <div className="flex border rounded-lg overflow-hidden border-border/80 text-[10px] font-bold">
                <button 
                  onClick={() => setActiveQueueTab("admissions")} 
                  className={`px-3 py-1.5 transition-colors ${activeQueueTab === "admissions" ? "bg-neutral-100 text-neutral-900" : "text-muted-foreground"}`}
                >
                  Admissions ({queues.admissions.length})
                </button>
                <button 
                  onClick={() => setActiveQueueTab("docs")} 
                  className={`px-3 py-1.5 transition-colors ${activeQueueTab === "docs" ? "bg-neutral-100 text-neutral-900" : "text-muted-foreground"}`}
                >
                  Missing Docs ({queues.docs.length})
                </button>
                <button 
                  onClick={() => setActiveQueueTab("dues")} 
                  className={`px-3 py-1.5 transition-colors ${activeQueueTab === "dues" ? "bg-neutral-100 text-neutral-900" : "text-muted-foreground"}`}
                >
                  Unpaid Dues ({queues.dues.length})
                </button>
                <button 
                  onClick={() => setActiveQueueTab("stocks")} 
                  className={`px-3 py-1.5 transition-colors ${activeQueueTab === "stocks" ? "bg-neutral-100 text-neutral-900" : "text-muted-foreground"}`}
                >
                  Low Stock ({queues.stocks.length})
                </button>
              </div>
            </CardHeader>
            <CardContent className="pt-4 p-0">
              
              {/* Queue 1: Admissions */}
              {activeQueueTab === "admissions" && (
                queues.admissions.length === 0 ? (
                  <div className="p-6"><EmptyState title="Admissions queue empty" description="Launch onboarding flow to populate." /></div>
                ) : (
                  <div className="p-3 space-y-2">
                    {queues.admissions.map(s => (
                      <div key={s.id} className="p-3 rounded-xl bg-card border border-border/70 flex items-center justify-between">
                        <div>
                          <h4 className="font-bold text-xs text-foreground">{s.name}</h4>
                          <span className="text-[11px] text-muted-foreground font-mono">{s.phone} · {s.rentPlanId}</span>
                        </div>
                        <Link to="/dashboard/operations/admission-wizard">
                          <Button size="sm" className="h-8 text-xs font-semibold space-x-1">
                            <Play className="h-3 w-3 fill-current" /> <span>Resume</span>
                          </Button>
                        </Link>
                      </div>
                    ))}
                  </div>
                )
              )}

              {/* Queue 2: Missing Docs */}
              {activeQueueTab === "docs" && (
                queues.docs.length === 0 ? (
                  <div className="p-6"><EmptyState title="All resident profiles fully audited" description="All documents verified." /></div>
                ) : (
                  <div className="p-3 space-y-2">
                    {queues.docs.map(s => (
                      <div key={s.id} className="p-3 rounded-xl bg-card border border-border/70 flex items-center justify-between">
                        <div>
                          <h4 className="font-bold text-xs text-foreground">{s.name}</h4>
                          <span className="text-[11px] text-rose-600 font-semibold block">
                            {!s.aadhaarUploaded && !s.agreementUploaded ? "Aadhaar & Agreement Missing" :
                             !s.aadhaarUploaded ? "Aadhaar Audit Pending" : "Agreement Missing"}
                          </span>
                        </div>
                        <Link to="/dashboard/owner/residents">
                          <Button size="sm" variant="outline" className="h-8 text-xs font-semibold">
                            <span>Review Docs</span>
                          </Button>
                        </Link>
                      </div>
                    ))}
                  </div>
                )
              )}

              {/* Queue 3: Dues Receivable */}
              {activeQueueTab === "dues" && (
                queues.dues.length === 0 ? (
                  <div className="p-6"><EmptyState title="Clean financial ledger balance sheet" description="No active rent receivables." /></div>
                ) : (
                  <div className="p-3 space-y-2">
                    {queues.dues.map(s => (
                      <div key={s.id} className="p-3 rounded-xl bg-card border border-border/70 flex items-center justify-between">
                        <div>
                          <h4 className="font-bold text-xs text-foreground">{s.name}</h4>
                          <span className="text-xs font-bold font-mono text-rose-600 block">
                            ₹{s.outstandingBalance.toLocaleString()} Due
                          </span>
                        </div>
                        <Button 
                          size="sm" 
                          className="h-8 text-xs font-bold space-x-1 bg-emerald-600 hover:bg-emerald-700 text-white" 
                          onClick={() => triggerQuickCollect(s.id, s.outstandingBalance)}
                        >
                          <IndianRupee className="h-3.5 w-3.5" /> <span>Collect</span>
                        </Button>
                      </div>
                    ))}
                  </div>
                )
              )}

              {/* Queue 4: Low Stock Alerts */}
              {activeQueueTab === "stocks" && (
                queues.stocks.length === 0 ? (
                  <div className="p-6"><EmptyState title="Storage items levels adequate" description="No low stock alerts." /></div>
                ) : (
                  <div className="p-3 space-y-2">
                    {queues.stocks.map(i => (
                      <div key={i.id} className="p-3 rounded-xl bg-card border border-border/70 flex items-center justify-between">
                        <div>
                          <h4 className="font-bold text-xs text-foreground">{i.name}</h4>
                          <span className="text-[11px] font-mono font-bold text-amber-500">
                            {i.currentStock} {i.unit} remaining
                          </span>
                        </div>
                        <Link to="/dashboard/operations/kitchen">
                          <Button size="sm" variant="outline" className="h-8 text-xs font-semibold text-emerald-600">
                            <span>Check Stock</span>
                          </Button>
                        </Link>
                      </div>
                    ))}
                  </div>
                )
              )}

            </CardContent>
          </Card>

          {/* Task Center */}
          <Card className="border-border/60">
            <CardHeader className="pb-3 border-b flex flex-row justify-between items-center">
              <div>
                <CardTitle className="text-sm">Central Operations Task Center</CardTitle>
                <CardDescription>Shift checks and operational tasks assignments.</CardDescription>
              </div>
              <Button size="sm" className="space-x-1 h-8" onClick={() => setIsTaskModalOpen(true)}>
                <Plus className="h-4 w-4" /> <span>Create Task</span>
              </Button>
            </CardHeader>
            <CardContent className="pt-4 space-y-2">
              {tasks.length === 0 ? (
                <p className="text-xs text-muted-foreground italic">No tasks created in current shift register.</p>
              ) : (
                tasks.map((task) => (
                  <div key={task.id} className="flex justify-between items-center p-3 border rounded-xl border-border/80 bg-neutral-50/15">
                    <div className="flex items-center space-x-3">
                      <input
                        type="checkbox"
                        checked={task.completed}
                        onChange={() => toggleTask(task.id)}
                        className="rounded border-border text-primary focus:ring-primary h-4.5 w-4.5 cursor-pointer"
                      />
                      <div>
                        <span className={`font-semibold block ${task.completed ? "line-through text-muted-foreground" : "text-neutral-900"}`}>
                          {task.title}
                        </span>
                        <span className="text-[10px] text-muted-foreground font-normal font-mono">
                          Due Date: {task.dueDate} • Priority: 
                          <span className={`ml-1 font-bold ${
                            task.priority === "High" ? "text-rose-600" :
                            task.priority === "Medium" ? "text-amber-500" : "text-neutral-500"
                          }`}>{task.priority}</span>
                        </span>
                      </div>
                    </div>
                    <button onClick={() => handleDeleteTask(task.id)} className="text-muted-foreground hover:text-rose-600 transition-colors">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))
              )}
            </CardContent>
          </Card>

        </div>

        {/* RIGHT COLUMN: CALENDAR & TIMELINE */}
        <div className="space-y-6">
          
          {/* Operational week planner calendar */}
          <Card className="border-border/60">
            <CardHeader className="pb-3 border-b flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm">Operations Week Planner</CardTitle>
                <CardDescription>Scheduled check-ins and delivery checkmarks.</CardDescription>
              </div>
              <Calendar className="h-4.5 w-4.5 text-muted-foreground" />
            </CardHeader>
            <CardContent className="pt-4 space-y-3">
              {calendarEvents.map((evt, idx) => (
                <div key={idx} className="p-2.5 rounded-xl border border-border/80 bg-neutral-50/10 space-y-1">
                  <div className="flex justify-between items-center">
                    <span className="px-1.5 py-0.5 rounded text-[8px] font-bold border font-mono uppercase bg-neutral-50">
                      {evt.type}
                    </span>
                    <span className="text-[9px] text-muted-foreground font-mono">{evt.day}</span>
                  </div>
                  <h4 className="font-semibold leading-tight text-neutral-800 text-[11px]">{evt.event}</h4>
                  <span className="text-[9px] text-muted-foreground block font-normal">Scheduled: {evt.time}</span>
                </div>
              ))}
            </CardContent>
          </Card>

          {/* Chronological live timeline feed */}
          <Card className="border-border/60">
            <CardHeader className="pb-3 border-b">
              <CardTitle className="text-sm">Operations Log Timeline</CardTitle>
              <CardDescription>Audit timeline logs showing event registrations.</CardDescription>
            </CardHeader>
            <CardContent className="pt-4 md:max-h-[300px] md:overflow-y-auto">
              <HasPermission role={["owner", "super_admin"]}>
                <Link to="/dashboard/owner/events" className="text-primary text-[10px] hover:underline flex items-center mb-3">
                  <span>View Event Ledger</span> <ArrowUpRight className="h-3 w-3 ml-0.5" />
                </Link>
              </HasPermission>
              <div className="space-y-4">
                {eventBus.getEventHistory().slice(0, 5).map((evt) => (
                  <div key={evt.id} className="relative pl-6 pb-1 group text-neutral-800">
                    <div className="absolute left-0.5 top-0.5 h-2 w-2 rounded-full bg-primary border border-background z-10"></div>
                    <div className="absolute left-1.5 top-2.5 h-full w-[1px] bg-border group-last:hidden"></div>
                    
                    <div className="flex justify-between items-baseline mb-0.5">
                      <span className="px-1.5 py-0.5 rounded text-[8px] font-bold border font-mono bg-neutral-50">
                        {evt.eventType}
                      </span>
                      <span className="text-[9px] text-muted-foreground font-mono">
                        {new Date(evt.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                    <p className="font-semibold leading-tight text-neutral-800 text-[11px]">{evt.payloadSummary}</p>
                    <span className="text-[9px] text-muted-foreground block font-normal mt-0.5">Operator: {evt.user}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

        </div>

      </div>

      {/* DIALOG: Create Task */}
      <Dialog isOpen={isTaskModalOpen} onClose={() => setIsTaskModalOpen(false)}>
        <DialogHeader>
          <DialogTitle>Create Shift Task</DialogTitle>
          <DialogDescription>Assign checkoff tasks to operators on shift registry duty.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2 text-xs font-semibold">
          <div className="space-y-1.5">
            <Label htmlFor="tsk-title">Task Description</Label>
            <Input id="tsk-title" placeholder="Verify kitchen detergent stock levels" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="tsk-date">Due Date</Label>
              <Input id="tsk-date" type="date" value={taskDueDate} onChange={(e) => setTaskDueDate(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="tsk-priority">Priority</Label>
              <select
                id="tsk-priority"
                value={taskPriority}
                onChange={(e) => setTaskPriority(e.target.value as "High" | "Medium" | "Low")}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none"
              >
                <option value="High">High Priority</option>
                <option value="Medium">Medium Priority</option>
                <option value="Low">Low Priority</option>
              </select>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setIsTaskModalOpen(false)}>Cancel</Button>
          <Button size="sm" onClick={handleAddTask}>Create Task</Button>
        </DialogFooter>
      </Dialog>

      {/* DIALOG: Collect Payment Dues */}
      <Dialog isOpen={isPayModalOpen} onClose={() => setIsPayModalOpen(false)}>
        <DialogHeader>
          <DialogTitle>Quick Collect Payment</DialogTitle>
          <DialogDescription>Submit credit receipts for outstanding rent invoices.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2 text-xs font-semibold">
          <div className="space-y-1.5">
            <Label htmlFor="col-student">Select Resident</Label>
            <select
              id="col-student"
              value={payStudentId}
              onChange={(e) => setPayStudentId(e.target.value)}
              className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none"
            >
              <option value="">Select resident profile...</option>
              {queues.dues.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} (Outstanding: ₹{s.outstandingBalance})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="col-amt">Collection Amount (₹)</Label>
              <Input
                id="col-amt"
                type="number"
                value={payAmount || ""}
                onChange={(e) => setPayAmount(Number(e.target.value))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="col-mode">Payment Mode</Label>
              <select
                id="col-mode"
                value={payMode}
                onChange={(e) => setPayMode(e.target.value)}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm focus-visible:outline-none"
              >
                <option value="UPI">UPI (PhonePe/GPay)</option>
                <option value="Cash">Cash Handover</option>
                <option value="Bank NEFT">NEFT Bank Transfer</option>
              </select>
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setIsPayModalOpen(false)}>Cancel</Button>
          <Button size="sm" onClick={handleCollectPayment} disabled={paySubmit.isSubmitting}>
            {paySubmit.isSubmitting ? "Posting..." : "Post Payment Cash"}
          </Button>
        </DialogFooter>
      </Dialog>

    </div>
  );
};
