import React, { useState } from "react";
import { Plus, Trash2, Edit3, FileSpreadsheet } from "lucide-react";
import { configService } from "../../services/configService";
import { useToast } from "../../hooks/useToast";
import { usePermission } from "../../hooks/usePermission";
import { RentPlan } from "../../types/config";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "../ui/Card";
import { Button } from "../ui/Button";
import { Input } from "../ui/Input";
import { Label } from "../ui/Label";
import { BottomSheet } from "../ui/BottomSheet";

export interface RentPlansManagerCardProps {
  onUpdated?: () => void;
}

export const RentPlansManagerCard: React.FC<RentPlansManagerCardProps> = ({ onUpdated }) => {
  const { hasPermission } = usePermission();
  const canManagePlans = hasPermission("manage:system");
  const toast = useToast();

  const [plans, setPlans] = useState<RentPlan[]>(() => configService.getRentPlans());
  const [editingPlan, setEditingPlan] = useState<Partial<RentPlan> | null>(null);

  const reloadPlans = () => {
    setPlans(configService.getRentPlans());
    onUpdated?.();
  };

  const handleSavePlan = (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManagePlans) {
      toast.error("Permission denied: only Owner or Org Admin can edit hostel rent plans.");
      return;
    }
    if (!editingPlan?.name || editingPlan.name.trim().length < 2) {
      toast.warning("Rent plan name is required.");
      return;
    }
    const settings = configService.getSettings();
    const isEdit = Boolean(editingPlan.id);
    const savedPlan: RentPlan = {
      id: editingPlan.id || `RP-${Date.now().toString(36).toUpperCase()}`,
      name: editingPlan.name.trim(),
      cycle: (editingPlan.cycle as RentPlan["cycle"]) || "monthly",
      deposit: Math.max(0, Number(editingPlan.deposit ?? 0)),
      rent: editingPlan.rent !== undefined ? Math.max(0, Number(editingPlan.rent)) : undefined,
      dueDay: Math.min(28, Math.max(1, Number(editingPlan.dueDay ?? 5))),
      gracePeriodDays: Math.max(0, Number(editingPlan.gracePeriodDays ?? 3)),
      lateFeeDaily: Math.max(0, Number(editingPlan.lateFeeDaily ?? 0)),
    };
    const nextPlans = isEdit
      ? settings.rentPlans.map((p) => (p.id === savedPlan.id ? savedPlan : p))
      : [...settings.rentPlans, savedPlan];

    configService.saveSettings({ ...settings, rentPlans: nextPlans });
    toast.success(`Hostel Rent Plan '${savedPlan.name}' saved.`);
    setEditingPlan(null);
    reloadPlans();
  };

  const handleDeletePlan = (plan: RentPlan) => {
    if (!canManagePlans) return;
    if (plans.length <= 1) {
      toast.warning("Keep at least one active resident rent plan.");
      return;
    }
    const settings = configService.getSettings();
    configService.saveSettings({
      ...settings,
      rentPlans: settings.rentPlans.filter((p) => p.id !== plan.id),
    });
    toast.info(`Removed rent plan '${plan.name}'.`);
    reloadPlans();
  };

  return (
    <Card className="border-border/70">
      <CardHeader className="pb-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
        <div>
          <CardTitle className="text-sm flex items-center gap-2">
            <FileSpreadsheet className="h-4 w-4 text-primary" />
            <span>Hostel Resident Rent Plans</span>
          </CardTitle>
          <CardDescription>
            Resident rent cycles, security deposits, due dates, and grace rules (separate from Spiral Stay SaaS plans).
          </CardDescription>
        </div>
        {canManagePlans && (
          <Button
            size="sm"
            variant="outline"
            onClick={() =>
              setEditingPlan({
                name: "",
                cycle: "monthly",
                deposit: 10000,
                dueDay: 5,
                gracePeriodDays: 3,
                lateFeeDaily: 100,
              })
            }
            className="h-8 text-xs font-semibold shrink-0"
          >
            <Plus className="h-3.5 w-3.5 mr-1" /> New Rent Plan
          </Button>
        )}
      </CardHeader>

      <CardContent className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-xs">
        {plans.map((plan) => (
          <div
            key={plan.id}
            className="p-3 rounded-xl border border-border/70 bg-muted/20 flex flex-col justify-between gap-2"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-bold text-foreground truncate">{plan.name}</p>
                <p className="text-[11px] text-muted-foreground capitalize">
                  {plan.cycle} · Due day {plan.dueDay} (+{plan.gracePeriodDays}d grace)
                </p>
              </div>
              {canManagePlans && (
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    aria-label={`Edit ${plan.name}`}
                    onClick={() => setEditingPlan({ ...plan })}
                    className="p-1 rounded hover:bg-background text-muted-foreground hover:text-foreground"
                  >
                    <Edit3 className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${plan.name}`}
                    onClick={() => handleDeletePlan(plan)}
                    className="p-1 rounded hover:bg-background text-muted-foreground hover:text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>
            <div className="flex items-center justify-between text-[11px] pt-1 border-t border-border/50">
              <span>Deposit: ₹{plan.deposit.toLocaleString("en-IN")}</span>
              <span className="font-semibold text-amber-600">
                Late Fee: ₹{plan.lateFeeDaily}/day
              </span>
            </div>
          </div>
        ))}
      </CardContent>

      <BottomSheet
        isOpen={Boolean(editingPlan)}
        onClose={() => setEditingPlan(null)}
        title={editingPlan?.id ? "Edit Resident Rent Plan" : "New Resident Rent Plan"}
        description="Configure billing terms for hostel residents."
        footer={
          <div className="w-full flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => setEditingPlan(null)}>
              Cancel
            </Button>
            <Button type="submit" form="ux5-rent-plan-form" className="flex-1 font-bold">
              Save Rent Plan
            </Button>
          </div>
        }
      >
        {editingPlan && (
          <form id="ux5-rent-plan-form" onSubmit={handleSavePlan} className="space-y-3 text-xs">
            <div className="space-y-1">
              <Label htmlFor="ux5-rp-name">Plan Name *</Label>
              <Input
                id="ux5-rp-name"
                required
                value={editingPlan.name || ""}
                onChange={(e) => setEditingPlan({ ...editingPlan, name: e.target.value })}
                placeholder="e.g. Monthly Standard Plan"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="ux5-rp-cycle">Billing Cycle</Label>
                <select
                  id="ux5-rp-cycle"
                  value={editingPlan.cycle || "monthly"}
                  onChange={(e) =>
                    setEditingPlan({ ...editingPlan, cycle: e.target.value as RentPlan["cycle"] })
                  }
                  className="flex h-10 w-full rounded-xl border border-input bg-background px-3 text-xs"
                >
                  <option value="monthly">Monthly</option>
                  <option value="quarterly">Quarterly</option>
                  <option value="semester">Semester</option>
                  <option value="yearly">Yearly</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="ux5-rp-deposit">Security Deposit (₹)</Label>
                <Input
                  id="ux5-rp-deposit"
                  type="number"
                  min={0}
                  value={editingPlan.deposit ?? 0}
                  onChange={(e) => setEditingPlan({ ...editingPlan, deposit: Number(e.target.value) })}
                />
              </div>
            </div>
            <div className="grid grid-cols-3 gap-2">
              <div className="space-y-1">
                <Label htmlFor="ux5-rp-due">Due Day</Label>
                <Input
                  id="ux5-rp-due"
                  type="number"
                  min={1}
                  max={28}
                  value={editingPlan.dueDay ?? 5}
                  onChange={(e) => setEditingPlan({ ...editingPlan, dueDay: Number(e.target.value) })}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ux5-rp-grace">Grace Days</Label>
                <Input
                  id="ux5-rp-grace"
                  type="number"
                  min={0}
                  value={editingPlan.gracePeriodDays ?? 3}
                  onChange={(e) =>
                    setEditingPlan({ ...editingPlan, gracePeriodDays: Number(e.target.value) })
                  }
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="ux5-rp-late">Late ₹/day</Label>
                <Input
                  id="ux5-rp-late"
                  type="number"
                  min={0}
                  value={editingPlan.lateFeeDaily ?? 100}
                  onChange={(e) =>
                    setEditingPlan({ ...editingPlan, lateFeeDaily: Number(e.target.value) })
                  }
                />
              </div>
            </div>
          </form>
        )}
      </BottomSheet>
    </Card>
  );
};
