import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as zod from "zod";
import { sendPasswordResetEmail, signInWithEmailAndPassword, signOut } from "firebase/auth";
import { auth, db, isProductionRuntime } from "../firebase/config";
import { doc, getDoc, updateDoc } from "firebase/firestore";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../components/ui/Card";
import { UserProfile, UserRole } from "../types/user";
import { KeyRound, Mail, AlertTriangle } from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { getMockAccounts } from "../app/AuthProvider";
import { getDashboardRoute } from "../utils/navigation";

const loginSchema = zod.object({
  email: zod.string().min(1, "Email is required").email("Please enter a valid email address"),
  password: zod.string().min(6, "Password must be at least 6 characters"),
});

type LoginFormValues = zod.infer<typeof loginSchema>;

export const Login: React.FC = () => {
  const navigate = useNavigate();
  const { isMockMode, setSessionUser } = useAuth();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [resetEmail, setResetEmail] = useState("");
  const [showReset, setShowReset] = useState(false);
  const [loading, setLoading] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const onSubmit = async (data: LoginFormValues) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const cleanEmail = data.email.trim().toLowerCase();

      if (isProductionRuntime && (!auth || !db)) {
        setErrorMsg("Production Firebase Authentication is not configured.");
        return;
      }

      if (isMockMode && !isProductionRuntime && (!auth || !db)) {
        const accounts = getMockAccounts();
        const matched = accounts.find((acc) => acc.email.toLowerCase() === cleanEmail);

        if (!matched) {
          setErrorMsg(
            "No sandbox account found for this email. Use owner@hostelos.com, ops@hostelos.com, or register a new account."
          );
          return;
        }

        const mockUser: UserProfile = {
          uid: matched.uid,
          email: matched.email,
          role: matched.role,
          displayName: matched.displayName,
          linkedStudentId: matched.linkedStudentId,
          hostelId: "H-101",
          createdAt: matched.createdAt,
        };

        setSessionUser(mockUser);
        navigate(getDashboardRoute(mockUser.role), { replace: true });
        return;
      }

      // Live Firebase Authentication Flow
      if (!auth || !db) {
        setErrorMsg(
          "Firebase authentication is unavailable. Please verify production environment variables."
        );
        return;
      }

      const userCredential = await signInWithEmailAndPassword(auth, data.email, data.password);
      const firebaseUser = userCredential.user;

      const userDocRef = doc(db, "users", firebaseUser.uid);
      const userDoc = await getDoc(userDocRef);
      const now = new Date().toISOString();

      if (!userDoc.exists()) {
        await signOut(auth);
        setErrorMsg(
          "No hostel profile found for this account yet. Use your Invitation Code on the registration page (with this same email & password) to finish linking your workspace."
        );
        return;
      }

      const profileData = userDoc.data() as Omit<UserProfile, "uid">;
      if (profileData.status === "disabled") {
        await signOut(auth);
        setErrorMsg("Your operator account has been disabled by the property owner.");
        return;
      }

      const finalRole: UserRole = (profileData.role as UserRole) || "operations";
      await updateDoc(userDocRef, { lastLogin: now }).catch(() => {
        // Non-critical login timestamp update
      });

      setSessionUser({
        uid: firebaseUser.uid,
        ...profileData,
        email: firebaseUser.email || profileData.email || cleanEmail,
        role: finalRole,
        lastLogin: now,
      });

      navigate(getDashboardRoute(finalRole), { replace: true });
    } catch (err: unknown) {
      console.error(err);
      setErrorMsg(err instanceof Error ? err.message : "Invalid credentials. Please verify your email and password.");
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    const clean = resetEmail.trim().toLowerCase();
    if (!clean || !clean.includes("@")) {
      setErrorMsg("Please enter a valid account email address.");
      return;
    }
    if (!auth) {
      setInfoMsg("Sandbox mode active — password reset emails require Firebase Authentication in cloud mode.");
      return;
    }
    try {
      await sendPasswordResetEmail(auth, clean);
      setInfoMsg("If an account exists for that email, a password reset link has been sent.");
      setShowReset(false);
    } catch {
      // Anti-enumeration: always return neutral confirmation message
      setInfoMsg("If an account exists for that email, a password reset link has been sent.");
      setShowReset(false);
    }
  };

  return (
    <Card className="border-border/60 shadow-premium">
      <CardHeader className="space-y-1">
        <CardTitle className="text-2xl font-display font-semibold tracking-tight text-center">
          Operator Login
        </CardTitle>
        <CardDescription className="text-center text-muted-foreground">
          Enter your system credentials to access your dashboard
        </CardDescription>
      </CardHeader>
      <CardContent>
        {errorMsg && (
          <div className="mb-4 p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-start space-x-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <span className="block">{errorMsg}</span>
              {errorMsg.includes("Invitation Code") && (
                <Link to="/register?type=staff" className="inline-block font-semibold underline">
                  Finish setup with Invitation Code
                </Link>
              )}
            </div>
          </div>
        )}
        {infoMsg && (
          <div className="mb-4 p-3 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-300 text-xs">
            {infoMsg}
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="email">Email address</Label>
            <div className="relative">
              <Mail className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground/60" />
              <Input
                id="email"
                type="email"
                placeholder="operator@hostelos.com"
                className="pl-9"
                error={!!errors.email}
                {...register("email")}
              />
            </div>
            {errors.email && (
              <p className="text-xs text-destructive mt-1 font-medium">{errors.email.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex justify-between items-center">
              <Label htmlFor="password">Password</Label>
              <button
                type="button"
                onClick={() => setShowReset((v) => !v)}
                className="text-xs text-primary font-medium hover:underline"
              >
                {showReset ? "Hide reset" : "Forgot password?"}
              </button>
            </div>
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
            Sign In to Workspace
          </Button>
        </form>

        {showReset && (
          <form onSubmit={(e) => void handlePasswordReset(e)} className="mt-4 p-3 rounded-xl border border-border bg-muted/30 space-y-2">
            <Label htmlFor="reset-email" className="text-xs">Account Recovery Email</Label>
            <div className="flex flex-col sm:flex-row gap-2">
              <Input
                id="reset-email"
                type="email"
                value={resetEmail}
                onChange={(e) => setResetEmail(e.target.value)}
                placeholder="you@example.com"
                className="h-9 text-xs"
              />
              <Button type="submit" size="sm" variant="outline" className="h-9 text-xs shrink-0">
                Send Reset Link
              </Button>
            </div>
          </form>
        )}

        <div className="mt-6 text-center text-xs text-muted-foreground">
          New property?{" "}
          <Link to="/register" className="text-primary font-semibold hover:underline">
            Register your Hostel
          </Link>
        </div>

        {isMockMode && !isProductionRuntime && (
          <div className="mt-6 pt-6 border-t border-border/40 bg-neutral-50 dark:bg-neutral-900/50 p-3 rounded-lg text-[10px] text-muted-foreground space-y-1">
            <span className="font-bold uppercase tracking-wider block text-[9px] mb-1">
              Developer Sandbox (Mock Mode):
            </span>
            <div>
              Owner Profile: <span className="font-mono text-primary select-all">owner@hostelos.com</span> (any 6+ char pw)
            </div>
            <div>
              Operations Profile: <span className="font-mono text-primary select-all">ops@hostelos.com</span> (any 6+ char pw)
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
};
