import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as zod from "zod";
import { createUserWithEmailAndPassword, updateProfile } from "firebase/auth";
import { auth, db } from "../firebase/config";
import { doc, setDoc } from "firebase/firestore";
import { Button } from "../components/ui/Button";
import { Input } from "../components/ui/Input";
import { Label } from "../components/ui/Label";
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from "../components/ui/Card";
import { UserRole } from "../types/user";
import { Mail, KeyRound, Building, User, ShieldAlert } from "lucide-react";
import { cn } from "../utils/cn";

import { useAuth } from "../hooks/useAuth";

import { getDashboardRoute } from "../utils/navigation";

const registerSchema = zod.object({
  name: zod.string().min(2, "Full name must be at least 2 characters"),
  email: zod.string().min(1, "Email is required").email("Please enter a valid email address"),
  hostelName: zod.string().min(3, "Hostel/PG name must be at least 3 characters"),
  password: zod.string().min(6, "Password must be at least 6 characters"),
  role: zod.enum(["owner", "operations"]),
});

type RegisterFormValues = zod.infer<typeof registerSchema>;

export const Register: React.FC = () => {
  const navigate = useNavigate();
  const { updateRole } = useAuth();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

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
      password: "",
      role: "owner",
    },
  });

  const selectedRole = watch("role");

  const onSubmit = async (data: RegisterFormValues) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const isMockFirebase = import.meta.env.VITE_FIREBASE_API_KEY === undefined || 
                            import.meta.env.VITE_FIREBASE_API_KEY === "mock-api-key" ||
                            !import.meta.env.VITE_FIREBASE_API_KEY;

      const cleanEmail = data.email.toLowerCase();
      localStorage.setItem("pending_registration_role", data.role);
      localStorage.setItem(`role_${cleanEmail}`, data.role);

      if (isMockFirebase) {
        // Mock Registration Strategy
        const mockUid = `mock-uid-${data.email.split("@")[0]}`;
        const mockUser = {
          uid: mockUid,
          email: data.email,
          role: data.role,
          displayName: data.name,
          createdAt: new Date().toISOString(),
        };
        localStorage.setItem(`role_${mockUid}`, data.role);
        localStorage.setItem("hostelos_mock_user", JSON.stringify(mockUser));
        await updateRole(data.role);
        console.log("[AUTH] Mock registration completed. Resolved role:", data.role);
        window.location.href = getDashboardRoute(data.role);
        return;
      }

      // 1. Create account with Firebase Auth
      const userCredential = await createUserWithEmailAndPassword(auth, data.email, data.password);
      const firebaseUser = userCredential.user;

      localStorage.setItem(`role_${firebaseUser.uid}`, data.role);

      // 2. Set user displayName
      await updateProfile(firebaseUser, {
        displayName: data.name,
      });

      // 3. Write User Profile & Role to Firestore
      const profilePayload = {
        uid: firebaseUser.uid,
        email: data.email,
        displayName: data.name,
        role: data.role,
        hostelName: data.hostelName,
        createdAt: new Date().toISOString(),
        lastLogin: new Date().toISOString(),
      };

      await setDoc(doc(db, "users", firebaseUser.uid), profilePayload, { merge: true });

      // Sync AuthContext role state
      await updateRole(data.role);

      // Redirect to correct dashboard
      const targetRoute = getDashboardRoute(data.role);
      console.log("[AUTH] Registration complete. Redirecting to:", targetRoute);
      navigate(targetRoute, { replace: true });
    } catch (err: any) {
      console.error(err);
      setErrorMsg(err.message || "Failed to register property operator. Please check inputs.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="border-border/60 shadow-premium">
      <CardHeader className="space-y-1">
        <CardTitle className="text-2xl font-display font-semibold tracking-tight text-center">
          Property Onboarding
        </CardTitle>
        <CardDescription className="text-center text-muted-foreground">
          Deploy HostelOS core system for your Hostel/PG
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
          
          {/* Role Toggle Selector */}
          <div className="space-y-1.5">
            <Label>Operator Scope</Label>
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
                Operations Staff
              </button>
            </div>
          </div>

          {/* Full Name */}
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

          {/* Email */}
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

          {/* Hostel Name */}
          <div className="space-y-1.5">
            <Label htmlFor="hostelName">Hostel / PG Brand Name</Label>
            <div className="relative">
              <Building className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground/60" />
              <Input
                id="hostelName"
                placeholder="HostelOS Premium Residency"
                className="pl-9"
                error={!!errors.hostelName}
                {...register("hostelName")}
              />
            </div>
            {errors.hostelName && (
              <p className="text-xs text-destructive mt-1 font-medium">{errors.hostelName.message}</p>
            )}
          </div>

          {/* Password */}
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
            Provision New Core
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
