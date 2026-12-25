import React, { useState, useMemo, useEffect, useCallback } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { configService } from "../services/configService";
import { cloudSyncService } from "../services/cloudSyncService";
import { migrationService } from "../services/migrationService";
import { backupService } from "../services/backupService";
import { staffService } from "../services/staffService";
import { auditService, AuditLogEntry } from "../services/auditService";
import { pushNotificationService, PushStatusSummary } from "../services/pushNotificationService";
import { isNativePlatform } from "../services/nativeMobileService";
import { useNetworkStatus } from "../hooks/useNetworkStatus";
import {
  ALL_CANONICAL_ROLES,
  CONFIGURABLE_PERMISSIONS,
  roleMatrixService,
  SYSTEM_PROTECTED_PERMISSIONS,
} from "../services/roleMatrixService";
import { saasPlanService } from "../services/saasPlanService";
import { saasSubscriptionService } from "../services/saasSubscriptionService";
import { entitlementService } from "../services/entitlementService";
import { organisationService } from "../services/organisationService";
import { Permission } from "../constants/permissions";
import { CanonicalSaasRole, normalizeCanonicalRole } from "../types/user";
import { useToast } from "../hooks/useToast";
import { useDialog } from "../hooks/useDialog";
import { useAuth } from "../hooks/useAuth";
import { HasPermission } from "../components/HasPermission";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../components/ui/Card";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { TextArea } from "../components/ui/TextArea";
import { Switch } from "../components/ui/Switch";
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "../components/ui/Dialog";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "../components/ui/Table";
import { 
  Building2, 
  Settings, 
  Mail, 
  Phone, 
  DollarSign, 
  Utensils, 
  Users, 
  Plus, 
  Trash2, 
  Edit3, 
  Save, 
  Search, 
  FileText, 
  Globe, 
  Home,
  Cloud,
  Download,
  Upload,
  Copy,
  RefreshCw,
  ShieldCheck,
  History,
  Smartphone,
  BellRing
} from "lucide-react";
import { HostelSettings, RentPlan, MealTiming, StaffRoleConfig } from "../types/config";
import { StaffInvite, UserProfile } from "../types/user";

type SettingsTab = "profile" | "property" | "billing" | "kitchen" | "staff" | "categories" | "templates" | "system";

