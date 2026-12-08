import { getSupabaseClient } from "../supabase/client";
import { type SubmissionModel, submissionFromMap } from "../models/domain";

const SELECT_WITH_INTERVIEW =
  "*, student:profiles!student_id(*), interview_answers(*)";
const SELECT_LEGACY = "*, student:profiles!student_id(*)";

function isMissingSchemaError(error: unknown): boolean {
  const err = error as { code?: string; message?: string } | null;
  const msg = `${err?.code ?? ""} ${err?.message ?? String(error)}`;
  return (
    msg.includes("PGRST204") ||
    msg.includes("PGRST205") ||
    msg.includes("PGRST200") ||
    msg.includes("42703") ||
    msg.includes("42P01")
  );
}

function serializeContentForDb(content?: string | null): unknown {
  if (content == null) return null;
  const trimmed = content.trim();
  if (!trimmed) return null;
  if (
    (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
    (trimmed.startsWith("[") && trimmed.endsWith("]"))
  ) {
    try {
      return JSON.parse(trimmed) as unknown;
    } catch {
      // Fall back to wrapping plain text as a JSONB object
    }
  }
  return { text: trimmed };
}

export const submissionsService = {
  async getById(id: string): Promise<SubmissionModel | null> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("submissions")
      .select(SELECT_WITH_INTERVIEW)
      .eq("id", id)
      .maybeSingle();

    if (!error) {
      return data ? submissionFromMap(data as Record<string, unknown>) : null;
    }
    if (!isMissingSchemaError(error)) throw error;

    const { data: fb, error: fbErr } = await supabase
      .from("submissions")
      .select(SELECT_LEGACY)
      .eq("id", id)
      .maybeSingle();
    if (fbErr) throw fbErr;
    return fb ? submissionFromMap(fb as Record<string, unknown>) : null;
  },

  async getByAssignment(assignmentId: string): Promise<SubmissionModel[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("submissions")
      .select(SELECT_WITH_INTERVIEW)
      .eq("assignment_id", assignmentId)
      .order("submitted_at", { ascending: false });

    if (!error) {
      return (data ?? []).map((r) =>
        submissionFromMap(r as Record<string, unknown>)
      );
    }
    if (!isMissingSchemaError(error)) throw error;

    const { data: fb, error: fbErr } = await supabase
      .from("submissions")
      .select(SELECT_LEGACY)
      .eq("assignment_id", assignmentId)
      .order("submitted_at", { ascending: false });
    if (fbErr) throw fbErr;
    return (fb ?? []).map((r) =>
      submissionFromMap(r as Record<string, unknown>)
    );
  },

  async getByAssignments(assignmentIds: string[]): Promise<SubmissionModel[]> {
    if (assignmentIds.length === 0) return [];
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("submissions")
      .select(SELECT_WITH_INTERVIEW)
      .in("assignment_id", assignmentIds)
      .order("submitted_at", { ascending: false });

    if (!error) {
      return (data ?? []).map((r) =>
        submissionFromMap(r as Record<string, unknown>)
      );
    }
    if (!isMissingSchemaError(error)) throw error;

    const { data: fb, error: fbErr } = await supabase
      .from("submissions")
      .select(SELECT_LEGACY)
      .in("assignment_id", assignmentIds)
      .order("submitted_at", { ascending: false });
    if (fbErr) throw fbErr;
    return (fb ?? []).map((r) =>
      submissionFromMap(r as Record<string, unknown>)
    );
  },

  async getByAssignmentAndStudent(params: {
    assignmentId: string;
    studentId: string;
  }): Promise<SubmissionModel | null> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("submissions")
      .select(SELECT_WITH_INTERVIEW)
      .eq("assignment_id", params.assignmentId)
      .eq("student_id", params.studentId)
      .maybeSingle();

    if (!error) {
      return data ? submissionFromMap(data as Record<string, unknown>) : null;
    }
    if (!isMissingSchemaError(error)) throw error;

    const { data: fb, error: fbErr } = await supabase
      .from("submissions")
      .select(SELECT_LEGACY)
      .eq("assignment_id", params.assignmentId)
      .eq("student_id", params.studentId)
      .maybeSingle();
    if (fbErr) throw fbErr;
    return fb ? submissionFromMap(fb as Record<string, unknown>) : null;
  },

  async getByStudent(studentId: string): Promise<SubmissionModel[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("submissions")
      .select("*, interview_answers(*)")
      .eq("student_id", studentId)
      .order("submitted_at", { ascending: false });

    if (!error) {
      return (data ?? []).map((r) =>
        submissionFromMap(r as Record<string, unknown>)
      );
    }
    if (!isMissingSchemaError(error)) throw error;

    const { data: fb, error: fbErr } = await supabase
      .from("submissions")
      .select()
      .eq("student_id", studentId)
      .order("submitted_at", { ascending: false });
    if (fbErr) throw fbErr;
    return (fb ?? []).map((r) =>
      submissionFromMap(r as Record<string, unknown>)
    );
  },

  async create(params: {
    assignmentId: string;
    studentId: string;
    content?: string | null;
    quizAnswers?: unknown;
    autoScore?: number;
    submitReason?: string | null;
    interviewCompleted?: boolean;
    focusViolations?: number;
    vivaUnderstandingPct?: number | null;
  }): Promise<SubmissionModel> {
    const supabase = getSupabaseClient();
    const basePayload: Record<string, unknown> = {
      assignment_id: params.assignmentId,
      student_id: params.studentId,
    };
    const serializedContent = serializeContentForDb(params.content);
    if (serializedContent != null) {
      basePayload.content = serializedContent;
    }

    const v2Payload: Record<string, unknown> = { ...basePayload };
    if (params.quizAnswers !== undefined) {
      v2Payload.quiz_answers = params.quizAnswers;
    }
    if (params.autoScore !== undefined) {
      v2Payload.auto_score = params.autoScore;
    }
    if (params.submitReason && params.submitReason.trim()) {
      v2Payload.submit_reason = params.submitReason.trim();
    }
    if (params.interviewCompleted !== undefined) {
      v2Payload.interview_completed = params.interviewCompleted;
    }

    const v8Payload: Record<string, unknown> = { ...v2Payload };
    if (typeof params.focusViolations === "number") {
      v8Payload.focus_violations = params.focusViolations;
    }
    if (typeof params.vivaUnderstandingPct === "number") {
      v8Payload.viva_understanding_pct = params.vivaUnderstandingPct;
    }

    const { data, error } = await supabase
      .from("submissions")
      .insert(v8Payload)
      .select()
      .single();

    if (!error) {
      return submissionFromMap(data as Record<string, unknown>);
    }
    if (!isMissingSchemaError(error)) throw error;

    const { data: v2Data, error: v2Err } = await supabase
      .from("submissions")
      .insert(v2Payload)
      .select()
      .single();

    if (!v2Err) {
      return submissionFromMap(v2Data as Record<string, unknown>);
    }
    if (!isMissingSchemaError(v2Err)) throw v2Err;

    const { data: fb, error: fbErr } = await supabase
      .from("submissions")
      .insert(basePayload)
      .select()
      .single();
    if (fbErr) throw fbErr;
    return submissionFromMap(fb as Record<string, unknown>);
  },

  async update(
    id: string,
    params: {
      content?: string | null;
      score?: number;
      feedback?: string | null;
      quizAnswers?: unknown;
      autoScore?: number;
      submitReason?: string | null;
      interviewCompleted?: boolean;
      interviewScore?: number;
      interviewAiFeedback?: string | null;
      essayScore?: number;
      focusViolations?: number;
      vivaUnderstandingPct?: number;
    }
  ): Promise<SubmissionModel> {
    const supabase = getSupabaseClient();
    const basePayload: Record<string, unknown> = {};
    if (params.content !== undefined) {
      basePayload.content = serializeContentForDb(params.content);
    }
    if (params.score !== undefined) basePayload.score = params.score;
    if (params.feedback !== undefined) {
      basePayload.feedback =
        params.feedback && params.feedback.trim()
          ? params.feedback.trim()
          : null;
    }

    const v2Payload: Record<string, unknown> = { ...basePayload };
    if (params.quizAnswers !== undefined) {
      v2Payload.quiz_answers = params.quizAnswers;
    }
    if (params.autoScore !== undefined) v2Payload.auto_score = params.autoScore;
    if (params.submitReason !== undefined) {
      v2Payload.submit_reason = params.submitReason;
    }
    if (params.interviewCompleted !== undefined) {
      v2Payload.interview_completed = params.interviewCompleted;
    }
    if (params.interviewScore !== undefined) {
      v2Payload.interview_score = params.interviewScore;
    }
    if (params.interviewAiFeedback !== undefined) {
      v2Payload.interview_ai_feedback =
        params.interviewAiFeedback && params.interviewAiFeedback.trim()
          ? params.interviewAiFeedback.trim()
          : null;
    }

    const v8Payload: Record<string, unknown> = { ...v2Payload };
    if (params.essayScore !== undefined) v8Payload.essay_score = params.essayScore;
    if (params.focusViolations !== undefined) {
      v8Payload.focus_violations = params.focusViolations;
    }
    if (params.vivaUnderstandingPct !== undefined) {
      v8Payload.viva_understanding_pct = params.vivaUnderstandingPct;
    }

    const { data, error } = await supabase
      .from("submissions")
      .update(v8Payload)
      .eq("id", id)
      .select(SELECT_WITH_INTERVIEW)
      .single();

    if (!error) {
      return submissionFromMap(data as Record<string, unknown>);
    }
    if (!isMissingSchemaError(error)) throw error;

    const { data: v2Data, error: v2Err } = await supabase
      .from("submissions")
      .update(v2Payload)
      .eq("id", id)
      .select(SELECT_WITH_INTERVIEW)
      .single();
    if (!v2Err) {
      return submissionFromMap(v2Data as Record<string, unknown>);
    }
    if (!isMissingSchemaError(v2Err)) throw v2Err;

    const { data: fb, error: fbErr } = await supabase
      .from("submissions")
      .update(basePayload)
      .eq("id", id)
      .select(SELECT_LEGACY)
      .single();
    if (fbErr) throw fbErr;
    return submissionFromMap(fb as Record<string, unknown>);
  },

  async gradeSubmission(
    id: string,
    params: { score: number; feedback?: string; interviewScore?: number }
  ): Promise<SubmissionModel> {
    return this.update(id, {
      score: params.score,
      feedback: params.feedback ?? "",
      interviewScore: params.interviewScore,
    });
  },
};
