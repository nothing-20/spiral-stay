import React, { useEffect, useState } from "react";
import { useSearchParams, Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as zod from "zod";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
  type User as FirebaseUser,
} from "firebase/auth";
import { httpsCallable } from "firebase/functions";
import { auth, db, functions, isProductionRuntime } from "../firebase/config";
import { doc, getDoc, writeBatch } from "firebase/firestore";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../components/ui/Card";
import { UserProfile } from "../types/user";
import { Mail, KeyRound, Building, User, ShieldAlert, Ticket, CheckCircle2 } from "lucide-react";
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
  role: zod.enum(["owner", "staff", "resident"]),
});

type RegisterFormValues = zod.infer<typeof registerSchema>;

const STAFF_INVITE_ROLES = new Set([
  "operations",
  "org_admin",
  "property_manager",
  "accountant",
  "receptionist",
  "staff",
  "kitchen",
  "waiter",
]);

const RESIDENT_INVITE_ROLES = new Set(["tenant", "customer"]);

function resolveInitialRole(
  urlType: string | null,
  hasInviteParam: boolean
): "owner" | "staff" | "resident" {
  const normalized = (urlType || "").trim().toLowerCase();
  if (normalized === "resident" || normalized === "tenant") return "resident";
  if (normalized === "staff" || normalized === "operations" || normalized === "invite") return "staff";
  if (hasInviteParam) return "staff";
  return "owner";
}

function isCallableEndpointUnavailable(err: unknown): boolean {
  const code = (err as { code?: string } | null)?.code || "";
  const message = (err instanceof Error ? err.message : String(err || "")).toLowerCase();
  if (code === "functions/not-found" || code === "functions/unavailable") return true;
  if (code === "functions/internal" && !message.includes("server_error:")) return true;
  if (!code && (message.includes("failed to fetch") || message.includes("network") || message.includes("cors"))) {
    return true;
  }
  return false;
}

