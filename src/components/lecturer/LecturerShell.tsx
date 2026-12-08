"use client";

import React from "react";
import { LayoutDashboard, School, Settings } from "lucide-react";
import { AppShell, type ShellNavItem } from "@/components/ui/AppShell";

const LECTURER_NAV: ShellNavItem[] = [
  {
    href: "/gv",
    label: "Dashboard",
    icon: <LayoutDashboard className="h-4 w-4" />,
    exact: true,
  },
  {
    href: "/gv/lop",
    label: "Lớp học",
    icon: <School className="h-4 w-4" />,
  },
  {
    href: "/gv/cai-dat",
    label: "Cài đặt",
    icon: <Settings className="h-4 w-4" />,
  },
];

export function LecturerShell({
  onRefresh,
  isRefreshing,
  headerSubtitle,
  headerExtra,
  children,
}: {
  onRefresh?: () => void;
  isRefreshing?: boolean;
  headerSubtitle?: string;
  headerExtra?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <AppShell
      roleTitle="Giảng viên"
      roleSubtitle="Không gian giảng dạy & chấm điểm"
      headerSubtitle={headerSubtitle}
      headerExtra={headerExtra}
      settingsHref="/gv/cai-dat"
      navItems={LECTURER_NAV}
      onRefresh={onRefresh}
      isRefreshing={isRefreshing}
    >
      {children}
    </AppShell>
  );
}
