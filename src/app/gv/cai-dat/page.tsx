"use client";

import React from "react";
import { LecturerShell } from "@/components/lecturer/LecturerShell";
import { AccountSettingsView } from "@/components/settings/AccountSettingsView";

export default function LecturerSettingsPage() {
  return (
    <LecturerShell>
      <AccountSettingsView />
    </LecturerShell>
  );
}