export const SystemSettings: React.FC = () => {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const dialog = useDialog();
  const { user: currentUser } = useAuth();
  const activeHostelId = currentUser?.hostelId || cloudSyncService.getActiveHostelId() || "mock-hostel-1";
  const actorName = currentUser?.displayName || currentUser?.email || "Owner";

  const requestedTab = searchParams.get("tab") as SettingsTab | null;
  const validTabs: SettingsTab[] = ["profile", "property", "billing", "kitchen", "staff", "categories", "templates", "system"];
  const initialTab: SettingsTab = requestedTab && validTabs.includes(requestedTab) ? requestedTab : "profile";

  const [settings, setSettings] = useState<HostelSettings | null>(() => configService.getSettings());
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab);
  const [settingsSearch, setSettingsSearch] = useState("");
  const [invites, setInvites] = useState<StaffInvite[]>([]);
  const [staffMembers, setStaffMembers] = useState<UserProfile[]>([]);
  const [inviteEmail, setInviteEmail] = useState("");
  const [cloudBusy, setCloudBusy] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>(() => auditService.getAuditLogs());
  const [syncStatus, setSyncStatus] = useState(() => cloudSyncService.getStatus());
  const [matrixTick, setMatrixTick] = useState(0);
  const { isOnline } = useNetworkStatus();
  const [pushStatus, setPushStatus] = useState<PushStatusSummary>({
    supported: false,
    platform: "web",
    permission: "unsupported",
    tokenRegistered: false,
  });

  useEffect(() => {
    void pushNotificationService.getStatus().then(setPushStatus);
  }, []);

  const handleToggleRoleMatrixPermission = async (
    targetRole: CanonicalSaasRole,
    perm: Permission,
    checked: boolean
  ) => {
    const currentEffective = roleMatrixService.getEffectivePermissions(targetRole);
    const currentConfigOnly = currentEffective.filter((p) => CONFIGURABLE_PERMISSIONS.includes(p));
    const nextConfigurable = checked
      ? Array.from(new Set([...currentConfigOnly, perm]))
      : currentConfigOnly.filter((p) => p !== perm);
    try {
      await roleMatrixService.updateRolePermissions(
        targetRole,
        nextConfigurable,
        actorName,
        currentUser?.role || "org_owner"
      );
      setMatrixTick((t) => t + 1);
      toast.success(`Updated permissions for ${targetRole}`);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed updating role matrix.");
    }
  };

  // CRUD Dialog controllers
  const [dialogTarget, setDialogTarget] = useState<
    | null
    | { type: "roomType-add" }
    | { type: "bedType-add" }
    | { type: "studentStage-add" }
    | { type: "rentPlan-add" | "rentPlan-edit"; data?: RentPlan }
    | { type: "mealTiming-add" | "mealTiming-edit"; data?: MealTiming }
    | { type: "staffRole-add" | "staffRole-edit"; data?: StaffRoleConfig }
    | { type: "expense-add" }
    | { type: "inventory-add" }
  >(null);

  // Forms state buffers for lists CRUD
  const [roomTypeInput, setRoomTypeInput] = useState("");
  const [bedTypeInput, setBedTypeInput] = useState("");
  const [studentStageInput, setStudentStageInput] = useState("");
  const [expenseInput, setExpenseInput] = useState("");
  const [inventoryInput, setInventoryInput] = useState("");
  const [rentPlanForm, setRentPlanForm] = useState<RentPlan>({ id: "", name: "", cycle: "monthly", deposit: 5000, lateFeeDaily: 50, gracePeriodDays: 3, dueDay: 5 });
  const [mealTimingForm, setMealTimingForm] = useState<MealTiming>({ id: "", mealName: "", startTime: "08:00", endTime: "09:30", applicableDays: "All Days" });
  const [staffRoleForm, setStaffRoleForm] = useState<StaffRoleConfig>({ id: "", roleName: "", permissions: [] });

  const handleSearchChange = (value: string) => {
    setSettingsSearch(value);
    const query = value.toLowerCase();
    const matched = value
      ? settingsSearchItems.filter((item) => item.tags.includes(query) || item.tab.includes(query)).map((item) => item.tab)
      : settingsSearchItems.map((item) => item.tab);
    if (matched.length > 0 && !matched.includes(activeTab)) {
      setActiveTab(matched[0]);
    }
  };

  const saveAllSettings = (newSettings: HostelSettings) => {
    setSettings(newSettings);
    configService.saveSettings(newSettings);
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    saveAllSettings(settings);
    toast.success("Hostel profile parameters saved to system core.");
  };

  // Search filter options mapping
  const settingsSearchItems = [
    { tab: "profile" as SettingsTab, tags: "hostel name address timezone contact currency email gst pan business hours" },
    { tab: "property" as SettingsTab, tags: "room types bed types deluxe sharing single bunks dormitory luxury window corner" },
    { tab: "billing" as SettingsTab, tags: "rent plans monthly quarterly semester late fee grace period due date deposit rules" },
    { tab: "kitchen" as SettingsTab, tags: "meals timings breakfast lunch dinner food categories vegetarian non-veg diet plans" },
    { tab: "staff" as SettingsTab, tags: "staff roles scopes manager warden cleaner security accountant cook permissions matrix invite team access" },
    { tab: "categories" as SettingsTab, tags: "expense categories inventory categories electricity water grocer internet gas furniture stationery" },
    { tab: "templates" as SettingsTab, tags: "document templates invoice template receipt admission rent agreement html markdown" },
    { tab: "system" as SettingsTab, tags: "preferences theme date format time language backup options whatsapp reminder alerts cloud sync migration restore audit" },
  ];

  const refreshCloudPanels = useCallback(async () => {
    try {
      const [invList, members] = await Promise.all([
        staffService.listInvites(activeHostelId),
        staffService.listStaffMembers(activeHostelId),
      ]);
      setInvites(invList);
      setStaffMembers(members);
      setAuditLogs(auditService.getAuditLogs());
      setSyncStatus(cloudSyncService.getStatus());
      const latestPush = await pushNotificationService.getStatus();
      setPushStatus(latestPush);
    } catch (err) {
      console.error("[SETTINGS] Failed refreshing team/cloud panels:", err);
    }
  }, [activeHostelId]);

  useEffect(() => {
    let mounted = true;
    Promise.all([
      staffService.listInvites(activeHostelId),
      staffService.listStaffMembers(activeHostelId),
    ])
      .then(([invList, members]) => {
        if (!mounted) return;
        setInvites(invList);
        setStaffMembers(members);
      })
      .catch(() => undefined);

    const onSyncUpdate = () => {
      setSyncStatus(cloudSyncService.getStatus());
      setAuditLogs(auditService.getAuditLogs());
      setSettings(configService.getSettings());
    };
    window.addEventListener("hostelos_sync_status", onSyncUpdate);
    window.addEventListener("hostelos_settings_updated", onSyncUpdate);
    return () => {
      mounted = false;
      window.removeEventListener("hostelos_sync_status", onSyncUpdate);
      window.removeEventListener("hostelos_settings_updated", onSyncUpdate);
    };
  }, [activeHostelId]);

  const handleCreateInvite = async () => {
    setCloudBusy(true);
    try {
      const created = await staffService.createInvite(
        activeHostelId,
        inviteEmail,
        actorName,
        currentUser?.uid || "owner"
      );
      setInviteEmail("");
      toast.success(`Invite ${created.id} created. Share Hostel ID + Invite Code with your staff.`);
      await refreshCloudPanels();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to create invite.");
    } finally {
      setCloudBusy(false);
    }
  };

  const handleRevokeInvite = async (inviteCode: string) => {
    try {
      await staffService.revokeInvite(activeHostelId, inviteCode, actorName);
      toast.info(`Invite ${inviteCode} revoked.`);
      await refreshCloudPanels();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to revoke invite.");
    }
  };

  const handleToggleMemberStatus = async (member: UserProfile) => {
    const nextStatus = member.status === "disabled" ? "active" : "disabled";
    try {
      await staffService.updateStaffMember(member.uid, { status: nextStatus }, actorName);
      toast.success(`Updated ${member.displayName || member.email} to ${nextStatus}.`);
      await refreshCloudPanels();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to update operator status.");
    }
  };

  const handleRunMigration = async (mode: "if-empty" | "merge") => {
    setCloudBusy(true);
    try {
      const report = await migrationService.migrateLocalToCloud(activeHostelId, actorName, mode);
      toast.success(`Migration status: ${report.status} (${report.recordsWritten} records synced).`);
      await refreshCloudPanels();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Migration failed.");
    } finally {
      setCloudBusy(false);
    }
  };

  const handleExportBackup = async () => {
    setCloudBusy(true);
    try {
      const bundle = await backupService.exportBackupAsync(activeHostelId, actorName);
      const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `hostelos-backup-${activeHostelId}-${new Date().toISOString().split("T")[0]}.json`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success("Backup archive downloaded (includes staff & Storage asset manifest).");
      setAuditLogs(auditService.getAuditLogs());
    } finally {
      setCloudBusy(false);
    }
  };

  const handleImportBackup = async (file: File) => {
    const confirmed = await dialog.confirm({
      title: "Restore Cloud & Local Backup",
      message: `Restore records from '${file.name}' into Hostel ${activeHostelId}? Existing matching document IDs will be merged/updated.`,
      confirmLabel: "Restore Backup",
    });
    if (!confirmed) return;

    setCloudBusy(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as unknown;
      const result = await backupService.restoreBackup(activeHostelId, parsed, actorName);
      toast.success(`Restored ${result.restoredRecords} records from backup.`);
      await refreshCloudPanels();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Invalid backup file.");
    } finally {
      setCloudBusy(false);
    }
  };

  // Dynamic search handler matching tags to tabs
  const filteredTabs = useMemo(() => {
    if (!settingsSearch) return settingsSearchItems.map(item => item.tab);
    const query = settingsSearch.toLowerCase();
    return settingsSearchItems
      .filter((item) => item.tags.includes(query) || item.tab.includes(query))
      .map((item) => item.tab);
  }, [settingsSearch]);

  const effectiveTab = filteredTabs.includes(activeTab) ? activeTab : (filteredTabs[0] ?? activeTab);
  void effectiveTab;

  if (!settings) {
    return <div className="p-8 text-center text-xs text-muted-foreground">Loading configurations database...</div>;
  }

  // --- CRUD HELPERS FOR SETTINGS SCALES ---

  // Room Types
  const addRoomType = () => {
    if (!roomTypeInput) return;
    const updated = { ...settings, roomTypes: [...settings.roomTypes, roomTypeInput] };
    saveAllSettings(updated);
    setRoomTypeInput("");
    setDialogTarget(null);
    toast.success(`Room Category '${roomTypeInput}' registered.`);
  };

  const deleteRoomType = async (type: string) => {
    const confirmed = await dialog.confirm({
      title: "Remove Room Category",
      message: `Confirm deletion of '${type}'? Rooms referencing this category will require updating.`,
      confirmLabel: "Delete Category",
      variant: "destructive",
    });
    if (confirmed) {
      const updated = { ...settings, roomTypes: settings.roomTypes.filter((t) => t !== type) };
      saveAllSettings(updated);
      toast.success(`Room Category '${type}' removed.`);
    }
  };

  // Bed Types
  const addBedType = () => {
    if (!bedTypeInput) return;
    const updated = { ...settings, bedTypes: [...settings.bedTypes, bedTypeInput] };
    saveAllSettings(updated);
    setBedTypeInput("");
    setDialogTarget(null);
    toast.success(`Bed Type '${bedTypeInput}' registered.`);
  };

  const deleteBedType = async (type: string) => {
    const confirmed = await dialog.confirm({
      title: "Remove Bed Type",
      message: `Confirm deletion of '${type}'?`,
      confirmLabel: "Delete Bed Type",
      variant: "destructive",
    });
    if (confirmed) {
      const updated = { ...settings, bedTypes: settings.bedTypes.filter((t) => t !== type) };
      saveAllSettings(updated);
      toast.success(`Bed Type '${type}' removed.`);
    }
  };

  const addStudentStage = () => {
    if (!studentStageInput) return;
    const updated = { ...settings, studentStages: [...settings.studentStages, studentStageInput] };
    saveAllSettings(updated);
    setStudentStageInput("");
    setDialogTarget(null);
    toast.success(`Student Lifecycle Stage '${studentStageInput}' registered.`);
  };

  const deleteStudentStage = async (stage: string) => {
    const confirmed = await dialog.confirm({
      title: "Remove Resident Stage",
      message: `Confirm deletion of '${stage}'? Resident profiles referencing this stage will remain in memory.`,
      confirmLabel: "Delete Stage",
      variant: "destructive",
    });
    if (confirmed) {
      const updated = { ...settings, studentStages: settings.studentStages.filter((t) => t !== stage) };
      saveAllSettings(updated);
      toast.success(`Resident Lifecycle Stage '${stage}' removed.`);
    }
  };

  // Rent Plans
  const triggerAddRentPlan = () => {
    setRentPlanForm({ id: "", name: "", cycle: "monthly", deposit: 10000, lateFeeDaily: 100, gracePeriodDays: 3, dueDay: 5 });
    setDialogTarget({ type: "rentPlan-add" });
  };

  const addRentPlan = () => {
    if (!rentPlanForm.name) return;
    const newPlan: RentPlan = {
      ...rentPlanForm,
      id: `RP-${Math.floor(Math.random() * 900) + 100}`,
    };
    const updated = { ...settings, rentPlans: [...settings.rentPlans, newPlan] };
    saveAllSettings(updated);
    setDialogTarget(null);
    toast.success(`Rent Plan '${rentPlanForm.name}' configured.`);
  };

  const triggerEditRentPlan = (plan: RentPlan) => {
    setRentPlanForm({ ...plan });
    setDialogTarget({ type: "rentPlan-edit", data: plan });
  };

  const saveEditRentPlan = () => {
    const updated = {
      ...settings,
      rentPlans: settings.rentPlans.map((p) => (p.id === rentPlanForm.id ? rentPlanForm : p)),
    };
    saveAllSettings(updated);
    setDialogTarget(null);
    toast.success(`Rent Plan details saved.`);
  };

  const deleteRentPlan = async (id: string, name: string) => {
    const confirmed = await dialog.confirm({
      title: "Remove Rent Plan",
      message: `Decommission billing ledger '${name}'? Future invoices will fallback to standard monthly calculations.`,
      confirmLabel: "Delete Plan",
      variant: "destructive",
    });
    if (confirmed) {
      const updated = { ...settings, rentPlans: settings.rentPlans.filter((p) => p.id !== id) };
      saveAllSettings(updated);
      toast.success(`Rent Plan '${name}' retired.`);
    }
  };

  // Meal Timings
  const triggerAddMealTiming = () => {
    setMealTimingForm({ id: "", mealName: "", startTime: "08:00", endTime: "09:30", applicableDays: "All Days" });
    setDialogTarget({ type: "mealTiming-add" });
  };

  const addMealTiming = () => {
    if (!mealTimingForm.mealName) return;
    const newTiming: MealTiming = {
      ...mealTimingForm,
      id: `MT-${Math.floor(Math.random() * 900) + 100}`,
    };
    const updated = { ...settings, mealTimings: [...settings.mealTimings, newTiming] };
    saveAllSettings(updated);
    setDialogTarget(null);
    toast.success(`Meal roster timing '${mealTimingForm.mealName}' added.`);
  };

  const triggerEditMealTiming = (mt: MealTiming) => {
    setMealTimingForm({ ...mt });
    setDialogTarget({ type: "mealTiming-edit", data: mt });
  };

  const saveEditMealTiming = () => {
    const updated = {
      ...settings,
      mealTimings: settings.mealTimings.map((p) => (p.id === mealTimingForm.id ? mealTimingForm : p)),
    };
    saveAllSettings(updated);
    setDialogTarget(null);
    toast.success("Meal timing saved.");
  };

  const deleteMealTiming = async (id: string, name: string) => {
    const confirmed = await dialog.confirm({
      title: "Remove Meal Timing",
      message: `Confirm deletion of ${name} timings?`,
      confirmLabel: "Delete Timing",
      variant: "destructive",
    });
    if (confirmed) {
      const updated = { ...settings, mealTimings: settings.mealTimings.filter((p) => p.id !== id) };
      saveAllSettings(updated);
      toast.success(`Meal timing '${name}' cleared.`);
    }
  };

  // Staff Roles & Permission checkboxes helper
  const availablePermissions: { scope: string; label: string }[] = [
    { scope: "read:operations", label: "View Shift Registers & Check-Ins" },
    { scope: "write:operations", label: "CRUD Building/Rooms/Beds & Staff Shifts" },
    { scope: "read:kitchen", label: "View Kitchen Meal Registers" },
    { scope: "write:kitchen", label: "CRUD Kitchen Headcounts & Plans" },
    { scope: "read:finance", label: "View Ledger, Invoices & Expenses" },
    { scope: "write:finance", label: "CRUD Rent Collections & Financials" },
    { scope: "manage:system", label: "Manage Core Settings & Templates" },
  ];

  const triggerAddStaffRole = () => {
    setStaffRoleForm({ id: "", roleName: "", permissions: [] });
    setDialogTarget({ type: "staffRole-add" });
  };

  const addStaffRole = () => {
    if (!staffRoleForm.roleName) return;
    const newRole: StaffRoleConfig = {
      ...staffRoleForm,
      id: `ROL-${Math.floor(Math.random() * 900) + 100}`,
    };
    const updated = { ...settings, staffRoles: [...settings.staffRoles, newRole] };
    saveAllSettings(updated);
    setDialogTarget(null);
    toast.success(`Staff role '${staffRoleForm.roleName}' configured.`);
  };

  const triggerEditStaffRole = (role: StaffRoleConfig) => {
    setStaffRoleForm({ ...role });
    setDialogTarget({ type: "staffRole-edit", data: role });
  };

  const saveEditStaffRole = () => {
    const updated = {
      ...settings,
      staffRoles: settings.staffRoles.map((r) => (r.id === staffRoleForm.id ? staffRoleForm : r)),
    };
    saveAllSettings(updated);
    setDialogTarget(null);
    toast.success(`Staff role permissions updated.`);
  };

  const togglePermissionInForm = (perm: string) => {
    setStaffRoleForm((prev) => {
      const isChecked = prev.permissions.includes(perm);
      return {
        ...prev,
        permissions: isChecked
          ? prev.permissions.filter((p) => p !== perm)
          : [...prev.permissions, perm],
      };
    });
  };

  const deleteStaffRole = async (id: string, name: string) => {
    const confirmed = await dialog.confirm({
      title: "Retire Staff Role",
      message: `Confirm deletion of role '${name}'? Staff members mapped to this role will require manual re-assignment.`,
      confirmLabel: "Delete Role",
      variant: "destructive",
    });
    if (confirmed) {
      const updated = { ...settings, staffRoles: settings.staffRoles.filter((r) => r.id !== id) };
      saveAllSettings(updated);
      toast.success(`Staff role '${name}' retired.`);
    }
  };

  // Expense Categories
  const addExpenseCategory = () => {
    if (!expenseInput) return;
    const updated = { ...settings, expenseCategories: [...settings.expenseCategories, expenseInput] };
    saveAllSettings(updated);
    setExpenseInput("");
    setDialogTarget(null);
    toast.success(`Expense Category '${expenseInput}' registered.`);
  };

  const deleteExpenseCategory = async (type: string) => {
    const confirmed = await dialog.confirm({
      title: "Remove Expense Category",
      message: `Confirm deletion of '${type}'? ledger items mapping will need to be reallocated.`,
      confirmLabel: "Delete Category",
      variant: "destructive",
    });
    if (confirmed) {
      const updated = { ...settings, expenseCategories: settings.expenseCategories.filter((t) => t !== type) };
      saveAllSettings(updated);
      toast.success(`Expense Category '${type}' removed.`);
    }
  };

  // Inventory Categories
  const addInventoryCategory = () => {
    if (!inventoryInput) return;
    const updated = { ...settings, inventoryCategories: [...settings.inventoryCategories, inventoryInput] };
    saveAllSettings(updated);
    setInventoryInput("");
    setDialogTarget(null);
    toast.success(`Inventory Category '${inventoryInput}' registered.`);
  };

  const deleteInventoryCategory = async (type: string) => {
    const confirmed = await dialog.confirm({
      title: "Remove Inventory Category",
      message: `Confirm deletion of '${type}'?`,
      confirmLabel: "Delete Category",
      variant: "destructive",
    });
    if (confirmed) {
      const updated = { ...settings, inventoryCategories: settings.inventoryCategories.filter((t) => t !== type) };
      saveAllSettings(updated);
      toast.success(`Inventory Category '${type}' removed.`);
    }
  };

  return (
    <div className="space-y-8 select-none">
      
      {/* Title greeting */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between space-y-4 md:space-y-0">
        <div>
          <h1 className="font-display font-bold text-3xl tracking-tight leading-none text-neutral-900 dark:text-white">
            System Configuration Engine
          </h1>
          <p className="text-sm text-muted-foreground mt-2">
            Central source of truth for business variables, templates, and operational preferences.
          </p>
        </div>
        
        {/* Search bar inside Settings */}
        <div className="relative w-full md:w-64">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground/60" />
          <Input
            placeholder="Search setting options..."
            value={settingsSearch}
            onChange={(e) => handleSearchChange(e.target.value)}
            className="pl-9 text-xs"
          />
        </div>
      </div>

      {/* Main Settings Split Frame Layout */}
      <div className="flex flex-col lg:flex-row gap-8 items-start">
        
        {/* Left Side Grouped Navigation (Sidebar tabs) */}
        <aside className="w-full lg:w-64 shrink-0 flex flex-row lg:flex-col overflow-x-auto lg:overflow-x-visible gap-1 pb-4 lg:pb-0 border-b lg:border-b-0 lg:border-r border-border/80 lg:pr-4">
          {[
            { id: "profile", label: "Hostel Profile", icon: Building2 },
            { id: "property", label: "Property & Beds", icon: Home },
            { id: "billing", label: "Billing & Rent", icon: DollarSign },
            { id: "kitchen", label: "Meal Roster", icon: Utensils },
            { id: "staff", label: "Staff Scopes", icon: Users },
            { id: "categories", label: "Categories", icon: Settings },
            { id: "templates", label: "Document Templates", icon: FileText },
            { id: "system", label: "Alerts & Prefs", icon: Globe },
          ].map((tab) => {
            const Icon = tab.icon;
            const isVisible = filteredTabs.includes(tab.id as SettingsTab);
            if (!isVisible) return null;

            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as SettingsTab)}
                className={`flex items-center space-x-2.5 rounded-lg px-3 py-2 text-xs font-semibold shrink-0 transition-colors cursor-pointer select-none text-left w-full ${
                  activeTab === tab.id
                    ? "bg-secondary text-primary border-l-2 border-primary rounded-l-none"
                    : "text-muted-foreground hover:bg-neutral-100 dark:hover:bg-neutral-800 hover:text-foreground"
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </aside>

        {/* Right Side Settings View Area Container */}
        <main className="flex-1 w-full min-h-[400px]">
          
          {/* TAB 1: HOSTEL PROFILE */}
          {activeTab === "profile" && (
            <Card className="border-border/60">
              <CardHeader>
                <CardTitle>Hostel Profile</CardTitle>
                <CardDescription>Setup operational details and tax registration numbers for Invoice printouts.</CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleSaveProfile} className="space-y-4 text-xs font-semibold">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="prof-name">Hostel Brand Name</Label>
                      <Input id="prof-name" value={settings.profile.name} onChange={(e) => setSettings(prev => ({ ...prev!, profile: { ...prev!.profile, name: e.target.value } }))} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="prof-owner">Owner Name</Label>
                      <Input id="prof-owner" value={settings.profile.owner} onChange={(e) => setSettings(prev => ({ ...prev!, profile: { ...prev!.profile, owner: e.target.value } }))} />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="prof-address">Property Address</Label>
                    <Input id="prof-address" value={settings.profile.address} onChange={(e) => setSettings(prev => ({ ...prev!, profile: { ...prev!.profile, address: e.target.value } }))} />
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="prof-email">Operations Email</Label>
                      <div className="relative">
                        <Mail className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground/55" />
                        <Input id="prof-email" type="email" className="pl-9" value={settings.profile.email} onChange={(e) => setSettings(prev => ({ ...prev!, profile: { ...prev!.profile, email: e.target.value } }))} />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="prof-contact">Contact No</Label>
                      <div className="relative">
                        <Phone className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground/55" />
                        <Input id="prof-contact" className="pl-9" value={settings.profile.contact} onChange={(e) => setSettings(prev => ({ ...prev!, profile: { ...prev!.profile, contact: e.target.value } }))} />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="prof-gst">GST Number (Optional)</Label>
                      <Input id="prof-gst" value={settings.profile.gst} onChange={(e) => setSettings(prev => ({ ...prev!, profile: { ...prev!.profile, gst: e.target.value } }))} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="prof-pan">PAN Number</Label>
                      <Input id="prof-pan" value={settings.profile.pan} onChange={(e) => setSettings(prev => ({ ...prev!, profile: { ...prev!.profile, pan: e.target.value } }))} />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="prof-timezone">Timezone</Label>
                      <Input id="prof-timezone" value={settings.profile.timezone} onChange={(e) => setSettings(prev => ({ ...prev!, profile: { ...prev!.profile, timezone: e.target.value } }))} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="prof-currency">Default Currency</Label>
                      <Input id="prof-currency" value={settings.profile.currency} onChange={(e) => setSettings(prev => ({ ...prev!, profile: { ...prev!.profile, currency: e.target.value } }))} />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="prof-hours">Business hours</Label>
                      <Input id="prof-hours" value={settings.profile.businessHours} onChange={(e) => setSettings(prev => ({ ...prev!, profile: { ...prev!.profile, businessHours: e.target.value } }))} />
                    </div>
                  </div>

                  <HasPermission permission="manage:system">
                    <div className="pt-4 border-t border-border/40 flex justify-end">
                      <Button type="submit" size="sm" className="space-x-1.5 shadow-sm">
                        <Save className="h-3.5 w-3.5" />
                        <span>Save Profile</span>
                      </Button>
                    </div>
                  </HasPermission>
                </form>
              </CardContent>
            </Card>
          )}

          {/* TAB 2: PROPERTY & BEDS */}
          {activeTab === "property" && (
            <div className="space-y-6">
              {/* Room categories panel */}
              <Card className="border-border/60">
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <div>
                    <CardTitle>Room Categories / Types</CardTitle>
                    <CardDescription>Setup sharing scopes selectable in Room allocations.</CardDescription>
                  </div>
                  <HasPermission permission="manage:system">
                    <Button size="sm" className="space-x-1.5 h-8" onClick={() => setDialogTarget({ type: "roomType-add" })}>
                      <Plus className="h-3.5 w-3.5" /> <span>Add Type</span>
                    </Button>
                  </HasPermission>
                </CardHeader>
                <CardContent className="space-y-2">
                  <div className="flex flex-wrap gap-2">
                    {settings.roomTypes.map((type) => (
                      <span key={type} className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-lg border border-border bg-neutral-50/50 dark:bg-neutral-900/10 text-xs font-semibold">
                        <span>{type}</span>
                        <HasPermission permission="manage:system">
                          <button onClick={() => deleteRoomType(type)} className="text-muted-foreground hover:text-destructive shrink-0 cursor-pointer ml-1.5">
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </HasPermission>
                      </span>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Bed categories panel */}
              <Card className="border-border/60">
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <div>
                    <CardTitle>Bed Categories / Orientations</CardTitle>
                    <CardDescription>Configure physical bunk positions or location tags.</CardDescription>
                  </div>
                  <HasPermission permission="manage:system">
                    <Button size="sm" className="space-x-1.5 h-8" onClick={() => setDialogTarget({ type: "bedType-add" })}>
                      <Plus className="h-3.5 w-3.5" /> <span>Add Position</span>
                    </Button>
                  </HasPermission>
                </CardHeader>
                <CardContent className="space-y-2">
                  <div className="flex flex-wrap gap-2">
                    {settings.bedTypes.map((type) => (
                      <span key={type} className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-lg border border-border bg-neutral-50/50 dark:bg-neutral-900/10 text-xs font-semibold">
                        <span>{type}</span>
                        <HasPermission permission="manage:system">
                          <button onClick={() => deleteBedType(type)} className="text-muted-foreground hover:text-destructive shrink-0 cursor-pointer ml-1.5">
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </HasPermission>
                      </span>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Student Lifecycle Stages Panel */}
              <Card className="border-border/60">
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <div>
                    <CardTitle>Resident Lifecycle Stages</CardTitle>
                    <CardDescription>Setup stages that Residents transition through.</CardDescription>
                  </div>
                  <HasPermission permission="manage:system">
                    <Button size="sm" className="space-x-1.5 h-8" onClick={() => setDialogTarget({ type: "studentStage-add" })}>
                      <Plus className="h-3.5 w-3.5" /> <span>Add Stage</span>
                    </Button>
                  </HasPermission>
                </CardHeader>
                <CardContent className="space-y-2">
                  <div className="flex flex-wrap gap-2">
                    {settings.studentStages.map((type) => (
                      <span key={type} className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-lg border border-border bg-neutral-50/50 dark:bg-neutral-900/10 text-xs font-semibold">
                        <span>{type}</span>
                        <HasPermission permission="manage:system">
                          <button onClick={() => deleteStudentStage(type)} className="text-muted-foreground hover:text-destructive shrink-0 cursor-pointer ml-1.5">
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </HasPermission>
                      </span>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* TAB 3: BILLING, SAAS SUBSCRIPTION & RENT */}
          {activeTab === "billing" && (
            <div className="space-y-6">
              {(() => {
                const org = organisationService.getActiveOrganisation(currentUser);
                const ent = entitlementService.evaluateOrganisation(org.id);
                const saasSub = saasSubscriptionService.getOrgSubscription(org.id);
                const saasPlans = saasPlanService.getPlans().filter((p) => p.isAvailable);
                const saasInvoices = saasSubscriptionService.getInvoices(org.id);

                return (
                  <Card className="border-border/60">
                    <CardHeader className="pb-3">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <CardTitle>Spiral Stay SaaS Subscription (Platform Account)</CardTitle>
                            <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border border-indigo-500/20">
                              Platform Software Billing
                            </span>
                          </div>
                          <CardDescription>
                            Plan: <strong>{ent.plan.name}</strong> ({ent.subscriptionStatus}) · Usage: {ent.currentProperties}/{ent.maxProperties} properties, {ent.currentStaff}/{ent.maxStaff} staff, {ent.currentUsers}/{ent.maxUsers} total users. Separate from resident rent collections.
                          </CardDescription>
                        </div>
                        {saasSub && (
                          <div className="flex items-center gap-2">
                            {saasSub.status === "cancelled" ? (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={cloudBusy}
                                onClick={async () => {
                                  setCloudBusy(true);
                                  try {
                                    await saasSubscriptionService.reactivateSubscription(org.id, actorName);
                                    setMatrixTick((t) => t + 1);
                                    toast.success("Subscription reactivated.");
                                  } catch (err) {
                                    toast.error(err instanceof Error ? err.message : "Unable to reactivate subscription.");
                                  } finally {
                                    setCloudBusy(false);
                                  }
                                }}
                              >
                                Reactivate Plan
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={cloudBusy}
                                onClick={async () => {
                                  setCloudBusy(true);
                                  try {
                                    await saasSubscriptionService.cancelSubscription(org.id, actorName);
                                    setMatrixTick((t) => t + 1);
                                    toast.info("Subscription scheduled for cancellation at period end.");
                                  } catch (err) {
                                    toast.error(err instanceof Error ? err.message : "Unable to cancel renewal.");
                                  } finally {
                                    setCloudBusy(false);
                                  }
                                }}
                              >
                                Cancel Renewal
                              </Button>
                            )}
                          </div>
                        )}
                      </div>
                    </CardHeader>
                    <CardContent className="space-y-4 text-xs">
                      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        {saasPlans.map((p) => {
                          const isCurrent = ent.plan.id === p.id;
                          return (
                            <div
                              key={p.id}
                              className={`p-3 rounded-xl border space-y-2 ${
                                isCurrent ? "border-primary bg-primary/5" : "border-border"
                              }`}
                            >
                              <div className="flex justify-between items-center font-bold">
                                <span>{p.name}</span>
                                <span className="font-mono">
                                  {p.monthlyPrice > 0 ? `₹${p.monthlyPrice}/mo` : `${p.trialDays}d Trial`}
                                </span>
                              </div>
                              <div className="text-[11px] text-muted-foreground">
                                {p.maxProperties} props · {p.maxStaff} staff · {p.maxUsers} users
                              </div>
                              <Button
                                size="sm"
                                variant={isCurrent ? "outline" : "default"}
                                disabled={isCurrent || !saasSub}
                                className="w-full h-8 text-[11px]"
                                onClick={async () => {
                                  try {
                                    if (cloudSyncService.isCloudEnabled() && p.monthlyPrice > 0) {
                                      const cloudOrder = await saasSubscriptionService.createCloudUpgradeOrder({
                                        organisationId: org.id,
                                        planId: p.id,
                                        billingInterval: "monthly",
                                        provider: "razorpay",
                                      });
                                      setMatrixTick((t) => t + 1);
                                      toast.info(
                                        `Cloud billing order ${cloudOrder.gatewayOrderId} (INR ${cloudOrder.amount}) created for invoice ${cloudOrder.invoiceId}. Plan activates automatically once gateway webhook verifies payment.`
                                      );
                                      return;
                                    }
                                    const res = await saasSubscriptionService.selectPlan(
                                      org.id,
                                      p.id,
                                      "monthly",
                                      actorName
                                    );
                                    setMatrixTick((t) => t + 1);
                                    if (res.pendingInvoice) {
                                      toast.info(
                                        `Invoice ${res.pendingInvoice.invoiceNumber} (₹${res.pendingInvoice.amount}) created. Complete verified payment to activate.`
                                      );
                                    } else {
                                      toast.success(`Switched plan to ${p.name}.`);
                                    }
                                  } catch (err) {
                                    toast.error(err instanceof Error ? err.message : "Plan switch failed.");
                                  }
                                }}
                              >
                                {isCurrent ? "Current Plan" : saasSub ? "Switch / Request Upgrade" : "Legacy Default Active"}
                              </Button>
                            </div>
                          );
                        })}
                      </div>

                      {saasInvoices.length > 0 && (
                        <div className="border-t border-border pt-3 space-y-1.5">
                          <div className="font-bold text-[11px] uppercase text-muted-foreground">
                            SaaS Subscription Invoices ({saasInvoices.length})
                          </div>
                          {saasInvoices.map((si) => (
                            <div key={si.id} className="flex justify-between items-center p-2 rounded-lg bg-muted/30">
                              <span>
                                <strong className="font-mono">{si.invoiceNumber}</strong> · {si.planName} ({si.billingInterval})
                              </span>
                              <span className="font-mono font-bold">
                                ₹{si.amount.toLocaleString()} · {si.status}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })()}

            <Card className="border-border/60">
              <CardHeader className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3">
                <div>
                  <CardTitle>Hostel Resident Billing Cycles &amp; Rent Plans</CardTitle>
                  <CardDescription>Resident deposits, grace periods &amp; due dates (also manageable directly inside Hostel Finance → Rent &amp; Invoices).</CardDescription>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-8 text-xs"
                    onClick={() => navigate("/dashboard/owner/finance?section=rent_invoices")}
                  >
                    Open Finance Workspace
                  </Button>
                  <HasPermission permission="manage:system">
                    <Button size="sm" className="space-x-1.5 h-8" onClick={triggerAddRentPlan}>
                      <Plus className="h-3.5 w-3.5" /> <span>New Plan</span>
                    </Button>
                  </HasPermission>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Plan Title</TableHead>
                      <TableHead>Cycle</TableHead>
                      <TableHead>Security Deposit</TableHead>
                      <TableHead>Due Date</TableHead>
                      <TableHead>Late Fee/Day</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {settings.rentPlans.map((plan) => (
                      <TableRow key={plan.id}>
                        <TableCell className="font-semibold text-neutral-900 dark:text-white">{plan.name}</TableCell>
                        <TableCell className="capitalize text-muted-foreground">{plan.cycle}</TableCell>
                        <TableCell className="font-mono">₹{plan.deposit}</TableCell>
                        <TableCell>Day {plan.dueDay} ({plan.gracePeriodDays}d grace)</TableCell>
                        <TableCell className="font-mono text-amber-600">₹{plan.lateFeeDaily}</TableCell>
                        <TableCell className="text-right">
                          <HasPermission permission="manage:system">
                            <div className="flex items-center justify-end space-x-1">
                              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => triggerEditRentPlan(plan)}>
                                <Edit3 className="h-3.5 w-3.5 text-muted-foreground" />
                              </Button>
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive" onClick={() => deleteRentPlan(plan.id, plan.name)}>
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </HasPermission>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
            </div>
          )}

          {/* TAB 4: MEAL ROSTER */}
          {activeTab === "kitchen" && (
            <Card className="border-border/60">
              <CardHeader className="flex flex-row items-center justify-between pb-3">
                <div>
                  <CardTitle>Kitchen Timings & Meals Roster</CardTitle>
                  <CardDescription>Setup active timings for Breakfast, Lunch, and Dinner registers.</CardDescription>
                </div>
                <HasPermission permission="manage:system">
                  <Button size="sm" className="space-x-1.5 h-8" onClick={triggerAddMealTiming}>
                    <Plus className="h-3.5 w-3.5" /> <span>Add Meal</span>
                  </Button>
                </HasPermission>
              </CardHeader>
              <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Meal Title</TableHead>
                      <TableHead>Start Time</TableHead>
                      <TableHead>End Time</TableHead>
                      <TableHead>Days Active</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {settings.mealTimings.map((mt) => (
                      <TableRow key={mt.id}>
                        <TableCell className="font-semibold text-neutral-900 dark:text-white">{mt.mealName}</TableCell>
                        <TableCell className="font-mono text-muted-foreground">{mt.startTime}</TableCell>
                        <TableCell className="font-mono text-muted-foreground">{mt.endTime}</TableCell>
                        <TableCell>{mt.applicableDays}</TableCell>
                        <TableCell className="text-right">
                          <HasPermission permission="manage:system">
                            <div className="flex items-center justify-end space-x-1">
                              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => triggerEditMealTiming(mt)}>
                                <Edit3 className="h-3.5 w-3.5 text-muted-foreground" />
                              </Button>
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive" onClick={() => deleteMealTiming(mt.id, mt.mealName)}>
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </HasPermission>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          )}

          {/* TAB 5: STAFF SCOPES */}
          {activeTab === "staff" && (
            <div className="space-y-6">
              <Card className="border-border/60">
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <div>
                    <CardTitle>Staff Onboarding & Multi-Device Invites</CardTitle>
                    <CardDescription>
                      Issue single-use invite codes for receptionists/wardens to link their devices to this hostel.
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-mono px-2.5 py-1 rounded-md bg-neutral-100 dark:bg-neutral-800 border border-border">
                      Hostel ID: <strong>{activeHostelId}</strong>
                    </span>
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 px-2"
                      onClick={() => {
                        void navigator.clipboard?.writeText(activeHostelId);
                        toast.info("Hostel ID copied.");
                      }}
                    >
                      <Copy className="h-3 w-3" />
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <HasPermission permission="manage:system">
                    <div className="flex flex-col sm:flex-row gap-2 items-end">
                      <div className="flex-1 w-full space-y-1">
                        <Label htmlFor="invite-email">Authorized Staff Email (Optional restriction)</Label>
                        <Input
                          id="invite-email"
                          type="email"
                          placeholder="receptionist@hostel.com (leave blank for any email)"
                          value={inviteEmail}
                          onChange={(e) => setInviteEmail(e.target.value)}
                        />
                      </div>
                      <Button size="sm" onClick={() => void handleCreateInvite()} isLoading={cloudBusy}>
                        <Plus className="h-3.5 w-3.5 mr-1.5" /> Generate Invite Code
                      </Button>
                    </div>
                  </HasPermission>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 pt-2">
                    <div className="border rounded-xl p-3 space-y-2">
                      <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Active & Past Invites ({invites.length})
                      </div>
                      {invites.length === 0 ? (
                        <p className="text-xs text-muted-foreground py-2">No staff invites created yet.</p>
                      ) : (
                        <div className="space-y-2 max-h-56 overflow-y-auto">
                          {invites.map((inv) => (
                            <div key={inv.id} className="flex items-center justify-between p-2 rounded-lg bg-neutral-50 dark:bg-neutral-900/20 border border-border/50 text-xs">
                              <div>
                                <div className="font-mono font-bold text-primary">{inv.id}</div>
                                <div className="text-[11px] text-muted-foreground">
                                  {inv.email || "Any staff email"} • <span className="uppercase font-semibold">{inv.status}</span>
                                </div>
                              </div>
                              <div className="flex items-center gap-1">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  className="h-7 px-2"
                                  onClick={() => {
                                    void navigator.clipboard?.writeText(`Hostel ID: ${activeHostelId}\nInvite Code: ${inv.id}`);
                                    toast.info("Invite details copied.");
                                  }}
                                >
                                  <Copy className="h-3 w-3" />
                                </Button>
                                {inv.status === "active" && (
                                  <Button
                                    size="sm"
                                    variant="ghost"
                                    className="h-7 text-destructive px-2"
                                    onClick={() => void handleRevokeInvite(inv.id)}
                                  >
                                    Revoke
                                  </Button>
                                )}
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    <div className="border rounded-xl p-3 space-y-2">
                      <div className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
                        Team Login Accounts ({staffMembers.length})
                      </div>
                      {staffMembers.length === 0 ? (
                        <p className="text-xs text-muted-foreground py-2">Only current operator loaded.</p>
                      ) : (
                        <div className="space-y-2 max-h-56 overflow-y-auto">
                          {staffMembers.map((member) => (
                            <div key={member.uid} className="flex items-center justify-between p-2 rounded-lg bg-neutral-50 dark:bg-neutral-900/20 border border-border/50 text-xs">
                              <div>
                                <div className="font-semibold">{member.displayName || member.email}</div>
                                <div className="text-[11px] text-muted-foreground">
                                  {member.email} • {member.role} • {member.status || "active"}
                                </div>
                              </div>
                              {member.uid !== currentUser?.uid && (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 text-[11px]"
                                  onClick={() => void handleToggleMemberStatus(member)}
                                >
                                  {member.status === "disabled" ? "Enable" : "Disable"}
                                </Button>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>

              <Card className="border-border/60">
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <div>
                    <CardTitle>Staff Roles & Permission Matrix</CardTitle>
                    <CardDescription>Provision custom roles mapping them to workspace permissions.</CardDescription>
                  </div>
                  <HasPermission permission="manage:system">
                    <Button size="sm" className="space-x-1.5 h-8" onClick={triggerAddStaffRole}>
                      <Plus className="h-3.5 w-3.5" /> <span>Add Role</span>
                    </Button>
                  </HasPermission>
                </CardHeader>
                <CardContent className="p-0">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Role Title</TableHead>
                      <TableHead>Granted Permission Scopes</TableHead>
                      <TableHead className="text-right">Actions</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {settings.staffRoles.map((role) => (
                      <TableRow key={role.id}>
                        <TableCell className="font-semibold text-neutral-900 dark:text-white shrink-0">{role.roleName}</TableCell>
                        <TableCell>
                          <div className="flex flex-wrap gap-1 max-w-sm sm:max-w-md md:max-w-lg">
                            {role.permissions.map((p) => (
                              <span key={p} className="inline-flex items-center px-1.5 py-0.5 rounded bg-neutral-100 dark:bg-neutral-800 text-[10px] font-mono font-medium text-muted-foreground uppercase border border-border/40">
                                {p}
                              </span>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <HasPermission permission="manage:system">
                            <div className="flex items-center justify-end space-x-1">
                              <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => triggerEditStaffRole(role)}>
                                <Edit3 className="h-3.5 w-3.5 text-muted-foreground" />
                              </Button>
                              <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive" onClick={() => deleteStaffRole(role.id, role.roleName)}>
                                <Trash2 className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </HasPermission>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>

              <Card className="border-border/60">
                <CardHeader className="pb-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <CardTitle className="flex items-center gap-2">
                        <ShieldCheck className="h-4 w-4 text-primary" />
                        <span>SaaS Role Matrix Settings (All 8 Roles)</span>
                      </CardTitle>
                      <CardDescription>
                        System-protected permissions ({SYSTEM_PROTECTED_PERMISSIONS.join(", ")}) are locked by backend RBAC rules. Configurable operational permissions can be tuned for managers, accountants, receptionists, and staff.
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="p-0 overflow-x-auto">
                  {void matrixTick}
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="text-xs">Role</TableHead>
                        <TableHead className="text-xs">System-Protected (Locked)</TableHead>
                        <TableHead className="text-xs">Configurable Operational Scopes</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {ALL_CANONICAL_ROLES.map((roleKey) => {
                        const effective = roleMatrixService.getEffectivePermissions(roleKey);
                        const actorCanon = normalizeCanonicalRole(currentUser?.role || "staff");
                        const isRoleLocked =
                          roleKey === "super_admin" ||
                          roleKey === "org_owner" ||
                          roleKey === "tenant" ||
                          roleKey === actorCanon;
                        const canManageMatrix = ["super_admin", "org_owner", "org_admin"].includes(actorCanon);

                        return (
                          <TableRow key={roleKey}>
                            <TableCell className="text-xs font-bold whitespace-nowrap align-top">
                              <span className="font-mono">{roleKey}</span>
                              {isRoleLocked && (
                                <span className="block text-[10px] font-medium text-amber-600 mt-0.5">
                                  Protected Role
                                </span>
                              )}
                            </TableCell>
                            <TableCell className="align-top">
                              <div className="flex flex-wrap gap-1 max-w-xs">
                                {SYSTEM_PROTECTED_PERMISSIONS.map((perm) => {
                                  const has = effective.includes(perm);
                                  return (
                                    <span
                                      key={perm}
                                      className={`px-1.5 py-0.5 rounded text-[10px] font-mono border ${
                                        has
                                          ? "bg-amber-500/15 text-amber-700 border-amber-500/30 font-semibold"
                                          : "bg-muted/40 text-muted-foreground/50 border-border/30 line-through"
                                      }`}
                                    >
                                      {perm}
                                    </span>
                                  );
                                })}
                              </div>
                            </TableCell>
                            <TableCell className="align-top">
                              <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-[11px]">
                                {CONFIGURABLE_PERMISSIONS.map((perm) => {
                                  const checked = effective.includes(perm);
                                  return (
                                    <label
                                      key={perm}
                                      className={`flex items-center gap-1.5 px-2 py-1 rounded border ${
                                        checked
                                          ? "border-primary/40 bg-primary/5 font-semibold text-foreground"
                                          : "border-border/50 text-muted-foreground"
                                      } ${isRoleLocked || !canManageMatrix ? "opacity-70 cursor-not-allowed" : "cursor-pointer"}`}
                                    >
                                      <input
                                        type="checkbox"
                                        disabled={isRoleLocked || !canManageMatrix}
                                        checked={checked}
                                        onChange={(e) =>
                                          void handleToggleRoleMatrixPermission(roleKey, perm, e.target.checked)
                                        }
                                      />
                                      <span className="font-mono text-[10px]">{perm}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </CardContent>
              </Card>
            </div>
          )}

          {/* TAB 6: CATEGORIES */}
          {activeTab === "categories" && (
            <div className="space-y-6">
              {/* Expense category configuration */}
              <Card className="border-border/60">
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <div>
                    <CardTitle>Ledger Expense Categories</CardTitle>
                    <CardDescription>Define custom expense categories selectable in ledger calculations.</CardDescription>
                  </div>
                  <HasPermission permission="manage:system">
                    <Button size="sm" className="space-x-1.5 h-8" onClick={() => setDialogTarget({ type: "expense-add" })}>
                      <Plus className="h-3.5 w-3.5" /> <span>Add Category</span>
                    </Button>
                  </HasPermission>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-2">
                    {settings.expenseCategories.map((type) => (
                      <span key={type} className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-lg border border-border bg-neutral-50/50 dark:bg-neutral-900/10 text-xs font-semibold">
                        <span>{type}</span>
                        <HasPermission permission="manage:system">
                          <button onClick={() => deleteExpenseCategory(type)} className="text-muted-foreground hover:text-destructive shrink-0 cursor-pointer ml-1.5">
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </HasPermission>
                      </span>
                    ))}
                  </div>
                </CardContent>
              </Card>

              {/* Inventory category configuration */}
              <Card className="border-border/60">
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <div>
                    <CardTitle>Asset Inventory Categories</CardTitle>
                    <CardDescription>Setup category codes matching kitchen, safety, or office equipment assets.</CardDescription>
                  </div>
                  <HasPermission permission="manage:system">
                    <Button size="sm" className="space-x-1.5 h-8" onClick={() => setDialogTarget({ type: "inventory-add" })}>
                      <Plus className="h-3.5 w-3.5" /> <span>Add Category</span>
                    </Button>
                  </HasPermission>
                </CardHeader>
                <CardContent>
                  <div className="flex flex-wrap gap-2">
                    {settings.inventoryCategories.map((type) => (
                      <span key={type} className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-lg border border-border bg-neutral-50/50 dark:bg-neutral-900/10 text-xs font-semibold">
                        <span>{type}</span>
                        <HasPermission permission="manage:system">
                          <button onClick={() => deleteInventoryCategory(type)} className="text-muted-foreground hover:text-destructive shrink-0 cursor-pointer ml-1.5">
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </HasPermission>
                      </span>
                    ))}
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* TAB 7: DOCUMENT TEMPLATES */}
          {activeTab === "templates" && (
            <div className="space-y-6">
              {settings.templates.map((tpl, index) => (
                <Card key={tpl.id} className="border-border/60">
                  <CardHeader>
                    <CardTitle>{tpl.name}</CardTitle>
                    <CardDescription>Edit raw layout template using system markdown placeholders.</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <TextArea
                      className="font-mono text-xs min-h-[140px] leading-relaxed"
                      value={tpl.content}
                      onChange={(e) => {
                        const nextTemplates = [...settings.templates];
                        nextTemplates[index].content = e.target.value;
                        saveAllSettings({ ...settings, templates: nextTemplates });
                      }}
                    />
                    <div className="flex justify-between items-center text-[10px] text-muted-foreground select-none pt-2 border-t">
                      <span>Available hooks: <span className="font-mono text-primary font-bold">{"{{resident_name}}"}, {"{{room_number}}"}, {"{{deposit}}"}</span></span>
                      <HasPermission permission="manage:system">
                        <Button size="sm" className="h-7 text-[10px]" onClick={() => toast.success(`${tpl.name} cached memory updated.`)}>
                          Save Template
                        </Button>
                      </HasPermission>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}

          {/* TAB 8: ALERTS & PREFERENCES */}
          {activeTab === "system" && (
            <div className="space-y-6">
              {/* Cloud Sync, Migration & Backup Card */}
              <Card className="border-border/60">
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <Cloud className="h-4 w-4 text-primary" />
                      <span>Cloud Sync, Migration & Backup Vault</span>
                    </CardTitle>
                    <CardDescription>
                      Manage Firestore synchronization, migrate browser data safely, or export/restore full JSON snapshots.
                    </CardDescription>
                  </div>
                  <Button size="sm" variant="outline" className="h-8" onClick={() => void refreshCloudPanels()}>
                    <RefreshCw className="h-3.5 w-3.5 mr-1.5" /> Refresh
                  </Button>
                </CardHeader>
                <CardContent className="space-y-4 text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3 rounded-lg border bg-neutral-50/40 dark:bg-neutral-900/20">
                      <div className="text-[10px] text-muted-foreground uppercase font-bold">Backend Mode</div>
                      <div className="font-semibold mt-0.5 uppercase">{syncStatus.mode}</div>
                    </div>
                    <div className="p-3 rounded-lg border bg-neutral-50/40 dark:bg-neutral-900/20">
                      <div className="text-[10px] text-muted-foreground uppercase font-bold">Sync State</div>
                      <div className="font-semibold mt-0.5 uppercase">{syncStatus.syncState}</div>
                    </div>
                    <div className="p-3 rounded-lg border bg-neutral-50/40 dark:bg-neutral-900/20">
                      <div className="text-[10px] text-muted-foreground uppercase font-bold">Local Records</div>
                      <div className="font-semibold mt-0.5">{migrationService.getLocalRecordCount()}</div>
                    </div>
                    <div className="p-3 rounded-lg border bg-neutral-50/40 dark:bg-neutral-900/20">
                      <div className="text-[10px] text-muted-foreground uppercase font-bold">Active Listeners</div>
                      <div className="font-semibold mt-0.5">{syncStatus.activeListeners}</div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button size="sm" variant="outline" disabled={cloudBusy} onClick={() => void handleExportBackup()}>
                      <Download className="h-3.5 w-3.5 mr-1.5" /> Export Full JSON Backup
                    </Button>
                    {backupService.getRestoreCheckpoint(activeHostelId)?.status === "failed" && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => {
                          if (backupService.rollbackLastRestore()) {
                            toast.info("Rolled back local browser state to pre-restore snapshot.");
                            void refreshCloudPanels();
                          }
                        }}
                      >
                        Rollback Failed Restore
                      </Button>
                    )}
                    <HasPermission permission="manage:system">
                      <label className="inline-flex items-center h-8 px-3 rounded-md border border-border bg-background text-xs font-semibold cursor-pointer hover:bg-neutral-50">
                        <Upload className="h-3.5 w-3.5 mr-1.5" /> Restore JSON Backup
                        <input
                          type="file"
                          accept=".json,application/json"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleImportBackup(f);
                            e.target.value = "";
                          }}
                        />
                      </label>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={cloudBusy}
                        onClick={() => void handleRunMigration("merge")}
                      >
                        <ShieldCheck className="h-3.5 w-3.5 mr-1.5" /> Merge Local Records to Cloud
                      </Button>
                    </HasPermission>
                  </div>
                </CardContent>
              </Card>

              {/* Native Mobile App & Push Notifications Card */}
              <Card className="border-border/60">
                <CardHeader className="flex flex-row items-center justify-between pb-3">
                  <div>
                    <CardTitle className="flex items-center gap-2">
                      <Smartphone className="h-4 w-4 text-primary" />
                      <span>Mobile App &amp; Push Notifications</span>
                    </CardTitle>
                    <CardDescription>
                      Capacitor native runtime status and Firebase Cloud Messaging (FCM) device token registration.
                    </CardDescription>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4 text-xs">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="p-3 rounded-lg border bg-neutral-50/40 dark:bg-neutral-900/20">
                      <div className="text-[10px] text-muted-foreground uppercase font-bold">Platform</div>
                      <div className="font-semibold mt-0.5 uppercase">{pushStatus.platform}</div>
                    </div>
                    <div className="p-3 rounded-lg border bg-neutral-50/40 dark:bg-neutral-900/20">
                      <div className="text-[10px] text-muted-foreground uppercase font-bold">Connectivity</div>
                      <div className="font-semibold mt-0.5">{isOnline ? "Online" : "Offline"}</div>
                    </div>
                    <div className="p-3 rounded-lg border bg-neutral-50/40 dark:bg-neutral-900/20">
                      <div className="text-[10px] text-muted-foreground uppercase font-bold">Push Permission</div>
                      <div className="font-semibold mt-0.5 uppercase">{pushStatus.permission}</div>
                    </div>
                    <div className="p-3 rounded-lg border bg-neutral-50/40 dark:bg-neutral-900/20">
                      <div className="text-[10px] text-muted-foreground uppercase font-bold">FCM Token</div>
                      <div className="font-semibold mt-0.5 font-mono truncate">
                        {pushStatus.tokenRegistered ? pushStatus.tokenPreview || "Registered" : "Not Registered"}
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-muted-foreground">
                      {isNativePlatform()
                        ? "Device tokens are stored under your account profile and removed automatically on sign out."
                        : "Running in web browser mode. Native FCM push registration activates inside the Android/iOS apps."}
                    </span>
                    {isNativePlatform() && currentUser?.uid && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={cloudBusy}
                        onClick={async () => {
                          setCloudBusy(true);
                          try {
                            const res = await pushNotificationService.registerDeviceForUser({
                              uid: currentUser.uid,
                              hostelId: currentUser.hostelId,
                              organisationId: currentUser.organisationId,
                            });
                            const latest = await pushNotificationService.getStatus();
                            setPushStatus(latest);
                            if (res.registered) {
                              toast.success("Device registered for push notifications.");
                            } else if (res.error) {
                              toast.warning(res.error);
                            } else {
                              toast.warning(`Push permission is ${res.permission}.`);
                            }
                          } catch (err: unknown) {
                            toast.error(err instanceof Error ? err.message : "Push registration failed.");
                          } finally {
                            setCloudBusy(false);
                          }
                        }}
                      >
                        <BellRing className="h-3.5 w-3.5 mr-1.5" /> Register Device for Push
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>

              {/* Audit Trail Viewer */}
              <Card className="border-border/60">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <History className="h-4 w-4 text-primary" />
                    <span>Financial & Admin Audit Log ({auditLogs.length})</span>
                  </CardTitle>
                  <CardDescription>Immutable server-synced history of sensitive financial, document, and access changes.</CardDescription>
                </CardHeader>
                <CardContent>
                  {auditLogs.length === 0 ? (
                    <p className="text-xs text-muted-foreground">No audit entries recorded yet.</p>
                  ) : (
                    <div className="max-h-60 overflow-y-auto divide-y border rounded-xl">
                      {auditLogs.slice(0, 25).map((entry) => (
                        <div key={entry.id} className="p-2.5 text-xs flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1">
                          <div>
                            <span className="font-bold text-primary mr-2">{entry.action}</span>
                            <span className="text-foreground">{entry.summary}</span>
                          </div>
                          <span className="text-[11px] font-mono text-muted-foreground shrink-0">
                            {entry.actorName} • {new Date(entry.timestamp).toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>

              {/* Preferences Card */}
              <Card className="border-border/60">
                <CardHeader>
                  <CardTitle>System Preferences</CardTitle>
                  <CardDescription>Setup default formats for date, language, and automated backups.</CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs font-semibold">
                    <div className="space-y-1.5">
                      <Label htmlFor="pref-date">Date Format</Label>
                      <select value={settings.preferences.dateFormat} onChange={(e) => saveAllSettings({ ...settings, preferences: { ...settings.preferences, dateFormat: e.target.value } })} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
                        <option value="DD/MM/YYYY">DD/MM/YYYY (e.g. 16/07/2026)</option>
                        <option value="YYYY-MM-DD">YYYY-MM-DD (e.g. 2026-07-16)</option>
                        <option value="MM-DD-YYYY">MM-DD-YYYY</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="pref-time">Time Format</Label>
                      <select value={settings.preferences.timeFormat} onChange={(e) => saveAllSettings({ ...settings, preferences: { ...settings.preferences, timeFormat: e.target.value as "12h" | "24h" } })} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
                        <option value="12h">12-Hour format (e.g. 10:00 PM)</option>
                        <option value="24h">24-Hour format (e.g. 22:00)</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="pref-lang">Primary Language</Label>
                      <select value={settings.preferences.language} onChange={(e) => saveAllSettings({ ...settings, preferences: { ...settings.preferences, language: e.target.value } })} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
                        <option value="en">English (United States)</option>
                        <option value="es">Español (future-ready)</option>
                        <option value="hi">हिन्दी (India)</option>
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="pref-backup">Database Backup frequency</Label>
                      <select value={settings.preferences.backupFrequency} onChange={(e) => saveAllSettings({ ...settings, preferences: { ...settings.preferences, backupFrequency: e.target.value as "daily" | "weekly" | "monthly" | "none" } })} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
                        <option value="daily">Daily Automated Sync</option>
                        <option value="weekly">Weekly Automated Sync</option>
                        <option value="monthly">Monthly Automated Sync</option>
                        <option value="none">Disabled</option>
                      </select>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Notification Rules */}
              <Card className="border-border/60">
                <CardHeader>
                  <CardTitle>Notification reminder limits</CardTitle>
                  <CardDescription>Toggle trigger hooks for WhatsApp alerts and reminder rules.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {settings.notificationRules.map((rule, idx) => (
                    <div key={rule.id} className="flex items-center justify-between p-3.5 border rounded-xl bg-neutral-50/50 dark:bg-neutral-900/10 text-xs">
                      <div>
                        <span className="font-semibold block">{rule.triggerEvent}</span>
                        {rule.daysBefore && (
                          <span className="text-[10px] text-muted-foreground mt-0.5 block">Triggered {rule.daysBefore} days prior to target dates.</span>
                        )}
                      </div>
                      
                      <div className="flex items-center space-x-4">
                        <label className="flex items-center space-x-1.5 cursor-pointer">
                          <Switch
                            checked={rule.channels.email}
                            onCheckedChange={(checked) => {
                              const nextRules = [...settings.notificationRules];
                              nextRules[idx].channels.email = checked;
                              saveAllSettings({ ...settings, notificationRules: nextRules });
                              toast.info(`${rule.triggerEvent} Email triggers updated.`);
                            }}
                          />
                          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">Email</span>
                        </label>

                        <label className="flex items-center space-x-1.5 cursor-pointer">
                          <Switch
                            checked={rule.channels.whatsapp}
                            onCheckedChange={(checked) => {
                              const nextRules = [...settings.notificationRules];
                              nextRules[idx].channels.whatsapp = checked;
                              saveAllSettings({ ...settings, notificationRules: nextRules });
                              toast.info(`${rule.triggerEvent} WhatsApp triggers updated.`);
                            }}
                          />
                          <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">WhatsApp</span>
                        </label>
                      </div>
                    </div>
                  ))}
                </CardContent>
              </Card>
            </div>
          )}

        </main>
      </div>

      {/* CRUD DIALOGS SECTION */}

      {/* Room Type Add Dialog */}
      <Dialog isOpen={dialogTarget?.type === "roomType-add"} onClose={() => setDialogTarget(null)}>
        <DialogHeader>
          <DialogTitle>Add Room Category</DialogTitle>
          <DialogDescription>Define a new room capacity descriptor.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="add-rt-name">Category Title</Label>
            <Input id="add-rt-name" placeholder="Executive Suite" value={roomTypeInput} onChange={(e) => setRoomTypeInput(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setDialogTarget(null)}>Cancel</Button>
          <Button size="sm" onClick={addRoomType}>Save Category</Button>
        </DialogFooter>
      </Dialog>

      {/* Bed Type Add Dialog */}
      <Dialog isOpen={dialogTarget?.type === "bedType-add"} onClose={() => setDialogTarget(null)}>
        <DialogHeader>
          <DialogTitle>Add Bed Orientation</DialogTitle>
          <DialogDescription>Define a new physical bed identifier.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="add-bt-name">Bed Tag</Label>
            <Input id="add-bt-name" placeholder="Window Side Corner" value={bedTypeInput} onChange={(e) => setBedTypeInput(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setDialogTarget(null)}>Cancel</Button>
          <Button size="sm" onClick={addBedType}>Save Position</Button>
        </DialogFooter>
      </Dialog>

      {/* Rent Plan Add/Edit Dialog */}
      <Dialog isOpen={dialogTarget?.type === "rentPlan-add" || dialogTarget?.type === "rentPlan-edit"} onClose={() => setDialogTarget(null)}>
        <DialogHeader>
          <DialogTitle>{dialogTarget?.type === "rentPlan-add" ? "Create Rent Plan" : "Edit Rent Plan"}</DialogTitle>
          <DialogDescription>Configure parameters for automated collections.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="rp-name">Plan Title</Label>
            <Input id="rp-name" placeholder="Semester Roster Plan" value={rentPlanForm.name} onChange={(e) => setRentPlanForm(prev => ({ ...prev, name: e.target.value }))} />
          </div>
          
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="rp-cycle">Cycle Schedule</Label>
              <select value={rentPlanForm.cycle} onChange={(e) => setRentPlanForm(prev => ({ ...prev, cycle: e.target.value as RentPlan["cycle"] }))} className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring">
                <option value="monthly">Monthly</option>
                <option value="quarterly">Quarterly</option>
                <option value="semester">Semester</option>
                <option value="custom">Custom</option>
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rp-dueDay">Monthly Due Date</Label>
              <Input id="rp-dueDay" type="number" placeholder="5" value={rentPlanForm.dueDay} onChange={(e) => setRentPlanForm(prev => ({ ...prev, dueDay: Number(e.target.value) }))} />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="rp-deposit">Default Deposit (₹)</Label>
              <Input id="rp-deposit" type="number" placeholder="10000" value={rentPlanForm.deposit} onChange={(e) => setRentPlanForm(prev => ({ ...prev, deposit: Number(e.target.value) }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rp-grace">Grace Period (Days)</Label>
              <Input id="rp-grace" type="number" placeholder="3" value={rentPlanForm.gracePeriodDays} onChange={(e) => setRentPlanForm(prev => ({ ...prev, gracePeriodDays: Number(e.target.value) }))} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="rp-late">Daily Late Fee penalty (₹)</Label>
            <Input id="rp-late" type="number" placeholder="100" value={rentPlanForm.lateFeeDaily} onChange={(e) => setRentPlanForm(prev => ({ ...prev, lateFeeDaily: Number(e.target.value) }))} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setDialogTarget(null)}>Cancel</Button>
          <Button size="sm" onClick={dialogTarget?.type === "rentPlan-add" ? addRentPlan : saveEditRentPlan}>
            {dialogTarget?.type === "rentPlan-add" ? "Configure Plan" : "Save Changes"}
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Meal Timing Add/Edit Dialog */}
      <Dialog isOpen={dialogTarget?.type === "mealTiming-add" || dialogTarget?.type === "mealTiming-edit"} onClose={() => setDialogTarget(null)}>
        <DialogHeader>
          <DialogTitle>{dialogTarget?.type === "mealTiming-add" ? "Add Meal Plan" : "Edit Meal Plan"}</DialogTitle>
          <DialogDescription>Setup schedules for the kitchen module.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="mt-name">Meal Title</Label>
            <Input id="mt-name" placeholder="Evening Tea" value={mealTimingForm.mealName} onChange={(e) => setMealTimingForm(prev => ({ ...prev, mealName: e.target.value }))} />
          </div>
          
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="mt-start">Start Time</Label>
              <Input id="mt-start" type="time" value={mealTimingForm.startTime} onChange={(e) => setMealTimingForm(prev => ({ ...prev, startTime: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="mt-end">End Time</Label>
              <Input id="mt-end" type="time" value={mealTimingForm.endTime} onChange={(e) => setMealTimingForm(prev => ({ ...prev, endTime: e.target.value }))} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="mt-days">Applicable Days</Label>
            <Input id="mt-days" placeholder="All Days / Weekends Only" value={mealTimingForm.applicableDays} onChange={(e) => setMealTimingForm(prev => ({ ...prev, applicableDays: e.target.value }))} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setDialogTarget(null)}>Cancel</Button>
          <Button size="sm" onClick={dialogTarget?.type === "mealTiming-add" ? addMealTiming : saveEditMealTiming}>
            {dialogTarget?.type === "mealTiming-add" ? "Save Meal" : "Save Changes"}
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Staff Role Add/Edit Dialog */}
      <Dialog isOpen={dialogTarget?.type === "staffRole-add" || dialogTarget?.type === "staffRole-edit"} onClose={() => setDialogTarget(null)}>
        <DialogHeader>
          <DialogTitle>{dialogTarget?.type === "staffRole-add" ? "Create Staff Role" : "Edit Staff Role"}</DialogTitle>
          <DialogDescription>Define staff descriptions and grant scopes.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="role-name">Role Name</Label>
            <Input id="role-name" placeholder="Assistant Cook" value={staffRoleForm.roleName} onChange={(e) => setStaffRoleForm(prev => ({ ...prev, roleName: e.target.value }))} />
          </div>

          <div className="space-y-2">
            <Label>Permission Scopes Matrix</Label>
            <div className="space-y-1.5 border border-border/60 rounded-xl p-3 bg-neutral-50/20 dark:bg-neutral-900/10 max-h-48 overflow-y-auto">
              {availablePermissions.map((perm) => {
                const isChecked = staffRoleForm.permissions.includes(perm.scope);
                return (
                  <label key={perm.scope} className="flex items-start space-x-2.5 py-1.5 first:pt-0 last:pb-0 cursor-pointer select-none text-[11px] font-semibold text-neutral-800 dark:text-neutral-200">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => togglePermissionInForm(perm.scope)}
                      className="rounded border-border text-primary focus:ring-primary h-4 w-4 shrink-0 mt-0.5"
                    />
                    <div className="flex flex-col">
                      <span>{perm.label}</span>
                      <span className="text-[9px] text-muted-foreground font-mono uppercase mt-0.5">{perm.scope}</span>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setDialogTarget(null)}>Cancel</Button>
          <Button size="sm" onClick={dialogTarget?.type === "staffRole-add" ? addStaffRole : saveEditStaffRole}>
            {dialogTarget?.type === "staffRole-add" ? "Configure Role" : "Save Changes"}
          </Button>
        </DialogFooter>
      </Dialog>

      {/* Expense Category Add Dialog */}
      <Dialog isOpen={dialogTarget?.type === "expense-add"} onClose={() => setDialogTarget(null)}>
        <DialogHeader>
          <DialogTitle>Add Expense Category</DialogTitle>
          <DialogDescription>Define a ledger catalog category.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="add-ex-name">Category Title</Label>
            <Input id="add-ex-name" placeholder="Commercial Gas cylinders" value={expenseInput} onChange={(e) => setExpenseInput(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setDialogTarget(null)}>Cancel</Button>
          <Button size="sm" onClick={addExpenseCategory}>Save Category</Button>
        </DialogFooter>
      </Dialog>

      {/* Inventory Category Add Dialog */}
      <Dialog isOpen={dialogTarget?.type === "inventory-add"} onClose={() => setDialogTarget(null)}>
        <DialogHeader>
          <DialogTitle>Add Inventory Category</DialogTitle>
          <DialogDescription>Setup a category for asset audits.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="add-in-name">Category Title</Label>
            <Input id="add-in-name" placeholder="Cleaning Liquors" value={inventoryInput} onChange={(e) => setInventoryInput(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setDialogTarget(null)}>Cancel</Button>
          <Button size="sm" onClick={addInventoryCategory}>Save Category</Button>
        </DialogFooter>
      </Dialog>

      {/* Student Stage Add Dialog */}
      <Dialog isOpen={dialogTarget?.type === "studentStage-add"} onClose={() => setDialogTarget(null)}>
        <DialogHeader>
          <DialogTitle>Add Resident Lifecycle Stage</DialogTitle>
          <DialogDescription>Define a new operational stage for resident directories.</DialogDescription>
        </DialogHeader>
        <div className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <Label htmlFor="add-stg-name">Stage Title</Label>
            <Input id="add-stg-name" placeholder="Notice Period" value={studentStageInput} onChange={(e) => setStudentStageInput(e.target.value)} />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" size="sm" onClick={() => setDialogTarget(null)}>Cancel</Button>
          <Button size="sm" onClick={addStudentStage}>Save Stage</Button>
        </DialogFooter>
      </Dialog>

    </div>
  );
};
