import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as zod from "zod";
import { signInWithEmailAndPassword, signOut } from "firebase/auth";
import { auth, db } from "../firebase/config";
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

      if (isMockMode || !auth || !db) {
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
      const userCredential = await signInWithEmailAndPassword(auth, data.email, data.password);
      const firebaseUser = userCredential.user;

      const userDocRef = doc(db, "users", firebaseUser.uid);
      const userDoc = await getDoc(userDocRef);
      const now = new Date().toISOString();

      if (!userDoc.exists()) {
        await signOut(auth);
        setErrorMsg(
          "No hostel profile found for this account. Please register a new hostel or use a staff invite."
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
          <div className="mb-4 p-3 rounded-lg bg-destructive/10 border border-destructive/20 text-destructive text-xs flex items-center space-x-2">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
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
              <Link to="/register" className="text-xs text-primary font-medium hover:underline">
                Create account
              </Link>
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

        <div className="mt-6 text-center text-xs text-muted-foreground">
          New property?{" "}
          <Link to="/register" className="text-primary font-semibold hover:underline">
            Register your Hostel
          </Link>
        </div>

        {isMockMode && (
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
