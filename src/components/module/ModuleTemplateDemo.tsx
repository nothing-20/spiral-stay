import React, { useState } from "react";
import { useModuleData } from "../../hooks/useModuleData";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as zod from "zod";
import { ModuleLayout } from "./ModuleLayout";
import { Table, TableHeader, TableBody, TableHead, TableRow, TableCell } from "../ui/Table";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Label } from "../ui/Label";
import { Sheet, SheetHeader, SheetTitle, SheetDescription, SheetFooter } from "../ui/Sheet";
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "../ui/Dialog";
import { Switch } from "../ui/Switch";
import { EmptyState } from "../ui/EmptyState";
import { HasPermission } from "../HasPermission";
import { 
  Users, 
  Search, 
  SlidersHorizontal, 
  Plus, 
  Trash2, 
  Eye, 
  Edit3, 
  UserCheck, 
  ChevronLeft, 
  ChevronRight,
  ShieldCheck
} from "lucide-react";

// Shift Schema Validation
const shiftSchema = zod.object({
  name: zod.string().min(2, "Staff name must be at least 2 characters"),
  role: zod.string().min(2, "Operational role is required"),
  shift: zod.enum(["Day", "Night"]),
  status: zod.enum(["active", "inactive"]),
});

type ShiftFormValues = zod.infer<typeof shiftSchema>;

interface StaffShift {
  id: string;
  name: string;
  role: string;
  shift: "Day" | "Night";
  status: "active" | "inactive";
}

const initialShifts: StaffShift[] = [
  { id: "S-101", name: "Abhishek Roy", role: "Security Warden", shift: "Night", status: "active" },
  { id: "S-102", name: "Geetha Krishna", role: "General Operations Manager", shift: "Day", status: "active" },
  { id: "S-103", name: "Rahul Sen", role: "Kitchen Supervisor", shift: "Day", status: "active" },
  { id: "S-104", name: "Sneha Nair", role: "Guest Relations Desk", shift: "Night", status: "inactive" },
  { id: "S-105", name: "Vikram Seth", role: "Night Duty Guard", shift: "Night", status: "active" },
  { id: "S-106", name: "Meera Nair", role: "Accounts Lead", shift: "Day", status: "active" },
];

