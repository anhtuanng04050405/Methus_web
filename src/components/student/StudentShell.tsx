"use client";

import React from "react";
import {
  LayoutDashboard,
  GraduationCap,
  BookOpenCheck,
  Settings,
} from "lucide-react";
import { AppShell, type ShellNavItem } from "@/components/ui/AppShell";

const STUDENT_NAV: ShellNavItem[] = [
  {
    href: "/sv",
    label: "Tổng quan",
    icon: <LayoutDashboard className="h-4 w-4" />,
    exact: true,
  },
  {
    href: "/sv/lop",
    label: "Lớp học",
    icon: <GraduationCap className="h-4 w-4" />,
  },
  {
    href: "/sv/cau-sai",
    label: "Câu sai",
    icon: <BookOpenCheck className="h-4 w-4" />,
  },
  {
    href: "/sv/cai-dat",
    label: "Cài đặt",
    icon: <Settings className="h-4 w-4" />,
  },
];

export function StudentShell({
  onRefresh,
  isRefreshing,
  children,
}: {
  onRefresh?: () => void;
  isRefreshing?: boolean;
  children: React.ReactNode;
}) {
  return (
    <AppShell
      roleTitle="Sinh viên"
      roleSubtitle="Không gian học tập & làm bài thi"
      settingsHref="/sv/cai-dat"
      navItems={STUDENT_NAV}
      onRefresh={onRefresh}
      isRefreshing={isRefreshing}
    >
      {children}
    </AppShell>
  );
}
