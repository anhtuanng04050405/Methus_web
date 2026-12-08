import React from "react";
import { RoleGuard } from "@/components/ui/RoleGuard";

export default function LecturerLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return <RoleGuard requiredRole="lecturer">{children}</RoleGuard>;
}
