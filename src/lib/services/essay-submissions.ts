import { getSupabaseClient } from "../supabase/client";
import {
  type EssayGradeItem,
  type EssayQuestion,
  type EssaySubmissionItem,
  essaySubmissionItemFromMap,
  getEssayItemImages,
} from "../models/exam";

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

export function mergeEssayAnswers(
  sqlItems: EssaySubmissionItem[],
  contentItems: EssaySubmissionItem[]
): EssaySubmissionItem[] {
  if (sqlItems.length === 0) return contentItems;
  if (contentItems.length === 0) return sqlItems;

  const byNum = new Map<number, EssaySubmissionItem>();
  for (const c of contentItems) {
    byNum.set(c.questionNumber, c);
  }

  for (const s of sqlItems) {
    const c = byNum.get(s.questionNumber);
    if (!c) {
      byNum.set(s.questionNumber, s);
      continue;
    }
    const sqlImgs = getEssayItemImages(s);
    const contentImgs = getEssayItemImages(c);
    const preferSqlImgs =
      sqlImgs.length > 0 &&
      (contentImgs.length === 0 ||
        sqlImgs.some((i) => i.storageProvider === "supabase") ||
        sqlImgs.length >= contentImgs.length);
    const mergedImgs = preferSqlImgs ? sqlImgs : contentImgs;
    const first = mergedImgs[0];

    const mergedOcrText =
      (s.ocrText && s.ocrText.trim()) || (c.ocrText && c.ocrText.trim()) || "";

    const mergedOcrStatus =
      s.ocrStatus === "confirmed" || c.ocrStatus === "confirmed"
        ? "confirmed"
        : s.ocrStatus === "needs_review" || c.ocrStatus === "needs_review"
          ? "needs_review"
          : s.ocrStatus !== "waiting"
            ? s.ocrStatus
            : c.ocrStatus;

    byNum.set(s.questionNumber, {
      ...c,
      ...s,
      images: mergedImgs,
      imageUrl: first?.imageUrl ?? null,
      storagePath: first?.storagePath ?? null,
      storageProvider: first?.storageProvider ?? null,
      fileName: first?.fileName ?? null,
      fileSizeBytes: first?.fileSizeBytes ?? null,
      uploadStatus: mergedImgs.length > 0 ? "uploaded" : c.uploadStatus,
      ocrText: mergedOcrText,
      ocrConfidence: s.ocrConfidence ?? c.ocrConfidence ?? null,
      ocrStatus: mergedOcrStatus,
      studentEditedOcr: Boolean(s.studentEditedOcr || c.studentEditedOcr),
    });
  }

  return Array.from(byNum.values()).sort(
    (a, b) => a.questionNumber - b.questionNumber
  );
}

/**
 * Service thao tác bảng `public.essay_submissions` (Schema v8).
 * Tự động fallback mượt nếu DB chưa chạy `migration_v8_viva_essay_multi_image.sql`.
 */
export const essaySubmissionsService = {
  async getBySubmission(submissionId: string): Promise<EssaySubmissionItem[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("essay_submissions")
      .select()
      .eq("submission_id", submissionId)
      .order("question_number", { ascending: true });

    if (error) {
      if (isMissingSchemaError(error)) return [];
      throw error;
    }
    return (data ?? []).map((row) =>
      essaySubmissionItemFromMap(row as Record<string, unknown>)
    );
  },

  async upsertStudentEssays(params: {
    submissionId: string;
    essayQuestions: EssayQuestion[];
    essayAnswers: EssaySubmissionItem[];
  }): Promise<void> {
    if (params.essayAnswers.length === 0) return;

    const qMap = new Map(params.essayQuestions.map((q) => [q.number, q]));
    const payload = params.essayAnswers.map((ans) => {
      const q = qMap.get(ans.questionNumber);
      const images = getEssayItemImages(ans);
      return {
        submission_id: params.submissionId,
        question_number: ans.questionNumber,
        question_text: q?.question ?? "",
        images,
        ocr_text: ans.ocrText ?? "",
        ocr_confidence:
          typeof ans.ocrConfidence === "number" ? ans.ocrConfidence : null,
        ocr_status: ans.ocrStatus ?? "waiting",
        student_edited_ocr: Boolean(ans.studentEditedOcr),
        max_points: q?.maxPoints ?? null,
      };
    });

    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from("essay_submissions")
      .upsert(payload, { onConflict: "submission_id,question_number" });

    if (error && !isMissingSchemaError(error)) {
      throw error;
    }
  },

  async saveLecturerGrades(params: {
    submissionId: string;
    essayQuestions: EssayQuestion[];
    essayAnswers: EssaySubmissionItem[];
    gradeItems: EssayGradeItem[];
  }): Promise<void> {
    if (params.gradeItems.length === 0) return;

    const qMap = new Map(params.essayQuestions.map((q) => [q.number, q]));
    const ansMap = new Map(
      params.essayAnswers.map((a) => [a.questionNumber, a])
    );

    const payload = params.gradeItems.map((g) => {
      const q = qMap.get(g.questionNumber);
      const ans = ansMap.get(g.questionNumber);
      const images = getEssayItemImages(ans);
      return {
        submission_id: params.submissionId,
        question_number: g.questionNumber,
        question_text: q?.question ?? "",
        images,
        ocr_text: ans?.ocrText ?? "",
        ocr_confidence:
          typeof ans?.ocrConfidence === "number" ? ans.ocrConfidence : null,
        ocr_status: ans?.ocrStatus ?? "waiting",
        student_edited_ocr: Boolean(ans?.studentEditedOcr),
        max_points: g.maxPoints,
        ai_suggested_score: g.aiSuggestedScore,
        ai_rationale: g.aiRationale,
        lecturer_score: g.lecturerScore,
      };
    });

    const supabase = getSupabaseClient();
    const { error } = await supabase
      .from("essay_submissions")
      .upsert(payload, { onConflict: "submission_id,question_number" });

    if (error && !isMissingSchemaError(error)) {
      throw error;
    }
  },
};
