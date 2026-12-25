import { getPermissionsForRole } from "../constants/permissions";
import { OpsTaskItem } from "../services/opsTaskService";
import { UserProfile, normalizeCanonicalRole } from "../types/user";

/**
 * Returns true when the user's role is permitted to create, assign, and manage
 * team tasks across the property (Owners, Org Admins, Property Managers, Operations, Receptionists).
 * Basic staff, kitchen, waiter, and accountant roles only execute tasks assigned to them or shift pool tasks.
 */
export function canUserManageTasks(role?: UserProfile["role"] | string | null): boolean {
  const perms = getPermissionsForRole(role);
  return perms.includes("write:operations") || perms.includes("manage:system");
}

function isTaskAssignedToUser(task: OpsTaskItem, user?: Pick<UserProfile, "uid" | "displayName" | "email" | "role"> | null): boolean {
  if (!user) return false;
  if (task.assignedToUid && user.uid && task.assignedToUid === user.uid) {
    return true;
  }
  const assigneeName = (task.assignedToName || "").trim().toLowerCase();
  if (!assigneeName) return false;

  const displayName = (user.displayName || "").trim().toLowerCase();
  const email = (user.email || "").trim().toLowerCase();
  if (displayName && assigneeName === displayName) return true;
  if (email && assigneeName === email) return true;

  // Backward compatibility with seed task assignee label ("Operations Staff") for non-uid seed rows
  if (!task.assignedToUid && assigneeName === "operations staff") {
    const canon = normalizeCanonicalRole(user.role);
    return canon === "staff" || canon === "property_manager" || canon === "receptionist";
  }

  return false;
}

/**
 * Filters operational tasks according to active property scope and role visibility rules.
 * - Managers / Receptionists / Owners see all property-scoped (and legacy org-wide) tasks.
 * - Staff / Kitchen / Accountant see only tasks assigned to them or unassigned open pool tasks in their property.
 */
export function filterPermittedTasks(
  tasks: OpsTaskItem[],
  user?: Pick<UserProfile, "uid" | "displayName" | "email" | "role"> | null,
  activePropertyId?: string | null
): OpsTaskItem[] {
  const scopedByProperty = tasks.filter(
    (task) => !activePropertyId || !task.propertyId || task.propertyId === activePropertyId
  );

  if (canUserManageTasks(user?.role)) {
    return scopedByProperty;
  }

  return scopedByProperty.filter((task) => {
    if (isTaskAssignedToUser(task, user)) return true;
    // Unassigned tasks in the property are visible as open shift pool tasks
    return !task.assignedToUid && !(task.assignedToName && task.assignedToName.trim());
  });
}

/**
 * Separates visible tasks into personal ("Assigned to Me") and team/managed ("Managed & Shift Tasks").
 */
export function partitionTasksForUser(
  visibleTasks: OpsTaskItem[],
  user?: Pick<UserProfile, "uid" | "displayName" | "email" | "role"> | null
): {
  assignedToMe: OpsTaskItem[];
  teamOrUnassigned: OpsTaskItem[];
} {
  const assignedToMe: OpsTaskItem[] = [];
  const teamOrUnassigned: OpsTaskItem[] = [];

  for (const task of visibleTasks) {
    if (isTaskAssignedToUser(task, user)) {
      assignedToMe.push(task);
    } else {
      teamOrUnassigned.push(task);
    }
  }

  return { assignedToMe, teamOrUnassigned };
}
