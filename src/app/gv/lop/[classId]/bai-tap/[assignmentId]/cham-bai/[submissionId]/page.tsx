"use client";

import React from "react";
import { useParams } from "next/navigation";
import { SubmissionGradingWorkspace } from "@/components/lecturer/SubmissionGradingWorkspace";

export default function LecturerSubmissionGradingPage() {
  const params = useParams<{
    classId: string;
    assignmentId: string;
    submissionId: string;
  }>();

  return (
    <SubmissionGradingWorkspace
      classId={params.classId}
      assignmentId={params.assignmentId}
      submissionId={params.submissionId}
      initialFilter="all"
    />
  );
}