export const ModuleTemplateDemo: React.FC = () => {
  // Filters and search evaluator
  const filterFn = (item: StaffShift, query: string, filters: any) => {
    const matchesSearch = item.name.toLowerCase().includes(query.toLowerCase()) || 
                          item.role.toLowerCase().includes(query.toLowerCase());
    
    const matchesShift = !filters.shift || item.shift === filters.shift;
    const matchesStatus = !filters.status || item.status === filters.status;

    return matchesSearch && matchesShift && matchesStatus;
  };

  const {
    // States
    paginatedData,
    searchQuery,
    filters,
    pagination,
    selectedItem,
    isCreateOpen,
    isEditOpen,
    isFilterDrawerOpen,

    // State setters
    setSelectedItem,
    setIsCreateOpen,
    setIsEditOpen,
    setIsFilterDrawerOpen,
    setSearchQuery,
    setFilters,
    changePage,

    // Actions
    triggerDelete,
    triggerCreate,
    triggerUpdate,
  } = useModuleData<StaffShift>({
    initialData: initialShifts,
    filterFn,
    deleteTitle: "Remove Staff Shift",
    deleteMessage: "This will remove the selected staff operator from active rotation logs. Confirm action?",
  });

  // Forms hooks
  const createForm = useForm<ShiftFormValues>({
    resolver: zodResolver(shiftSchema),
    defaultValues: { name: "", role: "", shift: "Day", status: "active" },
  });

  const editForm = useForm<ShiftFormValues>({
    resolver: zodResolver(shiftSchema),
  });

  // Handle Edit triggering
  const openEditDrawer = (item: StaffShift) => {
    editForm.reset({
      name: item.name,
      role: item.role,
      shift: item.shift,
      status: item.status,
    });
    setIsEditOpen(true);
  };

  const onCreateSubmit = (data: ShiftFormValues) => {
    const newItem: StaffShift = {
      id: `S-${Math.floor(Math.random() * 900) + 100}`,
      ...data,
    };
    triggerCreate(newItem);
    createForm.reset();
  };

  const onEditSubmit = (data: ShiftFormValues) => {
    if (!selectedItem) return;
    const updated: StaffShift = {
      id: selectedItem.id,
      ...data,
    };
    triggerUpdate(updated);
  };

  // Header Subcomponent
  const headerNode = (
    <div className="flex flex-col md:flex-row md:items-center md:justify-between space-y-4 md:space-y-0">
      <div>
        <h1 className="font-display font-bold text-2xl tracking-tight text-neutral-900 dark:text-white">
          Staff Shifts Directory
        </h1>
        <p className="text-xs text-muted-foreground mt-1">
          Blueprint module demonstrating lists, search, sheets drawers, and dialog primitives.
        </p>
      </div>
      <div className="flex items-center space-x-2">
        <div className="relative w-56">
          <Search className="absolute left-2.5 top-2 h-4 w-4 text-muted-foreground/60" />
          <Input
            placeholder="Search staff or role..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-8 h-8 text-xs placeholder:text-muted-foreground/50"
          />
        </div>
        <Button 
          variant="outline" 
          size="sm" 
          onClick={() => setIsFilterDrawerOpen(!isFilterDrawerOpen)}
          className="h-8 space-x-1.5"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          <span>Filters</span>
        </Button>
        <HasPermission permission="write:operations">
          <Button size="sm" onClick={() => setIsCreateOpen(true)} className="h-8 space-x-1.5 shadow-sm">
            <Plus className="h-3.5 w-3.5" />
            <span>Add Shift</span>
          </Button>
        </HasPermission>
      </div>
    </div>
  );

  // Filters Subcomponent
  const filtersNode = (
    <div className="space-y-4 text-xs">
      <div className="flex items-center justify-between border-b pb-2">
        <span className="font-bold uppercase tracking-wider text-muted-foreground">List Filters</span>
        <button 
          onClick={() => setFilters({})}
          className="text-[10px] text-primary font-bold hover:underline"
        >
          Reset All
        </button>
      </div>
      
      {/* Shift filter options */}
      <div className="space-y-2">
        <Label className="text-[10px]">Filter by Shift</Label>
        <div className="flex flex-col space-y-1">
          {["Day", "Night"].map((shift) => (
            <label key={shift} className="flex items-center space-x-2 cursor-pointer font-medium text-neutral-700 dark:text-neutral-300">
              <input
                type="radio"
                name="shift-group"
                checked={filters.shift === shift}
                onChange={() => setFilters(prev => ({ ...prev, shift }))}
                className="rounded border-border text-primary focus:ring-primary h-3.5 w-3.5"
              />
              <span>{shift} Shift</span>
            </label>
          ))}
        </div>
      </div>

      {/* Status filter options */}
      <div className="space-y-2">
        <Label className="text-[10px]">Filter by Status</Label>
        <div className="flex flex-col space-y-1">
          {["active", "inactive"].map((status) => (
            <label key={status} className="flex items-center space-x-2 cursor-pointer font-medium text-neutral-700 dark:text-neutral-300">
              <input
                type="radio"
                name="status-group"
                checked={filters.status === status}
                onChange={() => setFilters(prev => ({ ...prev, status }))}
                className="rounded border-border text-primary focus:ring-primary h-3.5 w-3.5"
              />
              <span className="capitalize">{status}</span>
            </label>
          ))}
        </div>
      </div>
    </div>
  );

  // Table Content Workspace
  const contentNode = (
    <div className="w-full">
      {paginatedData.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No Staff Records Found"
          description="Try broadening search parameters or adding a new operator shift."
          actionLabel="Clear Filters"
          onAction={() => {
            setSearchQuery("");
            setFilters({});
          }}
        />
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Staff Code</TableHead>
              <TableHead>Full Name</TableHead>
              <TableHead>Operational Role</TableHead>
              <TableHead>Active Shift</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="text-right">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {paginatedData.map((shift) => (
              <TableRow 
                key={shift.id} 
                className="cursor-pointer"
                onClick={() => setSelectedItem(shift)}
              >
                <TableCell className="font-mono text-muted-foreground">{shift.id}</TableCell>
                <TableCell className="font-semibold text-neutral-900 dark:text-white">{shift.name}</TableCell>
                <TableCell className="text-muted-foreground">{shift.role}</TableCell>
                <TableCell>
                  <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                    shift.shift === "Day" 
                      ? "bg-amber-500/10 text-amber-600 dark:text-amber-400"
                      : "bg-indigo-500/10 text-indigo-600 dark:text-indigo-400"
                  }`}>
                    {shift.shift}
                  </span>
                </TableCell>
                <TableCell>
                  <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                    shift.status === "active"
                      ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/20 dark:text-emerald-400"
                      : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400"
                  }`}>
                    {shift.status}
                  </span>
                </TableCell>
                <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                  <div className="flex items-center justify-end space-x-1.5">
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setSelectedItem(shift)}>
                      <Eye className="h-3.5 w-3.5 text-muted-foreground" />
                    </Button>
                    <HasPermission permission="write:operations">
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => openEditDrawer(shift)}>
                        <Edit3 className="h-3.5 w-3.5 text-muted-foreground" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive" onClick={() => triggerDelete(shift)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </HasPermission>
                  </div>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );

  // Pagination Footer Node
  const paginationNode = (
    <>
      <span className="text-xs font-semibold text-muted-foreground">
        Showing <span className="text-foreground">{paginatedData.length}</span> of{" "}
        <span className="text-foreground">{pagination.totalItems}</span> shifts
      </span>
      <div className="flex items-center space-x-1.5">
        <Button
          variant="outline"
          size="icon"
          className="h-8 w-8"
          disabled={pagination.currentPage === 1}
          onClick={() => changePage(pagination.currentPage - 1)}
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <span className="text-xs font-mono font-bold px-2">
          Page {pagination.currentPage} of {pagination.totalPages}
        </span>
        <Button
          variant="outline"
          size="icon"
          className="h-8 w-8"
          disabled={pagination.currentPage === pagination.totalPages}
          onClick={() => changePage(pagination.currentPage + 1)}
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </>
  );

  return (
    <>
      <ModuleLayout
        header={headerNode}
        filters={filtersNode}
        content={contentNode}
        pagination={paginationNode}
        isFilterOpen={isFilterDrawerOpen}
      />

      {/* Details Sheet Drawer (Right aligned) */}
      <Sheet isOpen={!!selectedItem && !isEditOpen} onClose={() => setSelectedItem(null)} size="md">
        {selectedItem && (
          <>
            <SheetHeader>
              <div className="flex items-center space-x-2 text-muted-foreground mb-1">
                <Users className="h-4 w-4" />
                <span className="text-xs font-mono font-semibold uppercase">{selectedItem.id}</span>
              </div>
              <SheetTitle className="text-xl font-display font-semibold text-neutral-900 dark:text-white">
                {selectedItem.name}
              </SheetTitle>
              <SheetDescription>Detailed shift logistics card.</SheetDescription>
            </SheetHeader>

            <div className="flex-1 space-y-6 pt-4 text-xs">
              <div className="grid grid-cols-2 gap-4">
                <div className="border border-border/60 rounded-xl p-3 bg-neutral-50/50 dark:bg-neutral-900/10">
                  <span className="font-semibold text-[10px] uppercase text-muted-foreground block mb-0.5">Staff Role</span>
                  <span className="font-medium text-foreground">{selectedItem.role}</span>
                </div>
                <div className="border border-border/60 rounded-xl p-3 bg-neutral-50/50 dark:bg-neutral-900/10">
                  <span className="font-semibold text-[10px] uppercase text-muted-foreground block mb-0.5">Active Rotation</span>
                  <span className="font-medium text-foreground">{selectedItem.shift} Shift</span>
                </div>
              </div>
              
              <div className="border border-border/60 rounded-xl p-4 bg-neutral-50/50 dark:bg-neutral-900/10 flex items-center justify-between">
                <div>
                  <span className="font-bold text-[10px] uppercase text-muted-foreground block">System Status</span>
                  <span className="text-[11px] text-muted-foreground mt-0.5 block">Determines access permissions.</span>
                </div>
                <span className={`inline-flex items-center px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider ${
                  selectedItem.status === "active"
                    ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/20 dark:text-emerald-400"
                    : "bg-neutral-100 dark:bg-neutral-800 text-neutral-600 dark:text-neutral-400"
                }`}>
                  {selectedItem.status}
                </span>
              </div>
            </div>

            <SheetFooter>
              <HasPermission permission="write:operations">
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={() => triggerDelete(selectedItem)}
                  className="text-destructive hover:bg-destructive/10 hover:text-destructive hover:border-destructive/20 border-border/60"
                >
                  Delete Shift
                </Button>
                <Button size="sm" onClick={() => openEditDrawer(selectedItem)}>
                  Edit Details
                </Button>
              </HasPermission>
            </SheetFooter>
          </>
        )}
      </Sheet>

      {/* Edit Details Sheet Drawer */}
      <Sheet isOpen={isEditOpen} onClose={() => setIsEditOpen(false)} size="md">
        {selectedItem && (
          <form onSubmit={editForm.handleSubmit(onEditSubmit)} className="flex flex-col justify-between h-full">
            <div>
              <SheetHeader>
                <SheetTitle>Edit Shift: {selectedItem.name}</SheetTitle>
                <SheetDescription>Modify role or rotation timings.</SheetDescription>
              </SheetHeader>

              <div className="space-y-4 pt-4">
                {/* Staff Name */}
                <div className="space-y-1.5">
                  <Label htmlFor="edit-name">Staff Name</Label>
                  <Input id="edit-name" {...editForm.register("name")} error={!!editForm.formState.errors.name} />
                  {editForm.formState.errors.name && (
                    <p className="text-xs text-destructive font-medium">{editForm.formState.errors.name.message}</p>
                  )}
                </div>

                {/* Role */}
                <div className="space-y-1.5">
                  <Label htmlFor="edit-role">Operational Role</Label>
                  <Input id="edit-role" {...editForm.register("role")} error={!!editForm.formState.errors.role} />
                  {editForm.formState.errors.role && (
                    <p className="text-xs text-destructive font-medium">{editForm.formState.errors.role.message}</p>
                  )}
                </div>

                {/* Shift Selector */}
                <div className="space-y-1.5">
                  <Label htmlFor="edit-shift">Rotation</Label>
                  <select 
                    id="edit-shift" 
                    {...editForm.register("shift")}
                    className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    <option value="Day">Day Shift</option>
                    <option value="Night">Night Shift</option>
                  </select>
                </div>

                {/* Status Selector */}
                <div className="space-y-1.5">
                  <Label htmlFor="edit-status">Status</Label>
                  <select 
                    id="edit-status" 
                    {...editForm.register("status")}
                    className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>
            </div>

            <SheetFooter>
              <Button type="button" variant="outline" size="sm" onClick={() => setIsEditOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" size="sm">
                Save Changes
              </Button>
            </SheetFooter>
          </form>
        )}
      </Sheet>

      {/* Create Dialog Modal */}
      <Dialog isOpen={isCreateOpen} onClose={() => setIsCreateOpen(false)}>
        <form onSubmit={createForm.handleSubmit(onCreateSubmit)}>
          <DialogHeader>
            <DialogTitle>Add New Staff Shift</DialogTitle>
            <DialogDescription>Assign a property operator to shift registers.</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 pt-2">
            {/* Staff Name */}
            <div className="space-y-1.5">
              <Label htmlFor="create-name">Staff Name</Label>
              <Input id="create-name" placeholder="Rahul Sen" {...createForm.register("name")} error={!!createForm.formState.errors.name} />
              {createForm.formState.errors.name && (
                <p className="text-xs text-destructive font-medium">{createForm.formState.errors.name.message}</p>
              )}
            </div>

            {/* Role */}
            <div className="space-y-1.5">
              <Label htmlFor="create-role">Operational Role</Label>
              <Input id="create-role" placeholder="Kitchen Lead" {...createForm.register("role")} error={!!createForm.formState.errors.role} />
              {createForm.formState.errors.role && (
                <p className="text-xs text-destructive font-medium">{createForm.formState.errors.role.message}</p>
              )}
            </div>

            {/* Shift Selector */}
            <div className="space-y-1.5">
              <Label htmlFor="create-shift">Rotation</Label>
              <select 
                id="create-shift" 
                {...createForm.register("shift")}
                className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="Day">Day Shift</option>
                <option value="Night">Night Shift</option>
              </select>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" size="sm" onClick={() => setIsCreateOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" size="sm">
              Confirm Assignment
            </Button>
          </DialogFooter>
        </form>
      </Dialog>
    </>
  );
};
