import type {
  AssignmentExamConfig,
  EssayGradeItem,
  EssaySubmissionItem,
  ExamQuestion,
  StudentQuizSubmissionData,
  SubmissionGradingDetails,
  VivaExamItem,
} from "../models/exam";
import {
  SUBMIT_REASON_MANUAL,
  applyEqualPointsToEssays,
  encodeQuizAnswersPayload,
  encodeQuizSubmissionContent,
  evaluateQuizSubmissionDetailed,
  getEffectiveTotalMaxScore,
  getEssayItemImages,
  getExamScoreAllocation,
  resolveEssaysForSubmission,
} from "../models/exam";
import type { InterviewQuestionRecord } from "../models/interview";
import { submissionsService } from "./submissions";
import { interviewAnswersService } from "./interview-answers";
import { essaySubmissionsService } from "./essay-submissions";

export type ExamDraftStep = "objective" | "viva" | "essay";

export interface ExamAttemptDraft {
  assignmentId: string;
  studentId: string;
  step: ExamDraftStep;
  startedAtIso: string;
  deadlineIso: string;
  selectedQuestionNumbers: number[];
  selectedEssayNumbers?: number[];
  answers: Record<string, string>;
  trueFalseAnswers: Record<string, Record<string, boolean>>;
  focusViolations: number;
  objectiveSavedAtIso?: string | null;
  vivaExamItems?: VivaExamItem[];
  vivaMcAnswers?: Record<string, string>;
  vivaTfAnswers?: Record<string, Record<string, boolean>>;
  vivaEssayAnswers?: Record<string, string>;
  /** Bài làm tự luận viết tay (nhiều ảnh + OCR) cho các câu làm sai trong Vấn đáp AI */
  vivaEssaySubmissions?: Record<string, EssaySubmissionItem>;
  vivaRecords: InterviewQuestionRecord[];
  vivaCompleted: boolean;
  vivaUnderstandingPct?: number | null;
  vivaAiSummary?: string | null;
  essayAnswers: EssaySubmissionItem[];
  updatedAtIso: string;
}

const inMemoryDraftCache = new Map<string, ExamAttemptDraft>();

function draftKey(assignmentId: string, studentId: string): string {
  return `methus_exam_draft_v2:${assignmentId}:${studentId}`;
}

function stripInlineImageUrl(url: string, placeholder: string): string {
  return url.startsWith("data:") ? placeholder : url;
}

export function compactEssayItemForAiPayload(
  item: EssaySubmissionItem
): EssaySubmissionItem {
  const images = getEssayItemImages(item).map((img) => ({
    ...img,
    imageUrl: stripInlineImageUrl(img.imageUrl, "inline://attached"),
  }));
  const first = images[0];
  return {
    ...item,
    images,
    imageUrl: first?.imageUrl ?? null,
  };
}

export function compactVivaRecordsForAiPayload(
  records: InterviewQuestionRecord[]
): InterviewQuestionRecord[] {
  return records.map((r) => {
    if (!r.images || r.images.length === 0) return r;
    return {
      ...r,
      images: r.images.map((img) => ({
        ...img,
        imageUrl: stripInlineImageUrl(img.imageUrl, "inline://attached"),
      })),
    };
  });
}

function stripInlineFromEssayItemForLocalStorage(
  item: EssaySubmissionItem
): EssaySubmissionItem {
  const images = getEssayItemImages(item).map((img) => ({
    ...img,
    imageUrl:
      img.storageProvider === "inline_fallback" ||
      img.imageUrl.startsWith("data:")
        ? ""
        : img.imageUrl,
  }));
  const first = images.find((i) => i.imageUrl);
  return {
    ...item,
    images,
    imageUrl: first?.imageUrl ?? null,
  };
}

function stripInlineFromVivaRecordsForLocalStorage(
  records: InterviewQuestionRecord[]
): InterviewQuestionRecord[] {
  return records.map((r) => {
    if (!r.images || r.images.length === 0) return r;
    return {
      ...r,
      images: r.images.map((img) => ({
        ...img,
        imageUrl:
          img.storageProvider === "inline_fallback" ||
          img.imageUrl.startsWith("data:")
            ? ""
            : img.imageUrl,
      })),
    };
  });
}