export const Register: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { isMockMode, setSessionUser } = useAuth();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [recoveryNotice, setRecoveryNotice] = useState<string | null>(null);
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
  const initialRole = resolveInitialRole(
    searchParams.get("type") || searchParams.get("mode"),
    hasInviteParam
  );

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
      role: initialRole,
    },
  });

  const selectedRole = watch("role");
  const isInviteRole = selectedRole === "staff" || selectedRole === "resident";

  const onSubmit = async (data: RegisterFormValues) => {
    setLoading(true);
    setErrorMsg(null);
    setRecoveryNotice(null);
    try {
      const cleanEmail = data.email.trim().toLowerCase();
      const cleanHostelName = (data.hostelName || "").trim();
      const cleanHostelId = (data.hostelId || "").trim();
      const cleanInviteCode = (data.inviteCode || "").trim().toUpperCase();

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

      // Sandbox Mock Mode registration (non-production local preview only)
      if (isMockMode && !isProductionRuntime && (!auth || !db)) {
        if (data.role === "owner" && cleanHostelName.length < 3) {
          setErrorMsg("Organization / Hostel name must be at least 3 characters.");
          return;
        }
        const existingAccount = getMockAccounts().find((a) => a.email.toLowerCase() === cleanEmail);
        if (existingAccount) {
          setErrorMsg("An account with this email already exists. Please sign in instead.");
          return;
        }
        if (data.role === "owner" && onboardingService.isDuplicateOrganisationName(cleanHostelName)) {
          setErrorMsg("An organization with that name is already registered. Please choose a distinct name.");
          return;
        }

        const mockUid = `mock-uid-${Date.now()}`;
        const now = new Date().toISOString();
        const orgName = cleanHostelName || "Spiral Stay Property";

        let targetHostelId = cleanHostelId || "H-101";
        let targetOrgId: string | undefined;
        let resolvedMockRole: UserProfile["role"] =
          data.role === "owner" ? "org_owner" : data.role === "resident" ? "tenant" : "operations";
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
        } else if (cleanInviteCode) {
          const localInvites = await staffService.listInvites(targetHostelId);
          const matchedInvite = localInvites.find((inv) => inv.id === cleanInviteCode);
          if (!matchedInvite) {
            setErrorMsg("Invitation code not found for this Hostel / Property ID.");
            return;
          }
          if (matchedInvite.status !== "active") {
            setErrorMsg("This invitation code has already been redeemed or revoked.");
            return;
          }
          if (matchedInvite.expiresAt && Date.parse(matchedInvite.expiresAt) <= Date.now()) {
            setErrorMsg("This invitation code has expired. Ask your hostel administrator for a new one.");
            return;
          }
          if (matchedInvite.email && matchedInvite.email.toLowerCase() !== cleanEmail) {
            setErrorMsg("This invitation code is restricted to a different email address.");
            return;
          }
          if (data.role === "resident" && !RESIDENT_INVITE_ROLES.has(matchedInvite.role)) {
            setErrorMsg("This code is a Staff invitation. Switch to Staff Member to register.");
            return;
          }
          if (data.role === "staff" && RESIDENT_INVITE_ROLES.has(matchedInvite.role)) {
            setErrorMsg("This code is a Resident invitation. Switch to Resident / Tenant to register.");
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
              parsedInv.map((i) =>
                i.id === cleanInviteCode ? { ...i, status: "redeemed", redeemedByUid: mockUid, redeemedAt: now } : i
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
          hostelId: targetHostelId,
          hostelName: resolvedHostelName,
          ...(resolvedLinkedStudentId ? { linkedStudentId: resolvedLinkedStudentId } : {}),
          createdAt: now,
        };
        saveMockAccount({
          uid: mockUid,
          email: cleanEmail,
          role: resolvedMockRole,
          displayName: data.name.trim(),
          ...(resolvedLinkedStudentId ? { linkedStudentId: resolvedLinkedStudentId } : {}),
          createdAt: now,
        });
        setSessionUser(mockUser);
        navigate(getDashboardRoute(mockUser.role), { replace: true });
        return;
      }

      // Live Firebase Authentication & Firestore / Cloud Function Validation
      if (data.role === "owner" && cleanHostelName.length < 3) {
        setErrorMsg("Hostel/PG brand name must be at least 3 characters.");
        return;
      }
      if (data.role !== "owner" && !cleanInviteCode) {
        setErrorMsg(
          data.role === "resident"
            ? "Please enter the Resident Invitation Code shared by your hostel."
            : "Please enter the Staff Invitation Code issued by your property administrator."
        );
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

      // 1. Obtain authenticated Firebase user safely — never delete existing accounts on retry
      let firebaseUser: FirebaseUser;
      let accountAlreadyExisted = false;

      if (auth.currentUser && auth.currentUser.email?.toLowerCase() === cleanEmail) {
        firebaseUser = auth.currentUser;
        accountAlreadyExisted = true;
      } else {
        try {
          const userCredential = await createUserWithEmailAndPassword(auth, cleanEmail, data.password);
          firebaseUser = userCredential.user;
        } catch (authErr: unknown) {
          const authCode = (authErr as { code?: string } | null)?.code;
          if (authCode === "auth/email-already-in-use") {
            try {
              const signInCred = await signInWithEmailAndPassword(auth, cleanEmail, data.password);
              firebaseUser = signInCred.user;
              accountAlreadyExisted = true;
            } catch (signInErr: unknown) {
              const signInCode = (signInErr as { code?: string } | null)?.code;
              if (
                signInCode === "auth/wrong-password" ||
                signInCode === "auth/invalid-credential"
              ) {
                setErrorMsg(
                  "An account with this email already exists. Enter its existing password to complete invitation setup, or sign in via Login."
                );
                return;
              }
              throw new Error(
                "This email is already registered in Authentication. Please sign in on the Login page or reset your password.",
                { cause: signInErr }
              );
            }
          } else {
            throw authErr;
          }
        }
      }

      let resolvedRole: UserProfile["role"] = "org_owner";

      try {
        if (firebaseUser.displayName !== data.name.trim()) {
          await updateProfile(firebaseUser, { displayName: data.name.trim() }).catch(() => undefined);
        }

        const now = new Date().toISOString();

        if (data.role === "owner") {
          const existingProfileSnap = await getDoc(doc(db, "users", firebaseUser.uid));
          if (existingProfileSnap.exists()) {
            setErrorMsg("This email already owns or belongs to a Spiral Stay workspace. Please sign in via Login.");
            return;
          }

          const generatedOrgId = `ORG-${Date.now().toString(36).toUpperCase()}`;
          const generatedHostelId = `HST-${Date.now().toString(36).toUpperCase()}-${Math.random()
            .toString(36)
            .slice(2, 6)
            .toUpperCase()}`;

          const selectedPlan =
            saasPlanService.getPlan(data.planId || defaultPlanId) || saasPlanService.getDefaultTrialPlan();
          const trialEndIso = new Date(
            Date.now() + Math.max(1, selectedPlan.trialDays) * 86400000
          ).toISOString();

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
          // Resident / Staff Invitation Redemption:
          // Idempotency pre-check if user profile already exists for this Auth account
          const existingProfileSnap = await getDoc(doc(db, "users", firebaseUser.uid));
          if (existingProfileSnap.exists()) {
            const existing = existingProfileSnap.data() as UserProfile;
            if (
              existing.inviteCode?.toUpperCase() === cleanInviteCode &&
              (!cleanHostelId || existing.hostelId === cleanHostelId) &&
              existing.status !== "disabled"
            ) {
              const recovered: UserProfile = { ...existing, uid: firebaseUser.uid, lastLogin: now };
              setSessionUser(recovered);
              navigate(getDashboardRoute(recovered.role), { replace: true });
              return;
            }
            setErrorMsg(
              "This email account is already registered to a Spiral Stay workspace. Please sign in on the Login page."
            );
            return;
          }

          let redeemedProfile: UserProfile | null = null;
          let useFirestoreRulesFallback = !functions;

          if (functions) {
            try {
              const redeemFn = httpsCallable<
                {
                  inviteCode: string;
                  hostelId?: string;
                  displayName: string;
                  expectedJoinType: "staff" | "resident";
                },
                { alreadyRedeemed: boolean; profile: UserProfile }
              >(functions, "redeemInvitation");
              const res = await redeemFn({
                inviteCode: cleanInviteCode,
                ...(cleanHostelId ? { hostelId: cleanHostelId } : {}),
                displayName: data.name.trim(),
                expectedJoinType: data.role,
              });
              redeemedProfile = res.data.profile;
            } catch (fnErr: unknown) {
              if (isCallableEndpointUnavailable(fnErr)) {
                useFirestoreRulesFallback = true;
              } else {
                const rawMsg =
                  fnErr instanceof Error
                    ? fnErr.message.replace(/^SERVER_ERROR:\s*/i, "")
                    : "Invitation verification failed.";
                throw new Error(rawMsg, { cause: fnErr });
              }
            }
          }

          if (!redeemedProfile && useFirestoreRulesFallback) {
            if (!cleanHostelId) {
              throw new Error(
                "Please enter your Hostel / Property ID alongside your Invitation Code to verify directly."
              );
            }
            const inviteRef = doc(db, "hostels", cleanHostelId, "invites", cleanInviteCode);
            let inviteSnap;
            try {
              inviteSnap = await getDoc(inviteRef);
            } catch (inviteReadErr: unknown) {
              const code = (inviteReadErr as { code?: string } | null)?.code;
              if (code === "permission-denied") {
                throw new Error(
                  `Invitation ${cleanInviteCode} for Hostel ${cleanHostelId} could not be verified. Confirm both codes are correct, the invitation has not expired or been used, and ${cleanEmail} matches the invited email.`,
                  { cause: inviteReadErr }
                );
              }
              throw inviteReadErr;
            }

            if (!inviteSnap.exists()) {
              throw new Error(
                `Invitation ${cleanInviteCode} was not found for Hostel ${cleanHostelId}. Please check both codes.`
              );
            }
            const inviteData = inviteSnap.data() as {
              status?: string;
              email?: string;
              hostelName?: string;
              role?: UserProfile["role"];
              linkedStudentId?: string;
              organisationId?: string;
              expiresAt?: string;
              expiresAtMs?: number;
            };

            if (inviteData.status === "revoked") {
              throw new Error("This invitation has been revoked by your property administrator.");
            }
            if (inviteData.status !== "active") {
              throw new Error("This invitation code has already been redeemed or is no longer active.");
            }
            const expired =
              (typeof inviteData.expiresAtMs === "number" && inviteData.expiresAtMs <= Date.now()) ||
              (typeof inviteData.expiresAt === "string" &&
                inviteData.expiresAt.trim().length > 0 &&
                Date.parse(inviteData.expiresAt) <= Date.now());
            if (expired) {
              throw new Error("This invitation code has expired. Please request a new invitation.");
            }
            if (inviteData.email && inviteData.email.trim().toLowerCase() !== cleanEmail) {
              throw new Error(
                `This invitation is restricted to ${inviteData.email.trim().toLowerCase()}. Please register with that email address.`
              );
            }

            const rawRole = String(inviteData.role || "");
            if (rawRole === "owner" || rawRole === "org_owner" || rawRole === "super_admin") {
              throw new Error(
                "Privileged Owner or Super Admin accounts cannot be created via staff or resident invitations."
              );
            }
            if (data.role === "resident" && !RESIDENT_INVITE_ROLES.has(rawRole)) {
              throw new Error(
                "This code is a Staff invitation. Switch to Staff Member above to register."
              );
            }
            if (data.role === "staff" && !STAFF_INVITE_ROLES.has(rawRole)) {
              throw new Error(
                RESIDENT_INVITE_ROLES.has(rawRole)
                  ? "This code is a Resident invitation. Switch to Resident / Tenant above to register."
                  : "This invitation does not carry a valid staff role."
              );
            }
            if (RESIDENT_INVITE_ROLES.has(rawRole) && !inviteData.linkedStudentId) {
              throw new Error(
                "Resident invitation is missing its linked resident profile. Ask your hostel administrator to re-issue it."
              );
            }

            const batch = writeBatch(db);
            const memberProfile: UserProfile = {
              uid: firebaseUser.uid,
              email: cleanEmail,
              displayName: data.name.trim(),
              role: rawRole as UserProfile["role"],
              ...(inviteData.organisationId ? { organisationId: inviteData.organisationId } : {}),
              ...(inviteData.linkedStudentId ? { linkedStudentId: inviteData.linkedStudentId } : {}),
              hostelId: cleanHostelId,
              hostelName: inviteData.hostelName || cleanHostelId,
              inviteCode: cleanInviteCode,
              status: "active",
              createdAt: now,
              lastLogin: now,
            };
            batch.set(doc(db, "users", firebaseUser.uid), memberProfile);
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
                  `Could not redeem invitation ${cleanInviteCode}. Confirm the Hostel ID, invite status/expiry, and authorized email (${cleanEmail}) match.`,
                  { cause: commitErr }
                );
              }
              throw commitErr;
            }
            redeemedProfile = memberProfile;
          }

          if (!redeemedProfile) {
            throw new Error("Could not verify invitation profile. Please try again.");
          }

          resolvedRole = redeemedProfile.role;
          setSessionUser(redeemedProfile);
        }
      } catch (innerErr: unknown) {
        // Never delete an existing or newly created account automatically; guide safe idempotent retry
        if (data.role !== "owner") {
          setRecoveryNotice(
            accountAlreadyExisted
              ? `Signed into ${cleanEmail}. Correct your Invitation Code or Hostel ID below and submit again to finish linking your workspace.`
              : `Your sign-in account (${cleanEmail}) was created safely. Fix the invitation details below and submit again with the same password to complete setup without creating a duplicate account.`
          );
        }
        throw innerErr;
      } finally {
        localStorage.removeItem(REGISTRATION_LOCK_KEY);
      }

      navigate(getDashboardRoute(resolvedRole), { replace: true });
    } catch (err: unknown) {
      localStorage.removeItem(REGISTRATION_LOCK_KEY);
      console.error(err);
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Registration could not be completed. Please review your details and try again."
      );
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
        {recoveryNotice && (
          <div className="mb-3 p-3 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-200 text-xs flex items-start space-x-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{recoveryNotice}</span>
          </div>
        )}

        {errorMsg && (
          <div className="mb-4 p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-start space-x-2">
            <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Account Type</Label>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                className={cn(
                  "py-2 px-1.5 rounded-lg border text-xs sm:text-sm font-medium transition-all cursor-pointer",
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
                  "py-2 px-1.5 rounded-lg border text-xs sm:text-sm font-medium transition-all cursor-pointer",
                  selectedRole === "staff"
                    ? "bg-secondary text-primary border-primary ring-1 ring-primary"
                    : "border-border text-muted-foreground hover:bg-neutral-50 dark:hover:bg-neutral-900/50"
                )}
                onClick={() => setValue("role", "staff")}
              >
                Staff Member
              </button>
              <button
                type="button"
                className={cn(
                  "py-2 px-1.5 rounded-lg border text-xs sm:text-sm font-medium transition-all cursor-pointer",
                  selectedRole === "resident"
                    ? "bg-secondary text-primary border-primary ring-1 ring-primary"
                    : "border-border text-muted-foreground hover:bg-neutral-50 dark:hover:bg-neutral-900/50"
                )}
                onClick={() => setValue("role", "resident")}
              >
                Resident / Tenant
              </button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="name">Full Name</Label>
            <div className="relative">
              <User className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground/60" />
              <Input
                id="name"
                placeholder={selectedRole === "resident" ? "Arun Singh" : "Geetha Krishna"}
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
            <Label htmlFor="email">
              {selectedRole === "resident" ? "Email Address" : "Work Email"}
            </Label>
            <div className="relative">
              <Mail className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground/60" />
              <Input
                id="email"
                type="email"
                placeholder={
                  selectedRole === "resident" ? "resident@example.com" : "director@myhostel.com"
                }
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
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="inviteCode">
                  {selectedRole === "resident" ? "Resident Invitation Code" : "Staff Invitation Code"}
                </Label>
                <div className="relative">
                  <Ticket className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground/60" />
                  <Input
                    id="inviteCode"
                    placeholder="INV-XXXXXX"
                    className="pl-9 uppercase"
                    {...register("inviteCode")}
                  />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="hostelId">
                  Hostel / Property ID <span className="text-muted-foreground font-normal">(Optional)</span>
                </Label>
                <div className="relative">
                  <Building className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground/60" />
                  <Input
                    id="hostelId"
                    placeholder="HST-... (auto-detected if omitted)"
                    className="pl-9"
                    {...register("hostelId")}
                  />
                </div>
              </div>
              <p className="text-[11px] text-muted-foreground">
                {selectedRole === "resident"
                  ? "Use the Resident Invitation Code issued for your bed/profile. Your role and property are assigned automatically from the invitation."
                  : "Use the Staff Invitation Code shared by your property owner or admin. Your assigned staff role is locked to that invitation."}
              </p>
              {isMockMode && !isProductionRuntime && (
                <p className="text-[11px] text-muted-foreground">
                  Sandbox mode: invite code is optional locally. In live Firebase mode, obtain an active Invitation Code from your property administrator.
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

          <Button type="submit" className="w-full" isLoading={loading}>
            {selectedRole === "owner"
              ? "Create Hostel Workspace"
              : selectedRole === "resident"
              ? recoveryNotice
                ? "Complete Resident Registration"
                : "Join as Resident"
              : recoveryNotice
              ? "Complete Staff Registration"
              : "Join as Staff Member"}
          </Button>
        </form>

        <div className="mt-6 text-center text-xs text-muted-foreground">
          {isInviteRole ? "Already completed invitation signup?" : "Existing property?"}{" "}
          <Link to="/login" className="text-primary font-semibold hover:underline">
            Login here
          </Link>
        </div>
      </CardContent>
    </Card>
  );
};
