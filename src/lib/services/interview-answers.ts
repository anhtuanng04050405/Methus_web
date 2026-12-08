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

    // Payload đầy đủ cho schema v8 (hỗ trợ nhiều ảnh viết tay + 4 ý Đúng/Sai + OCR)
    const fullPayload = params.records.map((r) => ({
      submission_id: params.submissionId,
      question_number: r.number,
      question_text: r.question,
      mode: r.mode ?? "repeat_objective",
      source_question_number: r.sourceQuestions?.[0] ?? null,
      source_question_type: r.sourceQuestionType ?? null,
      sub_statements: r.subStatements ?? [],
      images: r.images ?? [],
      ocr_text: r.ocrText?.trim() || null,
      ocr_confidence: typeof r.ocrConfidence === "number" ? r.ocrConfidence : null,
      ocr_status: r.ocrStatus ?? null,
      student_edited_ocr: Boolean(r.studentEditedOcr),
      topic: r.topic?.trim() || null,
      ...(r.studentAnswer && r.studentAnswer.trim()
        ? { student_answer: r.studentAnswer.trim() }
        : {}),
    }));

    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("interview_answers")
      .upsert(fullPayload, { onConflict: "submission_id,question_number" })
      .select()
      .order("question_number", { ascending: true });

    if (!error) {
      return (data ?? []).map((r) =>
        interviewRecordFromMap(r as Record<string, unknown>)
      );
    }

    // Nếu DB chưa chạy migration_v8 -> tự động fallback về các cột v2..v6 cơ bản
    if (isMissingSchemaError(error)) {
      const legacyPayload = params.records.map((r) => ({
        submission_id: params.submissionId,
        question_number: r.number,
        question_text: r.question,
        ...(r.studentAnswer && r.studentAnswer.trim()
          ? { student_answer: r.studentAnswer.trim() }
          : {}),
      }));

      const { data: legacyData, error: legacyErr } = await supabase
        .from("interview_answers")
        .upsert(legacyPayload, { onConflict: "submission_id,question_number" })
        .select()
        .order("question_number", { ascending: true });

      if (legacyErr) {
        if (isMissingSchemaError(legacyErr)) return params.records;
        throw legacyErr;
      }
      return (legacyData ?? []).map((r) =>
        interviewRecordFromMap(r as Record<string, unknown>)
      );
    }

    throw error;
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
