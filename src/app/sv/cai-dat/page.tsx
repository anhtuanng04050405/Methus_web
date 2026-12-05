"use client";

import React from "react";
import { StudentShell } from "@/components/student/StudentShell";
import { AccountSettingsView } from "@/components/settings/AccountSettingsView";

export default function StudentSettingsPage() {
  return (
    <StudentShell>
      <AccountSettingsView />
    </StudentShell>
  );
}
