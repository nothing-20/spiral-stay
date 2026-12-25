import React, { useMemo, useState } from "react";
import { opsTaskService, OpsTaskItem, OpsTaskStatus } from "../../services/opsTaskService";
import { useDialog } from "../../hooks/useDialog";
import { useToast } from "../../hooks/useToast";
import { StaffProfileRecord, UserProfile } from "../../types/user";
import {
  canUserManageTasks,
  filterPermittedTasks,
  partitionTasksForUser,
} from "../../utils/taskWorkspace";
import { Card } from "../ui/Card";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { EmptyState } from "../ui/EmptyState";
import { CheckSquare, Plus, Trash2, UserCheck, Users } from "lucide-react";

export interface CanonicalTasksViewProps {
  tasks: OpsTaskItem[];
  profiles: StaffProfileRecord[];
  hostelId: string;
  actorName: string;
  user: UserProfile | null;
  onTasksChanged: () => void | Promise<void>;
}

export const CanonicalTasksView: React.FC<CanonicalTasksViewProps> = ({
  tasks,
  profiles,
  hostelId,
  actorName,
  user,
  onTasksChanged,
}) => {
  const toast = useToast();
  const dialog = useDialog();

  const canManage = canUserManageTasks(user?.role);

  const [scopeFilter, setScopeFilter] = useState<"mine" | "team">(canManage ? "team" : "mine");
  const [statusFilter, setStatusFilter] = useState<"All" | OpsTaskStatus>("All");
  const [taskTitle, setTaskTitle] = useState("");
  const [taskAssignee, setTaskAssignee] = useState("");
  const [taskPriority, setTaskPriority] = useState<"High" | "Medium" | "Low">("Medium");
  const [taskDue, setTaskDue] = useState(() => new Date().toISOString().split("T")[0]);
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");

  const visibleTasks = useMemo(
    () => filterPermittedTasks(tasks, user, hostelId),
    [tasks, user, hostelId]
  );

  const { assignedToMe } = useMemo(
    () => partitionTasksForUser(visibleTasks, user),
    [visibleTasks, user]
  );

  const scopedTasks = useMemo(() => {
    const base = !canManage || scopeFilter === "mine" ? assignedToMe : visibleTasks;
    const finalPool = !canManage && scopeFilter === "mine" ? visibleTasks : base;
    if (statusFilter === "All") return finalPool;
    return finalPool.filter((t) => (t.status || (t.completed ? "Completed" : "Pending")) === statusFilter);
  }, [assignedToMe, canManage, scopeFilter, statusFilter, visibleTasks]);

  const handleCreateTask = () => {
    if (!canManage) {
      toast.error("Your role does not permit creating or assigning team tasks.");
      return;
    }
    if (!taskTitle.trim()) {
      toast.warning("Enter a task description.");
      return;
    }
    const assignee = profiles.find((p) => p.id === taskAssignee);
    opsTaskService.addTask(
      {
        title: taskTitle.trim(),
        dueDate: taskDue,
        priority: taskPriority,
        completed: false,
        propertyId: hostelId,
        createdByUid: user?.uid,
        createdByName: actorName,
        assignedToUid: assignee?.uid,
        assignedToName: assignee?.displayName,
      },
      actorName
    );
    setTaskTitle("");
    setTaskAssignee("");
    toast.success("Task created & assigned.");
    void onTasksChanged();
  };

  const handleDeleteTask = async (task: OpsTaskItem) => {
    if (!canManage) return;
    const ok = await dialog.confirm({
      title: "Delete Operational Task?",
      message: `Remove "${task.title}" from the task list?`,
      confirmLabel: "Delete Task",
      variant: "destructive",
    });
    if (!ok) return;
    opsTaskService.deleteTask(task.id);
    toast.info("Task deleted.");
    void onTasksChanged();
  };

  return (
    <Card className="p-4 space-y-4 border-border/60">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <h2 className="text-sm sm:text-base font-bold flex items-center gap-2">
            <CheckSquare className="h-4 w-4 text-primary" />
            <span>Canonical Tasks &amp; Completion Evidence</span>
          </h2>
          <p className="text-[11px] text-muted-foreground">
            {canManage
              ? "Manage property tasks, track your personal assignments, priorities & completion notes."
              : "Showing tasks assigned to you and open shift tasks for your active property."}
          </p>
        </div>

        {/* Assigned to Me vs Team/All Switch */}
        <div className="flex flex-wrap items-center gap-1.5">
          {canManage ? (
            <div className="inline-flex rounded-xl bg-muted/60 p-1 text-xs">
              <button
                type="button"
                onClick={() => setScopeFilter("mine")}
                className={`px-2.5 py-1 rounded-lg font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                  scopeFilter === "mine" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground"
                }`}
              >
                <UserCheck className="h-3.5 w-3.5" />
                <span>Assigned to Me ({assignedToMe.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setScopeFilter("team")}
                className={`px-2.5 py-1 rounded-lg font-semibold flex items-center gap-1 cursor-pointer transition-colors ${
                  scopeFilter === "team" ? "bg-card text-foreground shadow-xs" : "text-muted-foreground"
                }`}
              >
                <Users className="h-3.5 w-3.5" />
                <span>Team Tasks ({visibleTasks.length})</span>
              </button>
            </div>
          ) : (
            <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-primary/10 text-primary">
              My Permitted Queue ({visibleTasks.length})
            </span>
          )}
        </div>
      </div>

      {/* Status filter pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {(["All", "Pending", "In Progress", "Completed"] as const).map((status) => (
          <button
            key={status}
            type="button"
            onClick={() => setStatusFilter(status)}
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap border cursor-pointer transition-colors ${
              statusFilter === status
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-background text-muted-foreground border-border hover:text-foreground"
            }`}
          >
            {status}
          </button>
        ))}
      </div>

      {/* Task Creation Form (Owners, Org Admins, Managers, Operations & Receptionists only) */}
      {canManage && (
        <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs p-3 rounded-xl bg-muted/30 border border-border/60">
          <Input
            placeholder="New task description..."
            value={taskTitle}
            onChange={(e) => setTaskTitle(e.target.value)}
            className="sm:col-span-2 h-9"
          />
          <select
            aria-label="Assign task to staff member"
            value={taskAssignee}
            onChange={(e) => setTaskAssignee(e.target.value)}
            className="h-9 rounded-lg border border-input bg-background px-2"
          >
            <option value="">Open Shift Pool (Any Staff)</option>
            {profiles.map((p) => (
              <option key={p.id} value={p.id}>
                {p.displayName} ({p.jobTitle})
              </option>
            ))}
          </select>
          <select
            aria-label="Task priority"
            value={taskPriority}
            onChange={(e) => setTaskPriority(e.target.value as "High" | "Medium" | "Low")}
            className="h-9 rounded-lg border border-input bg-background px-2"
          >
            <option value="High">High Priority</option>
            <option value="Medium">Medium Priority</option>
            <option value="Low">Low Priority</option>
          </select>
          <div className="flex gap-1.5">
            <Input
              aria-label="Task due date"
              type="date"
              value={taskDue}
              onChange={(e) => setTaskDue(e.target.value)}
              className="h-9 text-xs flex-1 min-w-0"
            />
            <Button size="sm" className="h-9 shrink-0" onClick={handleCreateTask}>
              <Plus className="h-3.5 w-3.5 mr-1" /> Assign
            </Button>
          </div>
        </div>
      )}

      {/* Task List */}
      {scopedTasks.length === 0 ? (
        <EmptyState
          title="No Matching Tasks"
          description={
            scopeFilter === "mine"
              ? "You have no tasks matching this status filter right now."
              : "Assign checklists or audit items for your hostel team above."
          }
        />
      ) : (
        <div className="space-y-2">
          {scopedTasks.map((t) => {
            const currentStatus: OpsTaskStatus =
              t.status || (t.completed ? "Completed" : "Pending");
            const priorityClass =
              t.priority === "High"
                ? "bg-rose-500/10 text-rose-700 border-rose-500/20"
                : t.priority === "Medium"
                ? "bg-amber-500/10 text-amber-700 border-amber-500/20"
                : "bg-neutral-500/10 text-muted-foreground border-border";

            return (
              <div
                key={t.id}
                className="p-3 rounded-xl border border-border/60 bg-background/60 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-semibold text-foreground break-words">{t.title}</span>
                    <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold border ${priorityClass}`}>
                      {t.priority}
                    </span>
                  </div>
                  <div className="text-[11px] text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>Due: {t.dueDate}</span>
                    <span>· {t.assignedToName ? `Assigned: ${t.assignedToName}` : "Open Shift Pool"}</span>
                    {t.completionNotes && <span>· Note: {t.completionNotes}</span>}
                  </div>
                  {editingNoteId === t.id && (
                    <div className="flex items-center gap-1.5 pt-1">
                      <Input
                        value={noteDraft}
                        onChange={(e) => setNoteDraft(e.target.value)}
                        placeholder="Add completion note..."
                        className="h-7 text-[11px]"
                      />
                      <Button
                        size="sm"
                        className="h-7 text-[11px]"
                        onClick={() => {
                          opsTaskService.updateTaskProgress(t.id, {
                            status: currentStatus,
                            completionNotes: noteDraft.trim(),
                            actorName,
                          });
                          setEditingNoteId(null);
                          toast.success("Task note saved.");
                          void onTasksChanged();
                        }}
                      >
                        Save
                      </Button>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0 self-start sm:self-center">
                  <select
                    aria-label={`Update status for ${t.title}`}
                    value={currentStatus}
                    onChange={(e) => {
                      const nextStatus = e.target.value as OpsTaskStatus;
                      opsTaskService.updateTaskProgress(t.id, {
                        status: nextStatus,
                        completionNotes:
                          nextStatus === "Completed" && !t.completionNotes
                            ? `Completed by ${actorName}`
                            : t.completionNotes,
                        actorName,
                      });
                      void onTasksChanged();
                    }}
                    className="h-8 rounded-lg border border-input bg-background px-2 text-xs font-medium"
                  >
                    <option value="Pending">Pending</option>
                    <option value="In Progress">In Progress</option>
                    <option value="Completed">Completed</option>
                  </select>
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-8 px-2 text-[11px]"
                    onClick={() => {
                      setEditingNoteId(editingNoteId === t.id ? null : t.id);
                      setNoteDraft(t.completionNotes || "");
                    }}
                  >
                    Note
                  </Button>
                  {canManage && (
                    <Button
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-muted-foreground hover:text-destructive"
                      title="Delete task"
                      onClick={() => void handleDeleteTask(t)}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
};
