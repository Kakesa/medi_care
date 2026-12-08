import { useState } from "react";
import { Outlet, Navigate } from "react-router-dom";
import { Sidebar } from "./Sidebar";
import { MobileTabBar } from "./MobileTabBar";
import { useAuth } from "@/contexts/AuthContext";
import { PatientSearch } from "@/components/layout/PatientSearch";
import { NotificationDropdown } from "@/components/notifications/NotificationDropdown";
import { roleLabels } from "@/lib/roles";
import { ForcePasswordChange } from "@/components/auth/ForcePasswordChange";

export function DashboardLayout() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  if (isLoading) {
    return <div className="flex h-screen items-center justify-center px-6 text-center">Chargement...</div>;
  }

  if (!isAuthenticated) {
    return <Navigate to="/login" replace />;
  }

  if (user?.mustChangePassword) {
    return <ForcePasswordChange />;
  }

  return (
    <div className="min-h-screen bg-background">
      <Sidebar collapsed={sidebarCollapsed} onCollapsedChange={setSidebarCollapsed} />
      <MobileTabBar />

      <div className={`min-w-0 transition-[padding] duration-300 ${sidebarCollapsed ? "md:pl-20" : "md:pl-64"}`}>
        <header className="sticky top-0 z-30 flex min-h-16 items-center gap-2 border-b border-border bg-background/95 px-3 pt-[env(safe-area-inset-top)] backdrop-blur sm:gap-4 sm:px-6">
          <div className="min-w-0 flex-1 sm:hidden">
            <p className="truncate text-sm font-semibold">{user?.organization?.name || "HopeCare"}</p>
            <p className="truncate text-xs text-muted-foreground">{roleLabels[user?.role || "PATIENT"]}</p>
          </div>

          <PatientSearch />

          <div className="ml-auto flex items-center gap-2 sm:gap-4">
            <NotificationDropdown />

            <div className="flex items-center gap-3">
              {user?.avatar ? (
                <img
                  src={user.avatar}
                  alt=""
                  className="h-9 w-9 rounded-full object-cover"
                />
              ) : (
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary font-semibold text-primary-foreground">
                  {user?.firstName?.[0]}{user?.lastName?.[0]}
                </div>
              )}
              <div className="hidden md:block">
                <p className="text-sm font-medium">{user?.firstName} {user?.lastName}</p>
                <p className="text-xs text-muted-foreground">
                  {roleLabels[user?.role || "PATIENT"]}
                  {user?.organization?.name ? ` · ${user.organization.name}` : ""}
                </p>
              </div>
            </div>
          </div>
        </header>

        <main className="app-main min-w-0 p-4 pb-24 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
