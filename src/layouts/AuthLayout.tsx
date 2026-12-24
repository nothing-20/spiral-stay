import React from "react";
import { Outlet, Navigate, Link } from "react-router-dom";
import { useAuth } from "../hooks/useAuth";
import { useTheme } from "../hooks/useTheme";
import { Moon, Sun, Monitor, Building2, ArrowLeft } from "lucide-react";
import { Button } from "../components/ui/Button";
import { Dropdown, DropdownTrigger, DropdownMenu, DropdownItem } from "../components/ui/Dropdown";

import { getDashboardRoute } from "../utils/navigation";

export const AuthLayout: React.FC = () => {
  const { isAuthenticated, user, loading, profileLoading } = useAuth();
  const { theme, setTheme } = useTheme();

  // If already authenticated, redirect to their respective dashboard
  if (!loading && !profileLoading && isAuthenticated && user) {
    return <Navigate to={getDashboardRoute(user.role)} replace />;
  }

  return (
    <div className="app-viewport-shell w-full flex overflow-hidden bg-background text-foreground transition-colors duration-200 safe-area-inset-top">
      {/* Top-left mobile/compact back button */}
      <div className="fixed top-3 left-3 z-50 lg:hidden safe-area-inset-top">
        <Link
          to="/"
          aria-label="Back to home"
          className="h-9 w-9 rounded-full border border-border/60 bg-card/85 backdrop-blur flex items-center justify-center text-foreground hover:bg-muted shadow-sm"
        >
          <ArrowLeft className="h-4 w-4" />
        </Link>
      </div>

      {/* Top absolute theme button */}
      <div className="fixed top-3 right-3 sm:top-4 sm:right-4 z-50 safe-area-inset-top">
        <Dropdown>
          <DropdownTrigger asChild>
            <Button variant="ghost" size="icon" className="rounded-full bg-card/85 backdrop-blur border border-border/40">
              {theme === "dark" ? (
                <Moon className="h-4 w-4" />
              ) : theme === "light" ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Monitor className="h-4 w-4" />
              )}
            </Button>
          </DropdownTrigger>
          <DropdownMenu align="right">
            <DropdownItem onClick={() => setTheme("light")} className="flex items-center space-x-2">
              <Sun className="h-4 w-4" /> <span>Light</span>
            </DropdownItem>
            <DropdownItem onClick={() => setTheme("dark")} className="flex items-center space-x-2">
              <Moon className="h-4 w-4" /> <span>Dark</span>
            </DropdownItem>
            <DropdownItem onClick={() => setTheme("system")} className="flex items-center space-x-2">
              <Monitor className="h-4 w-4" /> <span>System</span>
            </DropdownItem>
          </DropdownMenu>
        </Dropdown>
      </div>

      {/* Left side: Premium Branding Info */}
      <div className="hidden lg:flex lg:w-1/2 bg-neutral-950 dark:bg-neutral-900 text-white p-12 flex-col justify-between relative overflow-hidden border-r border-neutral-800">
        {/* Subtle grid pattern overlay */}
        <div className="absolute inset-0 opacity-[0.03] pointer-events-none bg-[linear-gradient(to_right,#808080_1px,transparent_1px),linear-gradient(to_bottom,#808080_1px,transparent_1px)] bg-[size:24px_24px]" />
        
        {/* Soft Radial Ambient Glow */}
        <div className="absolute top-[-20%] left-[-20%] w-[80%] h-[80%] rounded-full bg-neutral-800/40 dark:bg-neutral-700/20 blur-[120px] pointer-events-none" />

        <div className="flex items-center space-x-3 relative z-10">
          <div className="bg-white/10 p-2 rounded-lg backdrop-blur-md border border-white/20">
            <Building2 className="h-6 w-6 text-white" />
          </div>
          <span className="font-display font-bold text-xl tracking-tight">Spiral Stay</span>
        </div>

        <div className="relative z-10 max-w-md">
          <h1 className="font-display text-4xl font-semibold tracking-tight leading-none mb-6">
            The Modern Operating System for Hostels & PGs.
          </h1>
          <p className="text-neutral-400 text-base leading-relaxed">
            Replace manual registers, spreadsheet hacks, and scattered WhatsApp chats. 
            HostelOS unifies operations, resident communications, rent accounting, and staff task management in one secure, commercial-grade platform.
          </p>
        </div>

        <div className="text-xs text-neutral-500 relative z-10">
          © {new Date().getFullYear()} HostelOS Inc. All rights reserved. Built for professional property operators.
        </div>
      </div>

      {/* Right side: Keyboard-Aware Independently Scrollable Auth Viewport */}
      <div
        data-app-scroll-region="auth"
        className="w-full lg:w-1/2 h-full min-h-0 overflow-y-auto overscroll-y-contain relative"
      >
        {/* Soft Ambient light background element */}
        <div className="fixed lg:absolute top-[80%] right-[80%] w-[50%] h-[50%] rounded-full bg-neutral-200/40 dark:bg-neutral-800/10 blur-[80px] pointer-events-none" />

        <div className="min-h-full flex flex-col justify-center items-center px-4 py-12 sm:p-10 pb-[calc(2rem+env(safe-area-inset-bottom,0px)+var(--keyboard-height,0px))] relative z-10">
          <div className="w-full max-w-md my-auto">
            <div className="flex items-center space-x-2.5 mb-4 sm:mb-8 lg:hidden justify-center">
              <Building2 className="h-6 w-6 text-primary" />
              <span className="font-display font-bold text-xl sm:text-2xl tracking-tight">Spiral Stay</span>
            </div>
            <Outlet />
          </div>
        </div>
      </div>
    </div>
  );
};