export function loadExamDraft(
  assignmentId: string,
  studentId: string
): ExamAttemptDraft | null {
  if (typeof window === "undefined") return null;
  const key = draftKey(assignmentId, studentId);
  const mem = inMemoryDraftCache.get(key);
  if (mem && mem.assignmentId === assignmentId) {
    return mem;
  }
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ExamAttemptDraft;
    if (!parsed || parsed.assignmentId !== assignmentId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveExamDraft(draft: ExamAttemptDraft): void {
  if (typeof window === "undefined") return;
  const key = draftKey(draft.assignmentId, draft.studentId);
  const nowIso = new Date().toISOString();
  const fullDraft: ExamAttemptDraft = { ...draft, updatedAtIso: nowIso };

  // Luôn giữ bản đầy đủ trong RAM phiên hiện tại (không bao giờ mất ảnh khi chuyển trang / nộp bài)
  inMemoryDraftCache.set(key, fullDraft);

  // Tầng 1: Lưu đầy đủ vào localStorage
  try {
    window.localStorage.setItem(key, JSON.stringify(fullDraft));
    return;
  } catch {
    // Fallback xuống tầng 2
  }

  // Tầng 2: Nếu vượt hạn mức localStorage (~5MB), bỏ bản nháp tạm vivaEssaySubmissions (vivaRecords đã lưu đủ) nhưng GIỮ NGUYÊN essayAnswers
  try {
    const tier2: ExamAttemptDraft = {
      ...fullDraft,
      vivaEssaySubmissions: undefined,
    };
    window.localStorage.setItem(key, JSON.stringify(tier2));
    return;
  } catch {
    // Fallback xuống tầng 3
  }

  // Tầng 3: Bỏ base64 inline ở vivaRecords, vẫn GIỮ NGUYÊN ảnh Tự luận (essayAnswers)
  try {
    const tier3: ExamAttemptDraft = {
      ...fullDraft,
      vivaEssaySubmissions: undefined,
      vivaRecords: stripInlineFromVivaRecordsForLocalStorage(
        fullDraft.vivaRecords ?? []
      ),
    };
    window.localStorage.setItem(key, JSON.stringify(tier3));
    return;
  } catch {
    // Fallback xuống tầng 4
  }

  // Tầng 4: Bỏ hẳn chuỗi base64 inline khỏi localStorage để đảm bảo vẫn lưu được tiến độ, OCR & đáp án
  try {
    const tier4: ExamAttemptDraft = {
      ...fullDraft,
      vivaEssaySubmissions: undefined,
      vivaRecords: stripInlineFromVivaRecordsForLocalStorage(
        fullDraft.vivaRecords ?? []
      ),
      essayAnswers: (fullDraft.essayAnswers ?? []).map(
        stripInlineFromEssayItemForLocalStorage
      ),
    };
    window.localStorage.setItem(key, JSON.stringify(tier4));
  } catch {
    // Ignore
  }
}

export function clearExamDraft(assignmentId: string, studentId: string): void {
  if (typeof window === "undefined") return;
  const key = draftKey(assignmentId, studentId);
  inMemoryDraftCache.delete(key);
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore
  }
}

/**
 * Nộp toàn bộ bài thi (Phần I & II + Vấn đáp AI 2 phần + Phần III Tự luận viết tay nhiều ảnh)
 * lên Supabase trong một lần hoàn tất duy nhất để tương thích tuyệt đối với
 * trigger `guard_submission_fields()` hiện có trên database.
 */
export async function finalizeAndSubmitExam(params: {
  assignmentId: string;
  assignmentTitle?: string;
  studentId: string;
  studentName?: string;
  maxScore: number;
  examConfig: AssignmentExamConfig;
  attemptQuestions: ExamQuestion[];
  draft: ExamAttemptDraft;
  autoSubmitted?: boolean;
  submitReason?: string;
}): Promise<{ submissionId: string }> {
  const {
    assignmentId,
    assignmentTitle = "Bài kiểm tra",
    studentId,
    studentName = "Sinh viên",
    maxScore,
    examConfig,
    attemptQuestions,
    draft,
    autoSubmitted = false,
    submitReason = SUBMIT_REASON_MANUAL,
  } = params;

  const now = new Date();
  const selectedEssayNums =
    draft.selectedEssayNumbers && draft.selectedEssayNumbers.length > 0
      ? draft.selectedEssayNumbers
      : draft.essayAnswers.map((e) => e.questionNumber);

  const subData: StudentQuizSubmissionData = {
    answers: draft.answers,
    trueFalseAnswers: draft.trueFalseAnswers,
    selectedQuestionNumbers: draft.selectedQuestionNumbers,
    selectedEssayNumbers: selectedEssayNums,
    note: "",
    autoSubmitted,
    submitReason,
    startedAt: new Date(draft.startedAtIso),
    submittedAt: now,
    focusViolations: draft.focusViolations,
    interviewCompleted: draft.vivaCompleted || !examConfig.vivaEnabled,
    interviewAiSummary: draft.vivaAiSummary ?? null,
    vivaUnderstandingPct: draft.vivaUnderstandingPct ?? null,
    interviewRecords: draft.vivaRecords,
    essayAnswers: draft.essayAnswers,
  };

  const resolvedEssays = resolveEssaysForSubmission(examConfig, subData);
  const alloc = getExamScoreAllocation(examConfig, maxScore, resolvedEssays);
  const effectiveMaxScore = getEffectiveTotalMaxScore(
    examConfig,
    maxScore,
    resolvedEssays
  );
  const scaledEssays =
    alloc.essayMaxScore > 0
      ? applyEqualPointsToEssays(resolvedEssays, alloc.essayMaxScore)
      : resolvedEssays;

  const detailedEval = evaluateQuizSubmissionDetailed(
    subData,
    attemptQuestions,
    alloc.objectiveMaxScore
  );
  subData.autoScore = detailedEval.autoScore;

  // Chạy AI chấm tạm thời ngay khi sinh viên nộp bài (để học sinh xem được điểm AI chấm, chờ Giảng viên chốt)
  if (alloc.vivaMaxScore > 0 || (alloc.essayMaxScore > 0 && scaledEssays.length > 0)) {
    try {
      const gradeRes = await fetch("/fake_api/fake_ai/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          studentName,
          assignmentTitle,
          objectiveScore: detailedEval.autoScore,
          objectiveMaxScore: alloc.objectiveMaxScore,
          vivaMaxScore: alloc.vivaMaxScore,
          essayMaxScore: alloc.essayMaxScore,
          objectiveQuestionCount: attemptQuestions.length,
          essayQuestions: scaledEssays,
          essayAnswers: draft.essayAnswers.map(compactEssayItemForAiPayload),
          vivaRecords: compactVivaRecordsForAiPayload(draft.vivaRecords ?? []),
          vivaUnderstandingPct: draft.vivaUnderstandingPct ?? null,
        }),
      });
      if (gradeRes.ok) {
        const gradeData = (await gradeRes.json()) as {
          aiSuggestedVivaScore?: number;
          vivaAiRationale?: string;
          items?: EssayGradeItem[];
          overallFeedback?: string;
        };
        const aiViva = Number(
          Math.max(
            0,
            Math.min(alloc.vivaMaxScore, gradeData.aiSuggestedVivaScore ?? 0)
          ).toFixed(2)
        );
        const essayItems = Array.isArray(gradeData.items) ? gradeData.items : [];
        const aiEssayTotal = Number(
          Math.min(
            alloc.essayMaxScore,
            essayItems.reduce(
              (acc, it) =>
                acc +
                (Number.isFinite(it.aiSuggestedScore)
                  ? it.aiSuggestedScore
                  : 0),
              0
            )
          ).toFixed(2)
        );
        const aiTotalScore = Number(
          Math.min(
            effectiveMaxScore,
            detailedEval.autoScore + aiViva + aiEssayTotal
          ).toFixed(2)
        );
        const provisionalDetails: SubmissionGradingDetails = {
          objectiveScore: detailedEval.autoScore,
          objectiveMaxScore: alloc.objectiveMaxScore,
          vivaMaxScore: alloc.vivaMaxScore,
          aiSuggestedVivaScore: aiViva,
          vivaLecturerScore: aiViva,
          vivaAiRationale: gradeData.vivaAiRationale?.trim() || null,
          essayItems,
          aiEssayTotal,
          essayTotal: aiEssayTotal,
          essayMaxScore: alloc.essayMaxScore,
          essayAndVivaTotal: Number((aiViva + aiEssayTotal).toFixed(2)),
          essayAndVivaMaxScore: Number(
            (alloc.vivaMaxScore + alloc.essayMaxScore).toFixed(2)
          ),
          aiTotalScore,
          finalTotalScore: aiTotalScore,
          aiOverallFeedback: gradeData.overallFeedback?.trim() || null,
          finalizedAt: null,
          finalizedBy: null,
        };
        subData.gradingDetails = provisionalDetails;
        if (gradeData.overallFeedback?.trim()) {
          subData.interviewAiSummary = gradeData.overallFeedback.trim();
        }
      }
    } catch {
      // Nếu AI tạm gián đoạn, trang kết quả sẽ tự gọi chấm dự phòng
    }
  }

  const existing = await submissionsService.getByAssignmentAndStudent({
    assignmentId,
    studentId,
  });

  let submissionId: string;

  if (!existing) {
    const created = await submissionsService.create({
      assignmentId,
      studentId,
      content: encodeQuizSubmissionContent(subData),
      quizAnswers: encodeQuizAnswersPayload(subData),
      autoScore: detailedEval.autoScore,
      submitReason,
      interviewCompleted: subData.interviewCompleted,
      focusViolations: draft.focusViolations,
      vivaUnderstandingPct: draft.vivaUnderstandingPct ?? null,
    });
    submissionId = created.id;
  } else {
    submissionId = existing.id;
    await submissionsService.update(existing.id, {
      content: encodeQuizSubmissionContent(subData),
      interviewCompleted: subData.interviewCompleted,
    });
  }

  // Ghi song song chi tiết Vấn đáp AI (`public.interview_answers`) & Phần III Tự luận (`public.essay_submissions`)
  await Promise.allSettled([
    draft.vivaRecords.length > 0
      ? interviewAnswersService.upsertAnswers({
          submissionId,
          records: draft.vivaRecords.map((r) => ({
            ...r,
            submissionId,
          })),
        })
      : Promise.resolve(),
    draft.essayAnswers.length > 0
      ? essaySubmissionsService.upsertStudentEssays({
          submissionId,
          essayQuestions: resolvedEssays,
          essayAnswers: draft.essayAnswers,
        })
      : Promise.resolve(),
  ]);

  clearExamDraft(assignmentId, studentId);
  return { submissionId };
}
