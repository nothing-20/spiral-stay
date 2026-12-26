import React, { useEffect, useState } from "react";
import { useSearchParams, Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as zod from "zod";
import { createUserWithEmailAndPassword, deleteUser, updateProfile } from "firebase/auth";
import { auth, db, isProductionRuntime } from "../firebase/config";
import { doc, getDoc, writeBatch } from "firebase/firestore";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../components/ui/Card";
import { UserProfile } from "../types/user";
import { Mail, KeyRound, Building, User, ShieldAlert, Ticket } from "lucide-react";
import { cn } from "../utils/cn";
import { useAuth } from "../hooks/useAuth";
import { getMockAccounts, REGISTRATION_LOCK_KEY, saveMockAccount } from "../app/AuthProvider";
import { getDashboardRoute } from "../utils/navigation";
import { saasPlanService } from "../services/saasPlanService";
import { saasSubscriptionService } from "../services/saasSubscriptionService";
import { onboardingService } from "../services/onboardingService";
import { organisationService } from "../services/organisationService";
import { cloudSyncService } from "../services/cloudSyncService";
import { staffService } from "../services/staffService";

const registerSchema = zod.object({
  name: zod.string().min(2, "Full name must be at least 2 characters"),
  email: zod.string().min(1, "Email is required").email("Please enter a valid email address"),
  hostelName: zod.string().optional(),
  orgPhone: zod.string().optional(),
  propertyAddress: zod.string().optional(),
  planId: zod.string().optional(),
  hostelId: zod.string().optional(),
  inviteCode: zod.string().optional(),
  password: zod.string().min(6, "Password must be at least 6 characters"),
  role: zod.enum(["owner", "operations"]),
});

type RegisterFormValues = zod.infer<typeof registerSchema>;

export const Register: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { isMockMode, setSessionUser } = useAuth();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [plansTick, setPlansTick] = useState(0);

  useEffect(() => {
    const syncListener = () => setPlansTick((t) => t + 1);
    window.addEventListener("hostelos_saas_updated", syncListener);
    void cloudSyncService.syncPublicPlans();
    return () => window.removeEventListener("hostelos_saas_updated", syncListener);
  }, []);

  void plansTick;
  const availablePlans = saasPlanService.getVisibleWebsitePlans();
  const defaultPlanId =
    searchParams.get("plan") || saasPlanService.getDefaultTrialPlan().id;
  const urlHostelId = searchParams.get("hostelId") || "";
  const urlInviteCode = (searchParams.get("invite") || "").toUpperCase();
  const hasInviteParam = Boolean(urlHostelId || urlInviteCode);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      name: "",
      email: "",
      hostelName: "",
      orgPhone: "",
      propertyAddress: "",
      planId: defaultPlanId,
      hostelId: urlHostelId,
      inviteCode: urlInviteCode,
      password: "",
      role: hasInviteParam ? "operations" : "owner",
    },
  });

  const selectedRole = watch("role");

  const onSubmit = async (data: RegisterFormValues) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const cleanEmail = data.email.trim().toLowerCase();
      const cfg = saasPlanService.getPlatformConfig();
      if (data.role === "owner" && !cfg.allowNewOrgSignups) {
        setErrorMsg("New organization self-registrations are temporarily paused by Platform Administration.");
        return;
      }

      if (isProductionRuntime && (!auth || !db)) {
        setErrorMsg(
          "Production configuration error: Firebase environment variables are missing and Sandbox Mock Mode is disabled."
        );
        return;
      }

      if (isMockMode && !isProductionRuntime && (!auth || !db)) {
        if (data.role === "owner" && (!data.hostelName || data.hostelName.trim().length < 3)) {
          setErrorMsg("Organization / Hostel name must be at least 3 characters.");
          return;
        }
        const existingAccount = getMockAccounts().find((a) => a.email.toLowerCase() === cleanEmail);
        if (existingAccount) {
          setErrorMsg("An account with this email already exists. Please sign in instead.");
          return;
        }
        if (data.role === "owner" && onboardingService.isDuplicateOrganisationName(data.hostelName || "")) {
          setErrorMsg("An organization with that name is already registered. Please choose a distinct name.");
          return;
        }

        const mockUid = `mock-uid-${Date.now()}`;
        const now = new Date().toISOString();
        const orgName = (data.hostelName || "Spiral Stay Property").trim();

        let targetHostelId = data.hostelId?.trim() || "H-101";
        let targetOrgId: string | undefined;
        let resolvedMockRole: UserProfile["role"] = data.role === "owner" ? "org_owner" : "operations";
        let resolvedLinkedStudentId: string | undefined;
        let resolvedHostelName = orgName;

        if (data.role === "owner") {
          const org = await organisationService.saveOrganisation(
            {
              name: orgName,
              ownerUid: mockUid,
              ownerName: data.name.trim(),
              email: cleanEmail,
              phone: data.orgPhone?.trim() || undefined,
            },
            data.name.trim(),
            mockUid
          );
          targetOrgId = org.id;
          const prop = await organisationService.createProperty(
            {
              organisationId: org.id,
              name: orgName,
              address: data.propertyAddress?.trim() || "Address pending",
              contact: data.orgPhone?.trim() || "+91 00000 00000",
            },
            data.name.trim(),
            mockUid
          ).catch(() => null);
          if (prop) {
            targetHostelId = prop.id;
          }
          await saasSubscriptionService.provisionTrialSubscription({
            organisationId: org.id,
            organisationName: org.name,
            ownerUid: mockUid,
            ownerEmail: cleanEmail,
            hostelId: targetHostelId,
            planId: data.planId || defaultPlanId,
          });
        } else if (data.inviteCode?.trim()) {
          const cleanCode = data.inviteCode.trim().toUpperCase();
          const localInvites = await staffService.listInvites(targetHostelId);
          const matchedInvite = localInvites.find((inv) => inv.id === cleanCode);
          if (!matchedInvite) {
            setErrorMsg("Invite code not found for this Hostel ID.");
            return;
          }
          if (matchedInvite.status !== "active") {
            setErrorMsg("This invite code has already been redeemed or revoked.");
            return;
          }
          if (matchedInvite.email && matchedInvite.email.toLowerCase() !== cleanEmail) {
            setErrorMsg("This invite code is restricted to a different email address.");
            return;
          }
          resolvedMockRole = matchedInvite.role;
          resolvedLinkedStudentId = matchedInvite.linkedStudentId;
          targetOrgId = matchedInvite.organisationId;
          resolvedHostelName = matchedInvite.hostelName || targetHostelId;
          const rawInvites = localStorage.getItem("hostelos_db_mock_invites");
          const parsedInv = rawInvites ? (JSON.parse(rawInvites) as Array<Record<string, unknown>>) : [];
          localStorage.setItem(
            "hostelos_db_mock_invites",
            JSON.stringify(
              parsedInv.map((item) =>
                item.id === cleanCode
                  ? { ...item, status: "redeemed", redeemedByUid: mockUid, redeemedAt: now }
                  : item
              )
            )
          );
        }

        const mockUser: UserProfile = {
          uid: mockUid,
          email: cleanEmail,
          role: resolvedMockRole,
          displayName: data.name.trim(),
          organisationId: targetOrgId,
          ...(resolvedLinkedStudentId ? { linkedStudentId: resolvedLinkedStudentId } : {}),
          hostelId: targetHostelId,
          hostelName: resolvedHostelName,
          status: "active",
          createdAt: now,
        };
        saveMockAccount({
          uid: mockUid,
          email: cleanEmail,
          role: mockUser.role,
          displayName: data.name.trim(),
          ...(resolvedLinkedStudentId ? { linkedStudentId: resolvedLinkedStudentId } : {}),
          createdAt: now,
        });
        setSessionUser(mockUser);
        navigate(getDashboardRoute(mockUser.role), { replace: true });
        return;
      }

      const cleanHostelName = (data.hostelName || "").trim();
      const cleanHostelId = (data.hostelId || "").trim();
      const cleanInviteCode = (data.inviteCode || "").trim().toUpperCase();

      if (data.role === "owner" && cleanHostelName.length < 3) {
        setErrorMsg("Hostel/PG brand name must be at least 3 characters.");
        return;
      }
      if (data.role === "operations" && (!cleanHostelId || !cleanInviteCode)) {
        setErrorMsg("Operations staff registration requires a Hostel ID and Invite Code issued by the property owner.");
        return;
      }

      if (!auth || !db) {
        setErrorMsg(
          "Firebase authentication is unavailable. Please verify production environment variables."
        );
        return;
      }

      localStorage.setItem(REGISTRATION_LOCK_KEY, "1");
      localStorage.setItem("pending_registration_role", data.role);

      // 1. Create account with Firebase Auth
      const userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, data.password);
      const firebaseUser = userCredential.user;
      let resolvedRole: UserProfile["role"] = "org_owner";

      try {
        await updateProfile(firebaseUser, {
          displayName: data.name.trim(),
        });

        const now = new Date().toISOString();

        if (data.role === "owner") {
          const generatedOrgId = `ORG-${Date.now().toString(36).toUpperCase()}`;
          const generatedHostelId = `HST-${Date.now().toString(36).toUpperCase()}-${Math.random()
            .toString(36)
            .slice(2, 6)
            .toUpperCase()}`;

          const selectedPlan = saasPlanService.getPlan(data.planId || defaultPlanId) || saasPlanService.getDefaultTrialPlan();
          const trialEndIso = new Date(Date.now() + Math.max(1, selectedPlan.trialDays) * 86400000).toISOString();

          const batch = writeBatch(db);
          batch.set(doc(db, "organisations", generatedOrgId), {
            id: generatedOrgId,
            name: cleanHostelName,
            ownerUid: firebaseUser.uid,
            ownerName: data.name.trim(),
            email: cleanEmail,
            phone: data.orgPhone?.trim() || undefined,
            defaultCurrency: "INR",
            defaultLanguage: "en",
            propertyIds: [generatedHostelId],
            dpdpRetentionDays: 1095,
            createdAt: now,
            updatedAt: now,
          });
          batch.set(doc(db, "hostels", generatedHostelId), {
            id: generatedHostelId,
            organisationId: generatedOrgId,
            name: cleanHostelName,
            address: data.propertyAddress?.trim() || "Address pending",
            contact: data.orgPhone?.trim() || "",
            ownerUid: firebaseUser.uid,
            ownerEmail: cleanEmail,
            createdAt: now,
            updatedAt: now,
          });
          batch.set(doc(db, "orgSubscriptions", generatedOrgId), {
            id: generatedOrgId,
            organisationId: generatedOrgId,
            organisationName: cleanHostelName,
            ownerUid: firebaseUser.uid,
            ownerEmail: cleanEmail,
            hostelId: generatedHostelId,
            planId: selectedPlan.id,
            planName: selectedPlan.name,
            billingInterval: "monthly",
            status: "trialing",
            trialEndsAt: trialEndIso,
            currentPeriodStart: now,
            currentPeriodEnd: trialEndIso,
            cancelAtPeriodEnd: false,
            failedPaymentAttempts: 0,
            updatedAt: now,
            updatedBy: data.name.trim(),
          });

          const ownerProfile: UserProfile = {
            uid: firebaseUser.uid,
            email: cleanEmail,
            displayName: data.name.trim(),
            role: "org_owner",
            organisationId: generatedOrgId,
            hostelId: generatedHostelId,
            hostelName: cleanHostelName,
            status: "active",
            createdAt: now,
            lastLogin: now,
          };
          batch.set(doc(db, "users", firebaseUser.uid), ownerProfile);
          await batch.commit();
          resolvedRole = ownerProfile.role;
          setSessionUser(ownerProfile);
        } else {
          const inviteRef = doc(db, "hostels", cleanHostelId, "invites", cleanInviteCode);
          let inviteSnap;
          try {
            inviteSnap = await getDoc(inviteRef);
          } catch (inviteReadErr: unknown) {
            const code = (inviteReadErr as { code?: string } | null)?.code;
            if (code === "permission-denied") {
              throw new Error(
                `Could not access invite ${cleanInviteCode} for Hostel ${cleanHostelId}. Verify both IDs are correct, the invite is still Pending Acceptance, and ${cleanEmail} matches any email set on the invite.`,
                { cause: inviteReadErr }
              );
            }
            throw inviteReadErr;
          }
          if (!inviteSnap.exists()) {
            throw new Error("Invalid invite code or Hostel ID.");
          }
          const inviteData = inviteSnap.data() as {
            status?: string;
            email?: string;
            hostelName?: string;
            role?: UserProfile["role"];
            linkedStudentId?: string;
            organisationId?: string;
          };
          if (inviteData.status !== "active") {
            throw new Error("This invite code has already been redeemed or revoked.");
          }
          if (inviteData.email && inviteData.email.toLowerCase() !== cleanEmail) {
            throw new Error("This invite code is restricted to a different email address.");
          }

          const allowedInviteRoles = new Set([
            "operations",
            "org_admin",
            "property_manager",
            "accountant",
            "receptionist",
            "staff",
            "tenant",
            "kitchen",
            "waiter",
            "customer",
          ]);
          const assignedRole =
            inviteData.role && allowedInviteRoles.has(inviteData.role)
              ? inviteData.role
              : "operations";

          const batch = writeBatch(db);
          const staffProfile: UserProfile = {
            uid: firebaseUser.uid,
            email: cleanEmail,
            displayName: data.name.trim(),
            role: assignedRole,
            ...(inviteData.organisationId ? { organisationId: inviteData.organisationId } : {}),
            ...(inviteData.linkedStudentId ? { linkedStudentId: inviteData.linkedStudentId } : {}),
            hostelId: cleanHostelId,
            hostelName: inviteData.hostelName || cleanHostelId,
            inviteCode: cleanInviteCode,
            status: "active",
            createdAt: now,
            lastLogin: now,
          };
          batch.set(doc(db, "users", firebaseUser.uid), staffProfile);
          batch.update(inviteRef, {
            status: "redeemed",
            redeemedByUid: firebaseUser.uid,
            redeemedByEmail: cleanEmail,
            redeemedAt: now,
          });
          try {
            await batch.commit();
          } catch (commitErr: unknown) {
            const code = (commitErr as { code?: string } | null)?.code;
            if (code === "permission-denied") {
              throw new Error(
                `Invite ${cleanInviteCode} could not be redeemed. Confirm Hostel ID ${cleanHostelId} is valid, the invite is still active, and your email (${cleanEmail}) is authorized.`,
                { cause: commitErr }
              );
            }
            throw commitErr;
          }
          resolvedRole = staffProfile.role;
          setSessionUser(staffProfile);
        }
      } catch (innerErr) {
        // Roll back Auth user if atomic Firestore provisioning failed
        await deleteUser(firebaseUser).catch(() => undefined);
        throw innerErr;
      } finally {
        localStorage.removeItem(REGISTRATION_LOCK_KEY);
      }

      navigate(getDashboardRoute(resolvedRole), { replace: true });
    } catch (err: unknown) {
      localStorage.removeItem(REGISTRATION_LOCK_KEY);
      console.error(err);
      setErrorMsg(err instanceof Error ? err.message : "Failed to register property operator. Please check inputs.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="border-border/60 shadow-premium">
      <CardHeader className="space-y-1">
        <CardTitle className="text-2xl font-display font-semibold tracking-tight text-center">
          Create Workspace
        </CardTitle>
        <CardDescription className="text-center text-muted-foreground">
          Set up your Spiral Stay hostel or PG account
        </CardDescription>
      </CardHeader>
      <CardContent>
        {errorMsg && (
          <div className="mb-4 p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-center space-x-2">
            <ShieldAlert className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Account Type</Label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className={cn(
                  "py-2 rounded-lg border text-sm font-medium transition-all cursor-pointer",
                  selectedRole === "owner"
                    ? "bg-secondary text-primary border-primary ring-1 ring-primary"
                    : "border-border text-muted-foreground hover:bg-neutral-50 dark:hover:bg-neutral-900/50"
                )}
                onClick={() => setValue("role", "owner")}
              >
                Owner / Director
              </button>
              <button
                type="button"
                className={cn(
                  "py-2 rounded-lg border text-sm font-medium transition-all cursor-pointer",
                  selectedRole === "operations"
                    ? "bg-secondary text-primary border-primary ring-1 ring-primary"
                    : "border-border text-muted-foreground hover:bg-neutral-50 dark:hover:bg-neutral-900/50"
                )}
                onClick={() => setValue("role", "operations")}
              >
                Join with Invite (Staff / Resident)
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="name">Full Name</Label>
            <div className="relative">
              <User className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground/60" />
              <Input
                id="name"
                placeholder="Geetha Krishna"
                className="pl-9"
                error={!!errors.name}
                {...register("name")}
              />
            </div>
            {errors.name && (
              <p className="text-xs text-destructive mt-1 font-medium">{errors.name.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="email">Work Email</Label>
            <div className="relative">
              <Mail className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground/60" />
              <Input
                id="email"
                type="email"
                placeholder="director@myhostel.com"
                className="pl-9"
                error={!!errors.email}
                {...register("email")}
              />
            </div>
            {errors.email && (
              <p className="text-xs text-destructive mt-1 font-medium">{errors.email.message}</p>
            )}
          </div>

          {selectedRole === "owner" ? (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="hostelName">Organization / Hostel Brand Name</Label>
                <div className="relative">
                  <Building className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground/60" />
                  <Input
                    id="hostelName"
                    placeholder="Spiral Stay Residency"
                    className="pl-9"
                    error={!!errors.hostelName}
                    {...register("hostelName")}
                  />
                </div>
                {errors.hostelName && (
                  <p className="text-xs text-destructive mt-1 font-medium">{errors.hostelName.message}</p>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="orgPhone">Contact Phone</Label>
                  <Input id="orgPhone" placeholder="+91 98..." {...register("orgPhone")} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="propertyAddress">Property City / Address</Label>
                  <Input id="propertyAddress" placeholder="Madhapur, Hyderabad" {...register("propertyAddress")} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="planId">Starting SaaS Plan (Free Trial)</Label>
                <select
                  id="planId"
                  className="w-full h-10 px-3 rounded-lg border border-border bg-background text-xs font-medium"
                  {...register("planId")}
                >
                  {availablePlans.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.trialDays}d trial · up to {p.maxProperties} propert{p.maxProperties === 1 ? "y" : "ies"})
                    </option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="hostelId">Hostel ID</Label>
                <div className="relative">
                  <Building className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground/60" />
                  <Input
                    id="hostelId"
                    placeholder="HST-..."
                    className="pl-9"
                    {...register("hostelId")}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="inviteCode">Owner Invite Code</Label>
                <div className="relative">
                  <Ticket className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground/60" />
                  <Input
                    id="inviteCode"
                    placeholder="INV-..."
                    className="pl-9 uppercase"
                    {...register("inviteCode")}
                  />
                </div>
              </div>
              {isMockMode && !isProductionRuntime && (
                <p className="sm:col-span-2 text-[11px] text-muted-foreground">
                  Sandbox mode: invite code is optional locally. In live Firebase mode, obtain both from your property owner.
                </p>
              )}
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="password">Security Password</Label>
            <div className="relative">
              <KeyRound className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground/60" />
              <Input
                id="password"
                type="password"
                placeholder="••••••••"
                className="pl-9"
                error={!!errors.password}
                {...register("password")}
              />
            </div>
            {errors.password && (
              <p className="text-xs text-destructive mt-1 font-medium">{errors.password.message}</p>
            )}
          </div>

          <Button type="submit" className="w-full mt-2" isLoading={loading}>
            Create Hostel Workspace
          </Button>
        </form>

        <div className="mt-6 text-center text-xs text-muted-foreground">
          Existing property?{" "}
          <Link to="/login" className="text-primary font-semibold hover:underline">
            Login here
          </Link>
        </div>
      </CardContent>
    </Card>
  );
};
