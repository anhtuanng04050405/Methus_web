import { getSupabaseClient } from "../supabase/client";
import {
  type InterviewQuestionRecord,
  interviewRecordFromMap,
} from "../models/interview";

function isMissingSchemaError(error: unknown): boolean {
  const err = error as { code?: string; message?: string } | null;
  const msg = `${err?.code ?? ""} ${err?.message ?? String(error)}`;
  return (
    msg.includes("PGRST205") ||
    msg.includes("PGRST204") ||
    msg.includes("42P01") ||
    msg.includes("42703")
  );
}

export const interviewAnswersService = {
  async getBySubmission(
    submissionId: string
  ): Promise<InterviewQuestionRecord[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("interview_answers")
      .select()
      .eq("submission_id", submissionId)
      .order("question_number", { ascending: true });

    if (error) {
      if (isMissingSchemaError(error)) return [];
      throw error;
    }
    return (data ?? []).map((r) =>
      interviewRecordFromMap(r as Record<string, unknown>)
    );
  },

  async upsertAnswers(params: {
    submissionId: string;
    records: InterviewQuestionRecord[];
  }): Promise<InterviewQuestionRecord[]> {
    if (params.records.length === 0) return [];
    const payload = params.records.map((r) => ({
      submission_id: params.submissionId,
      question_number: r.number,
      question_text: r.question,
      ...(r.studentAnswer && r.studentAnswer.trim()
        ? { student_answer: r.studentAnswer.trim() }
        : {}),
    }));

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("interview_answers")
      .upsert(payload, { onConflict: "submission_id,question_number" })
      .select()
      .order("question_number", { ascending: true });

    if (error) {
      if (isMissingSchemaError(error)) return params.records;
      throw error;
    }
    return (data ?? []).map((r) =>
      interviewRecordFromMap(r as Record<string, unknown>)
    );
  },

  async reviewAnswer(params: {
    submissionId: string;
    questionNumber: number;
    questionText: string;
    isCorrect?: boolean | null;
    expectedAnswer?: string | null;
    lecturerFeedback?: string | null;
  }): Promise<InterviewQuestionRecord | null> {
    const payload: Record<string, unknown> = {
      submission_id: params.submissionId,
      question_number: params.questionNumber,
      question_text: params.questionText,
    };
    if (params.isCorrect !== undefined) payload.is_correct = params.isCorrect;
    if (params.expectedAnswer !== undefined) {
      payload.expected_answer =
        params.expectedAnswer && params.expectedAnswer.trim()
          ? params.expectedAnswer.trim()
          : null;
    }
    if (params.lecturerFeedback !== undefined) {
      payload.lecturer_feedback =
        params.lecturerFeedback && params.lecturerFeedback.trim()
          ? params.lecturerFeedback.trim()
          : null;
    }

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("interview_answers")
      .upsert(payload, { onConflict: "submission_id,question_number" })
      .select()
      .single();

    if (error) {
      if (isMissingSchemaError(error)) return null;
      throw error;
    }
    return interviewRecordFromMap(data as Record<string, unknown>);
  },
};
