"use client";

import AdminNavbar from "@/components/admin/layout/AdminNavbar";
import { RoleGuard } from "@/components/auth/RoleGuard";
import React from "react";

export default function AdminLayoutClient({
  children,
}: {
  children: React.ReactNode;
}) {
  // Apply the orange admin theme to <body> too, so modals rendered through portals match.
  React.useEffect(() => {
    document.body.classList.add("theme-admin");
    return () => document.body.classList.remove("theme-admin");
  }, []);

  return (
    <RoleGuard roles={["Admin"]}>
      <div className="theme-admin">
        <AdminNavbar />

        {/* Main Content */}
        <main
          className="pt-16 min-h-screen bg-gradient-to-b from-orange-50/60 via-[#fffaf5] to-white transition-[margin-left] duration-200 ease-out"
          style={{ marginLeft: "var(--admin-sidebar-w, 248px)" }}
        >
          <div className="w-full h-full p-4 lg:p-6">{children}</div>
        </main>
      </div>
    </RoleGuard>
  );
}
