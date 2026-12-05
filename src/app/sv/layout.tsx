import React from "react";
import { RoleGuard } from "@/components/ui/RoleGuard";

export default function StudentLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <RoleGuard requiredRole="student">{children}</RoleGuard>;
}
