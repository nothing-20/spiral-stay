import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as zod from "zod";
import { signInWithEmailAndPassword, signInWithCustomToken } from "firebase/auth";
import { auth, db } from "../firebase/config";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../components/ui/Card";
import { UserRole } from "../types/user";
import { KeyRound, Mail, AlertTriangle } from "lucide-react";

import { useAuth } from "../hooks/useAuth";

import { getDashboardRoute } from "../utils/navigation";

const loginSchema = zod.object({
  email: zod.string().min(1, "Email is required").email("Please enter a valid email address"),
  password: zod.string().min(6, "Password must be at least 6 characters"),
});

type LoginFormValues = zod.infer<typeof loginSchema>;

export const Login: React.FC = () => {
  const navigate = useNavigate();
  const { updateRole } = useAuth();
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
      const isMockFirebase = import.meta.env.VITE_FIREBASE_API_KEY === undefined || 
                            import.meta.env.VITE_FIREBASE_API_KEY === "mock-api-key" ||
                            !import.meta.env.VITE_FIREBASE_API_KEY;

      const cleanEmail = data.email.toLowerCase();
      const inferredRole: UserRole = (cleanEmail === "owner@hostelos.com" || cleanEmail.includes("owner") || cleanEmail.startsWith("owner")) ? "owner" : "operations";

      if (isMockFirebase) {
        // Mock Authentication Strategy for Demo/Setup
        let role: UserRole = inferredRole;
        let displayName = role === "owner" ? "Geetha Krishna (Owner)" : "Operations Staff";

        if (cleanEmail === "owner@hostelos.com") {
          role = "owner";
          displayName = "Geetha Krishna (Owner)";
        } else if (cleanEmail === "ops@hostelos.com") {
          role = "operations";
          displayName = "Operations Staff";
        }

        // Write mock user data to localStorage so AuthProvider picks it up
        const mockUid = `mock-uid-${data.email.split("@")[0]}`;
        const mockUser = {
          uid: mockUid,
          email: data.email,
          role,
          displayName,
          createdAt: new Date().toISOString(),
        };
        localStorage.setItem(`role_${mockUid}`, role);
        localStorage.setItem(`role_${cleanEmail}`, role);
        localStorage.setItem("hostelos_mock_user", JSON.stringify(mockUser));
        
        await updateRole(role);
        console.log("[AUTH] Mock sign in successful. Resolved role:", role);
        
        window.location.href = getDashboardRoute(role);
        return;
      }

      // Pre-store expected role in localStorage so AuthProvider's onAuthStateChanged receives it immediately
      localStorage.setItem(`role_${cleanEmail}`, inferredRole);

      // Real Firebase Authentication Flow
      const userCredential = await signInWithEmailAndPassword(auth, data.email, data.password);
      const user = userCredential.user;

      localStorage.setItem(`role_${user.uid}`, inferredRole);

      const userDocRef = doc(db, "users", user.uid);
      const userDoc = await getDoc(userDocRef);
      const now = new Date().toISOString();

      let finalRole: UserRole = inferredRole;

      if (userDoc.exists()) {
        const profile = userDoc.data();
        finalRole = (profile.role as UserRole) || inferredRole;

        // Auto-heal owner role if email indicates owner but firestore profile stored operations
        if (inferredRole === "owner" && finalRole !== "owner") {
          finalRole = "owner";
        }

        // Store login activity timestamp and consolidated role in Firestore
        await setDoc(userDocRef, { 
          lastLogin: now,
          email: user.email || data.email,
          role: finalRole,
        }, { merge: true });
      } else {
        // Create user document in Firestore if not already present
        const newProfile = {
          uid: user.uid,
          email: user.email || data.email,
          displayName: user.displayName || data.email.split("@")[0],
          role: inferredRole,
          createdAt: now,
          lastLogin: now,
        };
        await setDoc(userDocRef, newProfile, { merge: true });
        finalRole = inferredRole;
      }

      await updateRole(finalRole);
      const targetRoute = getDashboardRoute(finalRole);
      console.log("[AUTH] Login complete. Redirecting to:", targetRoute);
      navigate(targetRoute, { replace: true });
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || "Invalid credentials. Please verify your email and password.");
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
              <a href="#" className="text-xs text-primary font-medium hover:underline">
                Forgot password?
              </a>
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

        {/* Demo Quick login banner */}
        <div className="mt-6 pt-6 border-t border-border/40 bg-neutral-50 dark:bg-neutral-900/50 p-3 rounded-lg text-[10px] text-muted-foreground space-y-1">
          <span className="font-bold uppercase tracking-wider block text-[9px] mb-1">Developer Sandbox:</span>
          <div>Owner Profile: <span className="font-mono text-primary select-all">owner@hostelos.com</span> (pw: password123)</div>
          <div>Operations Profile: <span className="font-mono text-primary select-all">ops@hostelos.com</span> (pw: password123)</div>
        </div>
      </CardContent>
    </Card>
  );
};
