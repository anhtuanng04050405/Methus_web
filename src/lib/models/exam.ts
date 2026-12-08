import type { AssignmentModel, SubmissionModel } from "./domain";
import {
  type InterviewQuestionRecord,
  interviewRecordFromMap,
  interviewRecordToMap,
} from "./interview";

export type ExamWindowStatus = "notScheduled" | "upcoming" | "open" | "closed";

export type ExamQuestionType = "singleChoice" | "trueFalse";

export interface ExamOption {
  label: string;
  text: string;
  isCorrect: boolean;
}

export interface ExamQuestion {
  number: number;
  question: string;
  options: ExamOption[];
  type: ExamQuestionType;
  /** Chủ đề ngắn hiển thị trên thẻ câu hỏi (VD: "GIỚI HẠN DẠNG 0/0") */
  topic?: string | null;
}

export interface EssayQuestion {
  /** Số thứ tự câu tự luận trong toàn bài thi (VD: 11, 12, 13) */
  number: number;
  /** Chủ đề ngắn (VD: "TÍCH PHÂN ĐỔI BIẾN CHỨA CĂN THỨC") */
  topic: string;
  /** Đề bài hỗ trợ LaTeX */
  question: string;
  /** Điểm tối đa của câu tự luận (VD: 1.5, 2.0) */
  maxPoints: number;
  /** Gợi ý chấm / barem cho AI & giảng viên */
  rubricHint?: string | null;
}

export type EssayUploadStatus = "idle" | "uploading" | "uploaded" | "error";
export type EssayOcrStatus =
  | "waiting"
  | "processing"
  | "needs_review"
  | "confirmed";

export interface EssayUploadedImage {
  id: string;
  imageUrl: string;
  storagePath?: string | null;
  storageProvider?: "supabase" | "inline_fallback" | null;
  fileName?: string | null;
  fileSizeBytes?: number | null;
  ocrText?: string | null;
  ocrConfidence?: number | null;
  uploadedAt?: string | null;
}

export interface EssaySubmissionItem {
  questionNumber: number;
  /** Danh sách nhiều ảnh bài làm viết tay của 1 câu hỏi */
  images?: EssayUploadedImage[];
  /** Trường ảnh đầu tiên (tương thích ngược với dữ liệu cũ) */
  imageUrl?: string | null;
  storagePath?: string | null;
  storageProvider?: "supabase" | "inline_fallback" | null;
  fileName?: string | null;
  fileSizeBytes?: number | null;
  uploadStatus: EssayUploadStatus;
  uploadError?: string | null;
  ocrText: string;
  ocrConfidence?: number | null;
  ocrStatus: EssayOcrStatus;
  ocrWarning?: string | null;
  ocrHighlightSnippet?: string | null;
  studentEditedOcr?: boolean;
}

export function getEssayItemImages(
  item?: Pick<
    EssaySubmissionItem,
    "images" | "imageUrl" | "storagePath" | "storageProvider" | "fileName" | "fileSizeBytes"
  > | null
): EssayUploadedImage[] {
  if (!item) return [];
  if (Array.isArray(item.images) && item.images.length > 0) {
    return item.images.filter((img) => Boolean(img && img.imageUrl));
  }
  if (item.imageUrl && item.imageUrl.trim().length > 0) {
    return [
      {
        id: "legacy-img-0",
        imageUrl: item.imageUrl,
        storagePath: item.storagePath ?? null,
        storageProvider: item.storageProvider ?? null,
        fileName: item.fileName ?? null,
        fileSizeBytes: item.fileSizeBytes ?? null,
      },
    ];
  }
  return [];
}

export interface VivaContextHighlight {
  questionNumber: number;
  expression: string;
  studentChoiceSummary: string;
}

export interface VivaContextInfo {
  sourceQuestionNumbers: number[];
  expressionBanner: string;
  highlights: VivaContextHighlight[];
}

export type VivaItemMode = "repeat_objective" | "convert_essay";

export interface VivaExamItem {
  /** Số thứ tự trong đề vấn đáp (1..N) */
  number: number;
  /** Số thứ tự câu gốc ở Phần I & II (1..N) */
  sourceQuestionNumber: number;
  /** Loại câu gốc ở Bước 1 ("singleChoice" | "trueFalse") */
  sourceQuestionType?: ExamQuestionType;
  /** Câu đúng -> giữ trắc nghiệm/Đ-S (thay số); Câu sai -> chuyển tự luận viết tay */
  mode: VivaItemMode;
  questionType: "singleChoice" | "trueFalse" | "essay";
  topic: string;
  question: string;
  /** Với câu đúng: các phương án chọn; Với câu Đúng/Sai làm sai: giữ nguyên 4 ý mệnh đề để làm tự luận */
  options: ExamOption[];
  expectedAnswer: string;
  studentStep1Summary: string;
}

export interface EssayGradeItem {
  questionNumber: number;
  label: string;
  maxPoints: number;
  aiSuggestedScore: number;
  aiRationale: string;
  lecturerScore: number;
  includesViva?: boolean;
}

export interface SubmissionGradingDetails {
  objectiveScore: number;
  objectiveMaxScore: number;
  vivaMaxScore?: number;
  aiSuggestedVivaScore?: number;
  vivaLecturerScore?: number;
  vivaAiRationale?: string | null;
  essayItems: EssayGradeItem[];
  aiEssayTotal?: number;
  essayTotal?: number;
  essayMaxScore?: number;
  essayAndVivaTotal: number;
  essayAndVivaMaxScore: number;
  aiTotalScore?: number;
  finalTotalScore: number;
  aiOverallFeedback?: string | null;
  finalizedAt?: string | null;
  finalizedBy?: string | null;
}

export interface StudentScoreBreakdown {
  isFinalized: boolean;
  totalMaxScore: number;
  objectiveScore: number;
  objectiveMaxScore: number;
  objectiveStatus: "Đã chấm";
  vivaScore: number | null;
  vivaMaxScore: number;
  vivaStatus: "Đã chấm" | "AI chấm, chờ Giảng viên chốt";
  essayScore: number | null;
  essayMaxScore: number;
  essayStatus: "Đã chấm" | "AI chấm, chờ Giảng viên chốt";
  totalScore: number | null;
  totalStatus: "Đã chấm" | "AI chấm, chờ Giảng viên chốt";
  aiFeedback: string | null;
  vivaAiRationale: string | null;
  lecturerFeedback: string | null;
}

export interface ExamScoreAllocation {
  objectiveMaxScore: number;
  vivaMaxScore: number;
  essayMaxScore: number;
}

export interface ObjectiveQuestionResult {
  questionNumber: number;
  displayNumber: number;
  type: ExamQuestionType;
  earnedPoints: number;
  maxPoints: number;
  status: "correct" | "partial" | "wrong" | "unanswered";
  matchedCount: number;
  totalOptions: number;
}

export interface QuizEvaluationResult {
  answeredCount: number;
  correctCount: number;
  totalQuestions: number;
  autoScore: number;
}

export interface DetailedQuizEvaluationResult extends QuizEvaluationResult {
  objectiveMaxScore: number;
  items: ObjectiveQuestionResult[];
}

export interface AssignmentExamConfig {
  note: string;
  openAt?: Date | null;
  closeAt?: Date | null;
  durationMinutes?: number | null;
  sourceFileName?: string | null;
  questions: ExamQuestion[];
  essayQuestions: EssayQuestion[];
  shuffleQuestions: boolean;
  questionsPerExam?: number | null;
  trueFalseCount?: number | null;
  /** Số câu Tự luận (_TL_) rút ra cho mỗi thí sinh từ ngân hàng essayQuestions */
  essayCountPerExam?: number | null;
  /** Thang điểm phần Trắc nghiệm & Đúng/Sai do Giảng viên nhập */
  objectiveMaxScore?: number | null;
  /** Thang điểm phần Vấn đáp AI do Giảng viên nhập */
  vivaMaxScore?: number | null;
  /** Thang điểm phần Tự luận do Giảng viên nhập */
  essayMaxScore?: number | null;
  vivaEnabled: boolean;
  vivaQuestionCount: number;
  maxFocusViolations: number;
}

export interface StudentQuizSubmissionData {
  answers: Record<string, string>;
  trueFalseAnswers: Record<string, Record<string, boolean>>;
  selectedQuestionNumbers: number[];
  selectedEssayNumbers?: number[];
  note: string;
  autoSubmitted: boolean;
  submitReason?: string | null;
  startedAt?: Date | null;
  submittedAt?: Date | null;
  autoScore?: number | null;
  focusViolations: number;
  interviewCompleted: boolean;
  interviewScore?: number | null;
  interviewAiSummary?: string | null;
  vivaUnderstandingPct?: number | null;
  interviewRecords: InterviewQuestionRecord[];
  essayAnswers: EssaySubmissionItem[];
  gradingDetails?: SubmissionGradingDetails | null;
}

export const EXAM_ENVELOPE_KEY = "_methusExamV1";
export const QUIZ_SUB_ENVELOPE_KEY = "_methusQuizSubV1";
export const DEFAULT_DURATION_MINUTES = 45;
export const DEFAULT_VIVA_QUESTION_COUNT = 3;
export const DEFAULT_MAX_FOCUS_VIOLATIONS = 3;

export const SUBMIT_REASON_MANUAL = "manual";
export const SUBMIT_REASON_TIMEOUT = "timeout";
export const SUBMIT_REASON_LEFT_SCREEN = "left_screen";

// ==================== EXAM QUESTION HELPERS ====================

export function isTrueFalseQuestion(q: ExamQuestion): boolean {
  return q.type === "trueFalse";
}

export function getCorrectLabel(q: ExamQuestion): string | null {
  for (const opt of q.options) {
    if (opt.isCorrect) return opt.label;
  }
  return null;
}

export function inferQuestionTopic(q: ExamQuestion): string {
  if (q.topic && q.topic.trim().length > 0) {
    return q.topic.trim().toUpperCase();
  }
  const lower = q.question.toLowerCase();
  if (lower.includes("giới hạn") || lower.includes("\\lim") || lower.includes("lim")) {
    return "GIỚI HẠN HÀM SỐ";
  }
  if (lower.includes("đạo hàm") || lower.includes("vi phân")) {
    return "ĐẠO HÀM & VI PHÂN";
  }
  if (lower.includes("suy rộng") || lower.includes("\\infty") || lower.includes("hội tụ")) {
    return "TÍCH PHÂN SUY RỘNG";
  }
  if (lower.includes("đổi biến") || lower.includes("đặt u") || lower.includes("đặt $u")) {
    return "TÍCH PHÂN ĐỔI BIẾN";
  }
  if (lower.includes("từng phần")) {
    return "TÍCH PHÂN TỪNG PHẦN";
  }
  if (lower.includes("tích phân") || lower.includes("nguyên hàm") || lower.includes("\\int")) {
    return "NGUYÊN HÀM & TÍCH PHÂN";
  }
  if (lower.includes("ma trận") || lower.includes("định thức")) {
    return "MA TRẬN & ĐỊNH THỨC";
  }
  return isTrueFalseQuestion(q) ? "NHẬN ĐỊNH ĐÚNG / SAI" : "TRẮC NGHIỆM KHÁCH QUAN";
}

export function examOptionToMap(opt: ExamOption): Record<string, unknown> {
  return {
    label: opt.label,
    text: opt.text,
    ...(opt.isCorrect ? { isCorrect: true } : {}),
  };
}

export function examOptionFromMap(map: Record<string, unknown>): ExamOption {
  return {
    label: String(map.label ?? ""),
    text: String(map.text ?? ""),
    isCorrect: map.isCorrect === true,
  };
}

export function examQuestionToMap(q: ExamQuestion): Record<string, unknown> {
  return {
    number: q.number,
    question: q.question,
    ...(q.type === "trueFalse" ? { type: "trueFalse" } : {}),
    ...(q.topic && q.topic.trim() ? { topic: q.topic.trim() } : {}),
    options: q.options.map(examOptionToMap),
  };
}

export function examQuestionFromMap(
  map: Record<string, unknown>
): ExamQuestion {
  const rawOptions = map.options;
  const options = Array.isArray(rawOptions)
    ? rawOptions
        .filter(
          (e): e is Record<string, unknown> =>
            e !== null && typeof e === "object"
        )
        .map(examOptionFromMap)
    : [];

  const rawType = String(map.type ?? "").trim();
  const inferredType: ExamQuestionType =
    rawType === "trueFalse" ||
    rawType === "true_false" ||
    options.filter((o) => o.isCorrect).length > 1
      ? "trueFalse"
      : "singleChoice";

  return {
    number:
      typeof map.number === "number"
        ? Math.trunc(map.number)
        : Number(map.number) || 1,
    question: String(map.question ?? ""),
    options,
    type: inferredType,
    topic: map.topic != null ? String(map.topic) : null,
  };
}

export const ESSAY_QUESTION_TYPE = "tl" as const;

export function isEssayQuestionMap(map: Record<string, unknown>): boolean {
  const rawType = String(map.type ?? "").trim().toLowerCase();
  return rawType === ESSAY_QUESTION_TYPE || rawType === "essay";
}

export function essayQuestionToMap(
  eq: EssayQuestion
): Record<string, unknown> {
  return {
    number: eq.number,
    type: ESSAY_QUESTION_TYPE,
    topic: eq.topic.trim(),
    question: eq.question.trim(),
    maxPoints: eq.maxPoints,
    ...(eq.rubricHint && eq.rubricHint.trim()
      ? { rubricHint: eq.rubricHint.trim() }
      : {}),
  };
}

/**
 * Đóng gói toàn bộ câu hỏi của 1 kíp thi vào cột `assignments.questions` (JSONB):
 * - Trắc nghiệm (mặc định `singleChoice`) & Đúng/Sai (`type: "trueFalse"`)
 * - Tự luận (`type: "tl"`)
 */
export function encodeAssignmentQuestions(
  config: Pick<AssignmentExamConfig, "questions" | "essayQuestions">
): Record<string, unknown>[] {
  return [
    ...(config.questions ?? []).map(examQuestionToMap),
    ...(config.essayQuestions ?? []).map(essayQuestionToMap),
  ];
}

export function essayQuestionFromMap(
  map: Record<string, unknown>,
  fallbackNum = 1
): EssayQuestion {
  const num =
    typeof map.number === "number"
      ? Math.trunc(map.number)
      : Number.parseInt(String(map.number ?? fallbackNum), 10) || fallbackNum;
  const maxPoints =
    typeof map.maxPoints === "number"
      ? map.maxPoints
      : Number.parseFloat(String(map.maxPoints ?? 1.5)) || 1.5;
  return {
    number: num,
    topic: String(map.topic ?? "TỰ LUẬN"),
    question: String(map.question ?? ""),
    maxPoints: Number(maxPoints.toFixed(2)),
    rubricHint: map.rubricHint != null ? String(map.rubricHint) : null,
  };
}

export function essayUploadedImageFromMap(
  map: Record<string, unknown>,
  fallbackIdx = 0
): EssayUploadedImage | null {
  const url = String(map.imageUrl ?? map.image_url ?? "").trim();
  if (!url) return null;
  const rawProvider =
    (map.storageProvider ?? map.storage_provider) != null
      ? String(map.storageProvider ?? map.storage_provider)
      : null;
  const storageProvider: "supabase" | "inline_fallback" | null =
    rawProvider === "supabase" || rawProvider === "inline_fallback"
      ? rawProvider
      : null;

  return {
    id: String(map.id ?? `img-${fallbackIdx}`),
    imageUrl: url,
    storagePath:
      (map.storagePath ?? map.storage_path) != null
        ? String(map.storagePath ?? map.storage_path)
        : null,
    storageProvider,
    fileName:
      (map.fileName ?? map.file_name) != null
        ? String(map.fileName ?? map.file_name)
        : null,
    fileSizeBytes:
      typeof (map.fileSizeBytes ?? map.file_size_bytes) === "number"
        ? Number(map.fileSizeBytes ?? map.file_size_bytes)
        : null,
    ocrText:
      (map.ocrText ?? map.ocr_text) != null
        ? String(map.ocrText ?? map.ocr_text)
        : null,
    ocrConfidence:
      typeof (map.ocrConfidence ?? map.ocr_confidence) === "number"
        ? Number(map.ocrConfidence ?? map.ocr_confidence)
        : null,
    uploadedAt:
      (map.uploadedAt ?? map.uploaded_at) != null
        ? String(map.uploadedAt ?? map.uploaded_at)
        : null,
  };
}

export function essaySubmissionItemFromMap(
  map: Record<string, unknown>
): EssaySubmissionItem {
  const rawUploadStatus = String(
    map.uploadStatus ?? map.upload_status ?? "idle"
  );
  const uploadStatus: EssayUploadStatus =
    rawUploadStatus === "uploading" ||
    rawUploadStatus === "uploaded" ||
    rawUploadStatus === "error"
      ? rawUploadStatus
      : "idle";

  const rawOcrStatus = String(map.ocrStatus ?? map.ocr_status ?? "waiting");
  const ocrStatus: EssayOcrStatus =
    rawOcrStatus === "processing" ||
    rawOcrStatus === "needs_review" ||
    rawOcrStatus === "confirmed"
      ? rawOcrStatus
      : "waiting";

  const rawProvider =
    (map.storageProvider ?? map.storage_provider) != null
      ? String(map.storageProvider ?? map.storage_provider)
      : null;
  const storageProvider: "supabase" | "inline_fallback" | null =
    rawProvider === "supabase" || rawProvider === "inline_fallback"
      ? rawProvider
      : null;

  const rawImages = Array.isArray(map.images)
    ? map.images
        .filter(
          (img): img is Record<string, unknown> =>
            img !== null && typeof img === "object"
        )
        .map((img, idx) => essayUploadedImageFromMap(img, idx))
        .filter((img): img is EssayUploadedImage => Boolean(img))
    : [];

  const legacyImageUrl =
    (map.imageUrl ?? map.image_url) != null
      ? String(map.imageUrl ?? map.image_url)
      : null;

  const images: EssayUploadedImage[] =
    rawImages.length > 0
      ? rawImages
      : legacyImageUrl
        ? [
            {
              id: "legacy-img-0",
              imageUrl: legacyImageUrl,
              storagePath:
                (map.storagePath ?? map.storage_path) != null
                  ? String(map.storagePath ?? map.storage_path)
                  : null,
              storageProvider,
              fileName:
                (map.fileName ?? map.file_name) != null
                  ? String(map.fileName ?? map.file_name)
                  : null,
              fileSizeBytes:
                typeof (map.fileSizeBytes ?? map.file_size_bytes) === "number"
                  ? Number(map.fileSizeBytes ?? map.file_size_bytes)
                  : null,
            },
          ]
        : [];

  const first = images[0];

  return {
    questionNumber:
      typeof (map.questionNumber ?? map.question_number) === "number"
        ? Math.trunc(Number(map.questionNumber ?? map.question_number))
        : Number.parseInt(
            String(map.questionNumber ?? map.question_number ?? 1),
            10
          ) || 1,
    images,
    imageUrl: first?.imageUrl ?? legacyImageUrl,
    storagePath: first?.storagePath ?? (map.storagePath != null ? String(map.storagePath) : null),
    storageProvider: first?.storageProvider ?? storageProvider,
    fileName: first?.fileName ?? (map.fileName != null ? String(map.fileName) : null),
    fileSizeBytes:
      first?.fileSizeBytes ??
      (typeof map.fileSizeBytes === "number" ? map.fileSizeBytes : null),
    uploadStatus: images.length > 0 && uploadStatus === "idle" ? "uploaded" : uploadStatus,
    uploadError: map.uploadError != null ? String(map.uploadError) : null,
    ocrText: String(map.ocrText ?? map.ocr_text ?? ""),
    ocrConfidence:
      typeof (map.ocrConfidence ?? map.ocr_confidence) === "number"
        ? Number(map.ocrConfidence ?? map.ocr_confidence)
        : null,
    ocrStatus,
    ocrWarning:
      (map.ocrWarning ?? map.ocr_warning) != null
        ? String(map.ocrWarning ?? map.ocr_warning)
        : null,
    ocrHighlightSnippet:
      (map.ocrHighlightSnippet ?? map.ocr_highlight_snippet) != null
        ? String(map.ocrHighlightSnippet ?? map.ocr_highlight_snippet)
        : null,
    studentEditedOcr: (map.studentEditedOcr ?? map.student_edited_ocr) === true,
  };
}

// ==================== ASSIGNMENT EXAM CONFIG ====================

export function clamp(val: number, minVal: number, maxVal: number): number {
  return Math.max(minVal, Math.min(maxVal, val));
}

export function getEffectiveEssayCount(config: AssignmentExamConfig): number {
  const pool = config.essayQuestions?.length ?? 0;
  if (pool === 0) return 0;
  if (config.essayCountPerExam == null) return pool;
  if (config.essayCountPerExam <= 0) return 0;
  return clamp(config.essayCountPerExam, 0, pool);
}

/**
 * Chia đều tổng điểm Tự luận cho `count` câu sao cho tổng chính xác tuyệt đối.
 */
export function computeEqualPartPoints(
  totalPoints: number,
  count: number
): number[] {
  if (count <= 0 || totalPoints <= 0) return [];
  const base = Math.floor((totalPoints / count) * 100) / 100;
  const result = Array.from({ length: count }, () => Number(base.toFixed(2)));
  const currentSum = Number(result.reduce((a, b) => a + b, 0).toFixed(2));
  const diff = Number((totalPoints - currentSum).toFixed(2));
  if (Math.abs(diff) > 0 && result.length > 0) {
    result[result.length - 1] = Number(
      (result[result.length - 1] + diff).toFixed(2)
    );
  }
  return result;
}

export function applyEqualPointsToEssays(
  essays: EssayQuestion[],
  essayMaxScore: number
): EssayQuestion[] {
  if (essays.length === 0) return [];
  const splits = computeEqualPartPoints(essayMaxScore, essays.length);
  return essays.map((eq, idx) => ({
    ...eq,
    maxPoints: splits[idx] ?? 0,
  }));
}

/**
 * Tính phân bổ thang điểm 3 phần (TN/ĐS, Vấn đáp AI, Tự luận) từ cấu hình đề thi.
 */
export function getExamScoreAllocation(
  config: AssignmentExamConfig,
  totalMaxScore: number,
  essaySubset?: EssayQuestion[]
): ExamScoreAllocation {
  const hasExplicit =
    config.objectiveMaxScore != null ||
    config.vivaMaxScore != null ||
    config.essayMaxScore != null;

  const hasObjective = getEffectiveQuestionCount(config) > 0;
  const activeEssays =
    essaySubset ??
    (config.essayQuestions ?? []).slice(0, getEffectiveEssayCount(config));
  const hasEssays = activeEssays.length > 0;
  const hasViva = config.vivaEnabled !== false;

  if (hasExplicit) {
    const obj = Math.max(0, Number((config.objectiveMaxScore ?? 0).toFixed(2)));
    const viva = hasViva
      ? Math.max(0, Number((config.vivaMaxScore ?? 0).toFixed(2)))
      : 0;
    const essay = hasEssays
      ? Math.max(0, Number((config.essayMaxScore ?? 0).toFixed(2)))
      : 0;
    return {
      objectiveMaxScore: obj,
      vivaMaxScore: viva,
      essayMaxScore: essay,
    };
  }

  // Mặc định tương thích ngược khi Giảng viên chưa cấu hình điểm 3 phần
  if (hasObjective && hasEssays && hasViva) {
    const obj = Number((totalMaxScore * 0.5).toFixed(2));
    const viva = Number((totalMaxScore * 0.2).toFixed(2));
    const essay = Number(Math.max(0, totalMaxScore - obj - viva).toFixed(2));
    return { objectiveMaxScore: obj, vivaMaxScore: viva, essayMaxScore: essay };
  }
  if (hasObjective && hasEssays) {
    const obj = Number((totalMaxScore * 0.5).toFixed(2));
    const essay = Number(Math.max(0, totalMaxScore - obj).toFixed(2));
    return { objectiveMaxScore: obj, vivaMaxScore: 0, essayMaxScore: essay };
  }
  if (!hasObjective && hasEssays && hasViva) {
    const viva = Number((totalMaxScore * 0.2).toFixed(2));
    const essay = Number(Math.max(0, totalMaxScore - viva).toFixed(2));
    return { objectiveMaxScore: 0, vivaMaxScore: viva, essayMaxScore: essay };
  }
  if (!hasObjective && hasEssays) {
    return {
      objectiveMaxScore: 0,
      vivaMaxScore: 0,
      essayMaxScore: Number(totalMaxScore.toFixed(2)),
    };
  }
  return {
    objectiveMaxScore: Number(totalMaxScore.toFixed(2)),
    vivaMaxScore: 0,
    essayMaxScore: 0,
  };
}

export function getEffectiveTotalMaxScore(
  config: AssignmentExamConfig,
  fallbackMaxScore: number,
  essaySubset?: EssayQuestion[]
): number {
  const alloc = getExamScoreAllocation(config, fallbackMaxScore, essaySubset);
  const sum = Number(
    (
      alloc.objectiveMaxScore +
      alloc.vivaMaxScore +
      alloc.essayMaxScore
    ).toFixed(2)
  );
  return sum > 0 ? sum : fallbackMaxScore;
}

export function getEssayTotalPoints(
  config: AssignmentExamConfig,
  subset?: EssayQuestion[],
  totalMaxScore = 10
): number {
  const activeEssays =
    subset ??
    (config.essayQuestions ?? []).slice(0, getEffectiveEssayCount(config));
  if (activeEssays.length === 0) return 0;
  if (config.essayMaxScore != null && config.essayMaxScore >= 0) {
    return Number(config.essayMaxScore.toFixed(2));
  }
  return getExamScoreAllocation(config, totalMaxScore, activeEssays)
    .essayMaxScore;
}

export function getObjectiveMaxScore(
  config: AssignmentExamConfig,
  totalMaxScore: number,
  essaySubset?: EssayQuestion[]
): number {
  return getExamScoreAllocation(config, totalMaxScore, essaySubset)
    .objectiveMaxScore;
}

export function getVivaMaxScore(
  config: AssignmentExamConfig,
  totalMaxScore: number,
  essaySubset?: EssayQuestion[]
): number {
  return getExamScoreAllocation(config, totalMaxScore, essaySubset)
    .vivaMaxScore;
}

export function getEffectiveQuestionCount(
  config: AssignmentExamConfig
): number {
  if (config.questions.length === 0) return 0;
  if (config.questionsPerExam == null || config.questionsPerExam <= 0) {
    return config.questions.length;
  }
  return clamp(config.questionsPerExam, 1, config.questions.length);
}

export function getTotalExamQuestionCount(
  config: AssignmentExamConfig
): number {
  return getEffectiveQuestionCount(config) + getEffectiveEssayCount(config);
}

export function trueFalseBoundsFor(
  totalInExam: number,
  totalPool: number,
  trueFalsePool: number
): { min: number; max: number } {
  if (totalInExam <= 0 || totalPool <= 0 || trueFalsePool <= 0) {
    return { min: 0, max: 0 };
  }
  const clampedTotal = clamp(totalInExam, 0, totalPool);
  const singleChoicePool = clamp(totalPool - trueFalsePool, 0, totalPool);
  const minTf = Math.max(0, clampedTotal - singleChoicePool);
  const maxTf = Math.min(clampedTotal, trueFalsePool);
  return { min: minTf, max: maxTf };
}

export function autoSplitTrueFalseCount(
  totalInExam: number,
  totalPool: number,
  trueFalsePool: number
): number {
  const bounds = trueFalseBoundsFor(totalInExam, totalPool, trueFalsePool);
  if (bounds.max <= 0) return 0;
  const clampedTotal = clamp(totalInExam, 0, totalPool);
  const proportional = Math.round((clampedTotal * trueFalsePool) / totalPool);
  return clamp(proportional, bounds.min, bounds.max);
}

export function getEffectiveDistribution(config: AssignmentExamConfig): {
  total: number;
  singleChoice: number;
  trueFalse: number;
} {
  const total = getEffectiveQuestionCount(config);
  if (total === 0) return { total: 0, singleChoice: 0, trueFalse: 0 };
  const tfPool = config.questions.filter(isTrueFalseQuestion).length;
  const bounds = trueFalseBoundsFor(total, config.questions.length, tfPool);
  const rawTf =
    config.trueFalseCount ??
    autoSplitTrueFalseCount(total, config.questions.length, tfPool);
  const tf = clamp(rawTf, bounds.min, bounds.max);
  return { total, singleChoice: total - tf, trueFalse: tf };
}

function shuffleInPlace<T>(arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/**
 * Sinh đề cho một lượt làm bài: luôn sắp xếp Phần I (Trắc nghiệm) trước,
 * sau đó đến Phần II (Đúng / Sai) để khớp bố cục 3 phần rõ ràng.
 */
export function generateAttemptQuestions(
  config: AssignmentExamConfig
): ExamQuestion[] {
  if (config.questions.length === 0) return [];
  const dist = getEffectiveDistribution(config);

  const scPool = config.questions.filter((q) => !isTrueFalseQuestion(q));
  const tfPool = config.questions.filter((q) => isTrueFalseQuestion(q));

  if (config.shuffleQuestions) {
    shuffleInPlace(scPool);
    shuffleInPlace(tfPool);
  }

  return [
    ...scPool.slice(0, dist.singleChoice),
    ...tfPool.slice(0, dist.trueFalse),
  ];
}

export function generateAttemptEssays(
  config: AssignmentExamConfig
): EssayQuestion[] {
  const pool = [...(config.essayQuestions ?? [])];
  const take = getEffectiveEssayCount(config);
  if (pool.length === 0 || take <= 0) return [];
  if (config.shuffleQuestions) {
    shuffleInPlace(pool);
  }
  return pool.slice(0, take);
}

export function resolveEssaysForSubmission(
  config: AssignmentExamConfig,
  quizData?: StudentQuizSubmissionData | null
): EssayQuestion[] {
  const pool = config.essayQuestions ?? [];
  if (pool.length === 0) return [];

  const selectedNums =
    quizData?.selectedEssayNumbers && quizData.selectedEssayNumbers.length > 0
      ? quizData.selectedEssayNumbers
      : (quizData?.essayAnswers ?? []).map((e) => e.questionNumber);

  if (selectedNums.length > 0) {
    const byNum = new Map<number, EssayQuestion>();
    for (const eq of pool) byNum.set(eq.number, eq);
    const resolved = selectedNums
      .map((n) => byNum.get(n))
      .filter((eq): eq is EssayQuestion => Boolean(eq));
    if (resolved.length > 0) return resolved;
  }

  const take = getEffectiveEssayCount(config);
  return pool.slice(0, take);
}

export function resolveQuestionsForSubmission(
  config: AssignmentExamConfig,
  quizData?: StudentQuizSubmissionData | null
): ExamQuestion[] {
  if (config.questions.length === 0) return [];
  const selectedNums = quizData?.selectedQuestionNumbers ?? [];
  if (selectedNums.length === 0) return config.questions;

  const byNumber = new Map<number, ExamQuestion>();
  for (const q of config.questions) {
    byNumber.set(q.number, q);
  }

  const resolved: ExamQuestion[] = [];
  for (const num of selectedNums) {
    const q = byNumber.get(num);
    if (q) resolved.push(q);
  }
  return resolved.length > 0 ? resolved : config.questions;
}

export function getEffectiveDurationMinutes(
  config: AssignmentExamConfig
): number {
  if (config.durationMinutes != null && config.durationMinutes > 0) {
    return config.durationMinutes;
  }
  if (config.openAt && config.closeAt) {
    const diffMins = Math.floor(
      (config.closeAt.getTime() - config.openAt.getTime()) / 60000
    );
    if (diffMins > 0) return clamp(diffMins, 1, 300);
  }
  return DEFAULT_DURATION_MINUTES;
}

export function getExamWindowStatusAt(
  config: AssignmentExamConfig,
  now: Date = new Date()
): ExamWindowStatus {
  if (!config.openAt || !config.closeAt) return "notScheduled";
  if (now.getTime() < config.openAt.getTime()) return "upcoming";
  if (now.getTime() > config.closeAt.getTime()) return "closed";
  return "open";
}

export function computeExamDeadlineFrom(
  config: AssignmentExamConfig,
  startedAt: Date
): Date {
  const byDuration = new Date(
    startedAt.getTime() + getEffectiveDurationMinutes(config) * 60_000
  );
  if (config.closeAt && config.closeAt.getTime() < byDuration.getTime()) {
    return config.closeAt;
  }
  return byDuration;
}

export function encodeExamDescription(config: AssignmentExamConfig): string {
  const trimmedNote = (config.note ?? "").trim();
  const payload: Record<string, unknown> = {};
  if (trimmedNote) payload.note = trimmedNote;
  if (config.openAt) payload.openAt = config.openAt.toISOString();
  if (config.closeAt) payload.closeAt = config.closeAt.toISOString();
  if (config.durationMinutes != null && config.durationMinutes > 0) {
    payload.durationMinutes = config.durationMinutes;
  }
  if (config.sourceFileName && config.sourceFileName.trim().length > 0) {
    payload.fileName = config.sourceFileName.trim();
  }
  if (config.shuffleQuestions) payload.shuffleQuestions = true;
  if (config.questionsPerExam != null && config.questionsPerExam > 0) {
    payload.questionsPerExam = config.questionsPerExam;
  }
  if (config.trueFalseCount != null && config.trueFalseCount >= 0) {
    payload.trueFalseCount = config.trueFalseCount;
  }
  if (config.essayCountPerExam != null && config.essayCountPerExam >= 0) {
    payload.essayCountPerExam = config.essayCountPerExam;
  }
  if (config.objectiveMaxScore != null && config.objectiveMaxScore >= 0) {
    payload.objectiveMaxScore = Number(config.objectiveMaxScore.toFixed(2));
  }
  if (config.vivaMaxScore != null && config.vivaMaxScore >= 0) {
    payload.vivaMaxScore = Number(config.vivaMaxScore.toFixed(2));
  }
  if (config.essayMaxScore != null && config.essayMaxScore >= 0) {
    payload.essayMaxScore = Number(config.essayMaxScore.toFixed(2));
  }
  if (config.vivaEnabled === false) {
    payload.vivaEnabled = false;
  }
  if (
    config.vivaQuestionCount &&
    config.vivaQuestionCount !== DEFAULT_VIVA_QUESTION_COUNT
  ) {
    payload.vivaQuestionCount = config.vivaQuestionCount;
  }
  if (
    config.maxFocusViolations &&
    config.maxFocusViolations !== DEFAULT_MAX_FOCUS_VIOLATIONS
  ) {
    payload.maxFocusViolations = config.maxFocusViolations;
  }
  if (Object.keys(payload).length === 0) return "";
  return JSON.stringify(payload);
}

export function parseAssignmentExamConfig(
  assignment: AssignmentModel
): AssignmentExamConfig {
  const columnObjectiveMaps: Record<string, unknown>[] = [];
  const columnEssayMaps: Record<string, unknown>[] = [];
  for (const item of assignment.questionsJson) {
    if (isEssayQuestionMap(item)) {
      columnEssayMaps.push(item);
    } else {
      columnObjectiveMaps.push(item);
    }
  }

  const columnQuestions = columnObjectiveMaps.map(examQuestionFromMap);
  const columnEssays: EssayQuestion[] = columnEssayMaps.map((item, idx) =>
    essayQuestionFromMap(item, columnQuestions.length + idx + 1)
  );

  const raw = (assignment.description ?? "").trim();
  if (raw.startsWith("{") && raw.endsWith("}")) {
    try {
      const decoded = JSON.parse(raw);
      if (decoded && typeof decoded === "object" && !Array.isArray(decoded)) {
        const openAt = decoded.openAt ? new Date(String(decoded.openAt)) : null;
        const closeAt = decoded.closeAt
          ? new Date(String(decoded.closeAt))
          : null;

        const rawLegacyQuestions = Array.isArray(decoded.questions)
          ? decoded.questions.filter(
              (e: unknown): e is Record<string, unknown> =>
                e !== null && typeof e === "object"
            )
          : [];

        const legacyQuestions = rawLegacyQuestions
          .filter((e: Record<string, unknown>) => !isEssayQuestionMap(e))
          .map(examQuestionFromMap);

        const resolvedQuestions =
          columnQuestions.length > 0 ? columnQuestions : legacyQuestions;

        // Tương thích ngược: đọc `description.essayQuestions` (hoặc mục `type: "tl"` cũ) nếu cột `questions` chưa có câu tự luận
        const legacyEssayMaps: Record<string, unknown>[] = Array.isArray(
          decoded.essayQuestions
        )
          ? decoded.essayQuestions.filter(
              (e: unknown): e is Record<string, unknown> =>
                e !== null && typeof e === "object"
            )
          : rawLegacyQuestions.filter(isEssayQuestionMap);

        const legacyEssays: EssayQuestion[] = legacyEssayMaps.map(
          (item: Record<string, unknown>, idx: number) =>
            essayQuestionFromMap(item, resolvedQuestions.length + idx + 1)
        );

        const essayQuestions: EssayQuestion[] =
          columnEssays.length > 0 ? columnEssays : legacyEssays;

        const rawNote = decoded.note ?? decoded.text;

        return {
          note: rawNote != null ? String(rawNote) : "",
          openAt: openAt && !Number.isNaN(openAt.getTime()) ? openAt : null,
          closeAt: closeAt && !Number.isNaN(closeAt.getTime()) ? closeAt : null,
          durationMinutes:
            typeof decoded.durationMinutes === "number"
              ? Math.trunc(decoded.durationMinutes)
              : null,
          sourceFileName:
            decoded.fileName != null ? String(decoded.fileName) : null,
          questions: resolvedQuestions,
          essayQuestions,
          shuffleQuestions: decoded.shuffleQuestions !== false,
          questionsPerExam:
            typeof decoded.questionsPerExam === "number"
              ? Math.trunc(decoded.questionsPerExam)
              : null,
          trueFalseCount:
            typeof decoded.trueFalseCount === "number"
              ? Math.trunc(decoded.trueFalseCount)
              : null,
          essayCountPerExam:
            typeof decoded.essayCountPerExam === "number"
              ? Math.trunc(decoded.essayCountPerExam)
              : null,
          objectiveMaxScore:
            typeof decoded.objectiveMaxScore === "number"
              ? Number(decoded.objectiveMaxScore.toFixed(2))
              : null,
          vivaMaxScore:
            typeof decoded.vivaMaxScore === "number"
              ? Number(decoded.vivaMaxScore.toFixed(2))
              : null,
          essayMaxScore:
            typeof decoded.essayMaxScore === "number"
              ? Number(decoded.essayMaxScore.toFixed(2))
              : null,
          vivaEnabled: true,
          vivaQuestionCount:
            typeof decoded.questionsPerExam === "number" &&
            decoded.questionsPerExam > 0
              ? Math.trunc(decoded.questionsPerExam)
              : resolvedQuestions.length > 0
                ? resolvedQuestions.length
                : DEFAULT_VIVA_QUESTION_COUNT,
          maxFocusViolations:
            typeof decoded.maxFocusViolations === "number" &&
            decoded.maxFocusViolations > 0
              ? Math.trunc(decoded.maxFocusViolations)
              : DEFAULT_MAX_FOCUS_VIOLATIONS,
        };
      }
    } catch {
      // Fallback to plain description
    }
  }

  return {
    note: raw,
    openAt: null,
    closeAt: null,
    durationMinutes: null,
    sourceFileName: null,
    questions: columnQuestions,
    essayQuestions: columnEssays,
    shuffleQuestions: true,
    questionsPerExam: null,
    trueFalseCount: null,
    essayCountPerExam: null,
    objectiveMaxScore: null,
    vivaMaxScore: null,
    essayMaxScore: null,
    vivaEnabled: true,
    vivaQuestionCount:
      columnQuestions.length > 0
        ? columnQuestions.length
        : DEFAULT_VIVA_QUESTION_COUNT,
    maxFocusViolations: DEFAULT_MAX_FOCUS_VIOLATIONS,
  };
}

// ==================== STUDENT QUIZ SUBMISSION DATA ====================

export function encodeQuizAnswersPayload(
  data: StudentQuizSubmissionData
): Record<string, unknown>[] {
  const orderedNumbers: number[] = [];
  const seen = new Set<number>();

  for (const num of data.selectedQuestionNumbers) {
    if (!seen.has(num)) {
      seen.add(num);
      orderedNumbers.push(num);
    }
  }

  const extraNumbers: number[] = [];
  for (const key of [
    ...Object.keys(data.answers),
    ...Object.keys(data.trueFalseAnswers),
  ]) {
    const parsed = Number.parseInt(key.trim(), 10);
    if (!Number.isNaN(parsed) && !seen.has(parsed)) {
      seen.add(parsed);
      extraNumbers.push(parsed);
    }
  }
  extraNumbers.sort((a, b) => a - b);
  orderedNumbers.push(...extraNumbers);

  return orderedNumbers.map((num) => {
    const key = String(num);
    const tfMap = data.trueFalseAnswers[key];
    const picked = data.answers[key]?.trim();
    let answerValue: unknown = null;
    if (tfMap && Object.keys(tfMap).length > 0) {
      const sorted: Record<string, boolean> = {};
      for (const k of Object.keys(tfMap).sort()) {
        sorted[k] = tfMap[k];
      }
      answerValue = sorted;
    } else if (picked && picked.length > 0) {
      answerValue = picked.toUpperCase();
    }
    return { question: num, answer: answerValue };
  });
}

/**
 * Lưu metadata mở rộng (startedAt, selectedEssayNumbers, essayAnswers,
 * gradingDetails, và bản dự phòng vivaDetails) vào `submissions.content` (`JSONB`).
 * Các chỉ số `focus_violations` và `viva_understanding_pct` lưu ở cột SQL riêng trên `submissions`.
 */
export function encodeQuizSubmissionContent(
  data: StudentQuizSubmissionData
): string {
  const payload: Record<string, unknown> = {};
  if (data.startedAt) payload.startedAt = data.startedAt.toISOString();
  if (data.note && data.note.trim().length > 0) {
    payload.note = data.note.trim();
  }
  if (data.interviewRecords && data.interviewRecords.length > 0) {
    // Lưu kèm metadata bổ sung (topic, rating, aiFeedback) trong content
    // vì trigger `guard_interview_answer_fields` trên DB chỉ cho SV lưu question/answer.
    payload.vivaDetails = data.interviewRecords.map(interviewRecordToMap);
  }
  if (data.essayAnswers && data.essayAnswers.length > 0) {
    payload.essayAnswers = data.essayAnswers;
  }
  if (data.selectedEssayNumbers && data.selectedEssayNumbers.length > 0) {
    payload.selectedEssayNumbers = data.selectedEssayNumbers;
  }
  if (data.gradingDetails) {
    payload.gradingDetails = data.gradingDetails;
  }
  if (Object.keys(payload).length === 0) return "";
  return JSON.stringify(payload);
}

function parseQuizAnswers(raw: unknown): {
  answers: Record<string, string>;
  trueFalseAnswers: Record<string, Record<string, boolean>>;
  selectedQuestionNumbers: number[];
  hasData: boolean;
} {
  if (raw == null) {
    return {
      answers: {},
      trueFalseAnswers: {},
      selectedQuestionNumbers: [],
      hasData: false,
    };
  }

  if (Array.isArray(raw)) {
    const answers: Record<string, string> = {};
    const trueFalseAnswers: Record<string, Record<string, boolean>> = {};
    const selectedQuestionNumbers: number[] = [];
    const seen = new Set<number>();

    for (const item of raw) {
      if (!item || typeof item !== "object" || Array.isArray(item)) continue;
      const obj = item as Record<string, unknown>;
      const rawQ = obj.question ?? obj.number ?? obj.q;
      const qNum =
        typeof rawQ === "number"
          ? Math.trunc(rawQ)
          : Number.parseInt(String(rawQ ?? ""), 10);
      if (Number.isNaN(qNum)) continue;
      if (!seen.has(qNum)) {
        seen.add(qNum);
        selectedQuestionNumbers.push(qNum);
      }

      const qKey = String(qNum);
      const rawAns = obj.answer;
      if (rawAns && typeof rawAns === "object" && !Array.isArray(rawAns)) {
        const inner: Record<string, boolean> = {};
        for (const [optK, optV] of Object.entries(
          rawAns as Record<string, unknown>
        )) {
          const cleanOpt = optK.trim().toUpperCase();
          if (cleanOpt && typeof optV === "boolean") {
            inner[cleanOpt] = optV;
          }
        }
        if (Object.keys(inner).length > 0) {
          trueFalseAnswers[qKey] = inner;
        }
      } else if (rawAns != null) {
        const val = String(rawAns).trim().toUpperCase();
        if (val) answers[qKey] = val;
      }
    }

    return {
      answers,
      trueFalseAnswers,
      selectedQuestionNumbers,
      hasData: selectedQuestionNumbers.length > 0,
    };
  }

  if (typeof raw !== "object") {
    return {
      answers: {},
      trueFalseAnswers: {},
      selectedQuestionNumbers: [],
      hasData: false,
    };
  }

  const obj = raw as Record<string, unknown>;
  if (Array.isArray(obj.answers)) {
    return parseQuizAnswers(obj.answers);
  }

  const answers: Record<string, string> = {};
  const trueFalseAnswers: Record<string, Record<string, boolean>> = {};

  if (obj.answers && typeof obj.answers === "object") {
    for (const [k, v] of Object.entries(obj.answers as Record<string, unknown>)) {
      const key = k.trim();
      if (!key) continue;
      if (v && typeof v === "object" && !Array.isArray(v)) {
        const inner: Record<string, boolean> = {};
        for (const [optK, optV] of Object.entries(
          v as Record<string, unknown>
        )) {
          const cleanOpt = optK.trim().toUpperCase();
          if (cleanOpt && typeof optV === "boolean") {
            inner[cleanOpt] = optV;
          }
        }
        if (Object.keys(inner).length > 0) {
          trueFalseAnswers[key] = inner;
        }
      } else {
        const val = String(v ?? "")
          .trim()
          .toUpperCase();
        if (val) answers[key] = val;
      }
    }
  }

  if (obj.trueFalseAnswers && typeof obj.trueFalseAnswers === "object") {
    for (const [qKey, innerVal] of Object.entries(
      obj.trueFalseAnswers as Record<string, unknown>
    )) {
      const cleanQKey = qKey.trim();
      if (!cleanQKey || !innerVal || typeof innerVal !== "object") continue;
      const inner: Record<string, boolean> = {};
      for (const [optK, optV] of Object.entries(
        innerVal as Record<string, unknown>
      )) {
        const cleanOpt = optK.trim().toUpperCase();
        if (cleanOpt && typeof optV === "boolean") {
          inner[cleanOpt] = optV;
        }
      }
      if (Object.keys(inner).length > 0) {
        trueFalseAnswers[cleanQKey] = inner;
      }
    }
  }

  const selectedQuestionNumbers: number[] = Array.isArray(obj.questionNumbers)
    ? obj.questionNumbers
        .map((e: unknown) =>
          typeof e === "number" ? Math.trunc(e) : Number.parseInt(String(e), 10)
        )
        .filter((n: number) => !Number.isNaN(n))
    : [];

  const hasData =
    "answers" in obj || "trueFalseAnswers" in obj || "questionNumbers" in obj;

  return {
    answers,
    trueFalseAnswers,
    selectedQuestionNumbers,
    hasData,
  };
}

function mergeInterviewRecords(
  sqlRecords: InterviewQuestionRecord[],
  contentDetails: InterviewQuestionRecord[]
): InterviewQuestionRecord[] {
  if (sqlRecords.length === 0) return contentDetails;
  if (contentDetails.length === 0) return sqlRecords;

  const detailByNum = new Map<number, InterviewQuestionRecord>();
  for (const d of contentDetails) {
    detailByNum.set(d.number, d);
  }

  const merged = sqlRecords.map((sql) => {
    const det = detailByNum.get(sql.number);
    if (!det) return sql;
    return {
      ...det,
      ...sql,
      // Ưu tiên đánh giá từ DB nếu giảng viên đã lưu, fallback về metadata AI trong content
      isCorrect: sql.isCorrect ?? det.isCorrect ?? null,
      aiFeedback: sql.aiFeedback || det.aiFeedback || null,
      expectedAnswer: sql.expectedAnswer || det.expectedAnswer || null,
      lecturerFeedback: sql.lecturerFeedback || det.lecturerFeedback || null,
      topic: sql.topic || det.topic || null,
      rating: sql.rating || det.rating || null,
      sourceQuestions: sql.sourceQuestions ?? det.sourceQuestions,
      mode: sql.mode ?? det.mode ?? null,
      sourceQuestionType: sql.sourceQuestionType ?? det.sourceQuestionType ?? null,
      subStatements:
        sql.subStatements && sql.subStatements.length > 0
          ? sql.subStatements
          : det.subStatements,
      images:
        sql.images && sql.images.length > 0 ? sql.images : det.images,
      ocrText: sql.ocrText || det.ocrText || null,
      ocrConfidence: sql.ocrConfidence ?? det.ocrConfidence ?? null,
      ocrStatus: sql.ocrStatus ?? det.ocrStatus ?? null,
      studentEditedOcr: sql.studentEditedOcr ?? det.studentEditedOcr ?? null,
    };
  });

  // Bổ sung nếu content có câu chưa có trong SQL
  const sqlNums = new Set(sqlRecords.map((r) => r.number));
  for (const det of contentDetails) {
    if (!sqlNums.has(det.number)) merged.push(det);
  }
  return merged.sort((a, b) => a.number - b.number);
}

export function tryParseQuizSubmissionContent(
  rawContent?: string | null
): StudentQuizSubmissionData | null {
  const raw = (rawContent ?? "").trim();
  if (!raw.startsWith("{") || !raw.endsWith("}")) return null;
  try {
    const decoded = JSON.parse(raw);
    if (!decoded || typeof decoded !== "object" || Array.isArray(decoded)) {
      return null;
    }

    const obj = decoded as Record<string, unknown>;
    const isQuizPayload =
      obj[QUIZ_SUB_ENVELOPE_KEY] != null ||
      "startedAt" in obj ||
      "answers" in obj ||
      "trueFalseAnswers" in obj ||
      "questionNumbers" in obj ||
      "autoScore" in obj ||
      "submitReason" in obj ||
      "focusViolations" in obj ||
      "essayAnswers" in obj ||
      "vivaDetails" in obj ||
      "gradingDetails" in obj ||
      "interviewCompleted" in obj ||
      "interviewRecords" in obj ||
      "vivaCompleted" in obj ||
      "vivaRecords" in obj;
    if (!isQuizPayload) return null;

    const parsedQuiz = parseQuizAnswers(obj);

    const rawRecords = obj.vivaDetails ?? obj.interviewRecords ?? obj.vivaRecords;
    const interviewRecords: InterviewQuestionRecord[] = Array.isArray(rawRecords)
      ? rawRecords
          .filter(
            (e: unknown): e is Record<string, unknown> =>
              e !== null && typeof e === "object"
          )
          .map(interviewRecordFromMap)
      : [];

    const essayAnswers: EssaySubmissionItem[] = Array.isArray(obj.essayAnswers)
      ? obj.essayAnswers
          .filter(
            (e: unknown): e is Record<string, unknown> =>
              e !== null && typeof e === "object"
          )
          .map(essaySubmissionItemFromMap)
      : [];

    const rawInterviewScore = obj.interviewScore ?? obj.vivaScore;
    const rawSummary = obj.interviewAiSummary ?? obj.vivaAiSummary;

    const parseDate = (v: unknown) => {
      if (!v) return null;
      const d = new Date(String(v));
      return Number.isNaN(d.getTime()) ? null : d;
    };

    const gradingDetails =
      obj.gradingDetails && typeof obj.gradingDetails === "object"
        ? (obj.gradingDetails as SubmissionGradingDetails)
        : null;

    const selectedEssayNumbers: number[] = Array.isArray(obj.selectedEssayNumbers)
      ? obj.selectedEssayNumbers
          .map((e: unknown) => Number.parseInt(String(e), 10))
          .filter((n: number) => !Number.isNaN(n))
      : [];

    return {
      answers: parsedQuiz.answers,
      trueFalseAnswers: parsedQuiz.trueFalseAnswers,
      selectedQuestionNumbers: parsedQuiz.selectedQuestionNumbers,
      selectedEssayNumbers,
      note: obj.note != null ? String(obj.note) : "",
      autoSubmitted: obj.autoSubmitted === true,
      submitReason: obj.submitReason != null ? String(obj.submitReason) : null,
      startedAt: parseDate(obj.startedAt),
      submittedAt: parseDate(obj.submittedAt),
      autoScore: typeof obj.autoScore === "number" ? obj.autoScore : null,
      focusViolations:
        typeof obj.focusViolations === "number"
          ? Math.max(0, Math.trunc(obj.focusViolations))
          : 0,
      interviewCompleted:
        obj.interviewCompleted === true || obj.vivaCompleted === true,
      interviewScore:
        typeof rawInterviewScore === "number" ? rawInterviewScore : null,
      interviewAiSummary: rawSummary != null ? String(rawSummary) : null,
      vivaUnderstandingPct:
        typeof obj.vivaUnderstandingPct === "number"
          ? Math.round(obj.vivaUnderstandingPct)
          : null,
      interviewRecords,
      essayAnswers,
      gradingDetails,
    };
  } catch {
    return null;
  }
}

export function resolveQuizDataFromSubmission(
  sub: SubmissionModel
): StudentQuizSubmissionData | null {
  const parsedQuiz = parseQuizAnswers(sub.quizAnswers);
  const parsedContent = tryParseQuizSubmissionContent(sub.content);
  const hasSqlMeta =
    sub.autoScore != null ||
    (sub.submitReason != null && sub.submitReason.trim().length > 0);
  const hasSqlInterview =
    sub.interviewCompleted ||
    sub.interviewScore != null ||
    (sub.interviewAiFeedback != null &&
      sub.interviewAiFeedback.trim().length > 0) ||
    sub.interviewAnswers.length > 0;

  if (
    !parsedQuiz.hasData &&
    !hasSqlMeta &&
    !hasSqlInterview &&
    !parsedContent
  ) {
    return null;
  }

  const effectiveReason =
    sub.submitReason && sub.submitReason.trim().length > 0
      ? sub.submitReason
      : parsedContent?.submitReason ?? null;
  const effectiveAutoSubmitted =
    effectiveReason === SUBMIT_REASON_TIMEOUT ||
    effectiveReason === SUBMIT_REASON_LEFT_SCREEN ||
    parsedContent?.autoSubmitted === true;

  const effectiveRecords = mergeInterviewRecords(
    sub.interviewAnswers,
    parsedContent?.interviewRecords ?? []
  );

  const effectiveSummary =
    sub.interviewAiFeedback && sub.interviewAiFeedback.trim().length > 0
      ? sub.interviewAiFeedback
      : parsedContent?.interviewAiSummary ?? null;

  return {
    answers: parsedQuiz.hasData
      ? parsedQuiz.answers
      : parsedContent?.answers ?? {},
    trueFalseAnswers: parsedQuiz.hasData
      ? parsedQuiz.trueFalseAnswers
      : parsedContent?.trueFalseAnswers ?? {},
    selectedQuestionNumbers:
      parsedQuiz.selectedQuestionNumbers.length > 0
        ? parsedQuiz.selectedQuestionNumbers
        : parsedContent?.selectedQuestionNumbers ?? [],
    selectedEssayNumbers: parsedContent?.selectedEssayNumbers ?? [],
    note: parsedContent?.note ?? "",
    autoSubmitted: effectiveAutoSubmitted,
    submitReason: effectiveReason,
    startedAt: parsedContent?.startedAt ?? null,
    submittedAt: sub.submittedAt ?? parsedContent?.submittedAt ?? null,
    autoScore: sub.autoScore ?? parsedContent?.autoScore ?? null,
    focusViolations:
      sub.focusViolations != null
        ? Math.max(0, Math.trunc(sub.focusViolations))
        : parsedContent?.focusViolations ?? 0,
    interviewCompleted:
      sub.interviewCompleted || parsedContent?.interviewCompleted === true,
    interviewScore: sub.interviewScore ?? parsedContent?.interviewScore ?? null,
    interviewAiSummary: effectiveSummary,
    vivaUnderstandingPct:
      sub.vivaUnderstandingPct ?? parsedContent?.vivaUnderstandingPct ?? null,
    interviewRecords: effectiveRecords,
    essayAnswers: parsedContent?.essayAnswers ?? [],
    gradingDetails: parsedContent?.gradingDetails ?? null,
  };
}

/**
 * Chấm chi tiết từng câu Phần I (Trắc nghiệm) & Phần II (Đúng/Sai),
 * hỗ trợ điểm thành phần cho Đúng/Sai (VD: đúng >= 1/2 ý được 50% điểm câu).
 */
export function evaluateQuizSubmissionDetailed(
  data: StudentQuizSubmissionData,
  questions: ExamQuestion[],
  objectiveMaxScore: number
): DetailedQuizEvaluationResult {
  if (questions.length === 0) {
    return {
      answeredCount:
        Object.keys(data.answers).length +
        Object.keys(data.trueFalseAnswers).length,
      correctCount: 0,
      totalQuestions: 0,
      autoScore: data.autoScore ?? 0,
      objectiveMaxScore,
      items: [],
    };
  }

  const maxPerQuestion = Number((objectiveMaxScore / questions.length).toFixed(4));
  let answered = 0;
  let fullCorrect = 0;
  let totalEarned = 0;
  const items: ObjectiveQuestionResult[] = [];

  questions.forEach((q, idx) => {
    const displayNumber = idx + 1;
    if (isTrueFalseQuestion(q)) {
      const tfMap = data.trueFalseAnswers[String(q.number)];
      const answeredSub = tfMap ? Object.keys(tfMap).length : 0;
      if (answeredSub > 0) answered++;

      const totalOpts = q.options.length;
      let matched = 0;
      for (const opt of q.options) {
        const pick = tfMap?.[opt.label.trim().toUpperCase()];
        if (typeof pick === "boolean" && pick === opt.isCorrect) {
          matched++;
        }
      }

      let ratio = 0;
      let status: ObjectiveQuestionResult["status"] = "unanswered";
      if (answeredSub === 0) {
        status = "unanswered";
        ratio = 0;
      } else if (totalOpts > 0 && matched === totalOpts) {
        status = "correct";
        ratio = 1;
        fullCorrect++;
      } else {
        status = "wrong";
        ratio = 0;
      }

      const earned = Number((maxPerQuestion * ratio).toFixed(2));
      totalEarned += earned;
      items.push({
        questionNumber: q.number,
        displayNumber,
        type: "trueFalse",
        earnedPoints: earned,
        maxPoints: Number(maxPerQuestion.toFixed(2)),
        status,
        matchedCount: matched,
        totalOptions: totalOpts,
      });
    } else {
      const picked = data.answers[String(q.number)]?.toUpperCase();
      const right = getCorrectLabel(q)?.toUpperCase();
      let status: ObjectiveQuestionResult["status"] = "unanswered";
      let earned = 0;
      if (picked && picked.length > 0) {
        answered++;
        if (right && picked === right) {
          status = "correct";
          earned = Number(maxPerQuestion.toFixed(2));
          fullCorrect++;
        } else {
          status = "wrong";
        }
      }
      totalEarned += earned;
      items.push({
        questionNumber: q.number,
        displayNumber,
        type: "singleChoice",
        earnedPoints: earned,
        maxPoints: Number(maxPerQuestion.toFixed(2)),
        status,
        matchedCount: status === "correct" ? 1 : 0,
        totalOptions: 1,
      });
    }
  });

  const clampedScore = Number(
    Math.min(objectiveMaxScore, totalEarned).toFixed(2)
  );

  return {
    answeredCount: answered,
    correctCount: fullCorrect,
    totalQuestions: questions.length,
    autoScore: clampedScore,
    objectiveMaxScore,
    items,
  };
}

export function evaluateQuizSubmission(
  data: StudentQuizSubmissionData,
  questions: ExamQuestion[],
  maxScore: number
): QuizEvaluationResult {
  const detailed = evaluateQuizSubmissionDetailed(data, questions, maxScore);
  return {
    answeredCount: detailed.answeredCount,
    correctCount: detailed.correctCount,
    totalQuestions: detailed.totalQuestions,
    autoScore: detailed.autoScore,
  };
}

export function getWrongQuestionsFrom(
  data: StudentQuizSubmissionData,
  questions: ExamQuestion[]
): ExamQuestion[] {
  return questions.filter((q) => {
    if (isTrueFalseQuestion(q)) {
      if (q.options.length === 0) return false;
      const tfMap = data.trueFalseAnswers[String(q.number)];
      for (const opt of q.options) {
        const pick = tfMap?.[opt.label.trim().toUpperCase()];
        if (typeof pick !== "boolean" || pick !== opt.isCorrect) {
          return true;
        }
      }
      return false;
    }
    const right = getCorrectLabel(q)?.trim().toUpperCase();
    if (!right) return false;
    const picked = data.answers[String(q.number)]?.trim().toUpperCase();
    return !picked || picked !== right;
  });
}

export function getWrongInterviewRecords(
  data?: StudentQuizSubmissionData | null
): InterviewQuestionRecord[] {
  if (!data) return [];
  return data.interviewRecords.filter(
    (r) => r.isCorrect === false || r.rating === "can_cai_thien"
  );
}

export function sortAssignmentsByCreatedAt(
  items: AssignmentModel[]
): AssignmentModel[] {
  return [...items].sort((a, b) => {
    const aTime = a.createdAt?.getTime();
    const bTime = b.createdAt?.getTime();
    if (aTime != null && bTime != null) return aTime - bTime;
    if (aTime != null) return -1;
    if (bTime != null) return 1;
    return a.id.localeCompare(b.id);
  });
}

export function resolveSubmissionScore(
  sub: SubmissionModel,
  examConfig: AssignmentExamConfig,
  maxScore: number
): number | null {
  if (sub.score != null) return sub.score;
  const quiz = resolveQuizDataFromSubmission(sub);
  if (!quiz) return null;
  if (
    quiz.gradingDetails?.finalizedAt &&
    quiz.gradingDetails?.finalTotalScore != null
  ) {
    return quiz.gradingDetails.finalTotalScore;
  }
  const alloc = getExamScoreAllocation(examConfig, maxScore);
  // Nếu đề có phần Tự luận hoặc Vấn đáp có điểm riêng mà giảng viên chưa chốt -> chờ chốt điểm
  if (alloc.essayMaxScore > 0 || alloc.vivaMaxScore > 0) return null;
  const examQuestions = resolveQuestionsForSubmission(examConfig, quiz);
  if (examQuestions.length > 0) {
    return evaluateQuizSubmission(
      quiz,
      examQuestions,
      alloc.objectiveMaxScore
    ).autoScore;
  }
  return quiz.autoScore ?? null;
}

/**
 * Tổng hợp điểm 3 phần (Trắc nghiệm, Vấn đáp, Tự luận), tổng điểm,
 * trạng thái ("Đã chấm" | "AI chấm, chờ Giảng viên chốt") và nhận xét AI / Giảng viên.
 */
export function resolveSubmissionScoreBreakdown(
  sub: SubmissionModel,
  examConfig: AssignmentExamConfig,
  fallbackMaxScore: number
): StudentScoreBreakdown {
  const quiz = resolveQuizDataFromSubmission(sub);
  const attemptQs = resolveQuestionsForSubmission(examConfig, quiz);
  const attemptEssays = resolveEssaysForSubmission(examConfig, quiz);
  const alloc = getExamScoreAllocation(
    examConfig,
    fallbackMaxScore,
    attemptEssays
  );
  const totalMaxScore = getEffectiveTotalMaxScore(
    examConfig,
    fallbackMaxScore,
    attemptEssays
  );

  const detailedEval = quiz
    ? evaluateQuizSubmissionDetailed(quiz, attemptQs, alloc.objectiveMaxScore)
    : null;
  const objectiveScore = Number(
    (detailedEval?.autoScore ?? sub.autoScore ?? quiz?.autoScore ?? 0).toFixed(
      2
    )
  );

  const details = quiz?.gradingDetails ?? null;
  const isFinalized =
    sub.score != null ||
    Boolean(details?.finalizedAt) ||
    (alloc.vivaMaxScore <= 0 && alloc.essayMaxScore <= 0);

  const aiVivaScore =
    alloc.vivaMaxScore <= 0
      ? 0
      : details?.aiSuggestedVivaScore != null
        ? Number(details.aiSuggestedVivaScore.toFixed(2))
        : null;
  const lecturerVivaScore =
    alloc.vivaMaxScore <= 0
      ? 0
      : sub.interviewScore != null
        ? Number(sub.interviewScore.toFixed(2))
        : details?.vivaLecturerScore != null
          ? Number(details.vivaLecturerScore.toFixed(2))
          : aiVivaScore;

  const vivaScore = isFinalized ? lecturerVivaScore : aiVivaScore;
  const vivaStatus: "Đã chấm" | "AI chấm, chờ Giảng viên chốt" =
    isFinalized || alloc.vivaMaxScore <= 0
      ? "Đã chấm"
      : "AI chấm, chờ Giảng viên chốt";

  const computedAiEssayFromItems =
    details?.essayItems && details.essayItems.length > 0
      ? Number(
          Math.min(
            alloc.essayMaxScore,
            details.essayItems.reduce(
              (acc, it) =>
                acc +
                (Number.isFinite(it.aiSuggestedScore)
                  ? it.aiSuggestedScore
                  : 0),
              0
            )
          ).toFixed(2)
        )
      : null;

  const aiEssayScore =
    alloc.essayMaxScore <= 0
      ? 0
      : details?.aiEssayTotal != null
        ? Number(details.aiEssayTotal.toFixed(2))
        : computedAiEssayFromItems;

  const lecturerEssayScore =
    alloc.essayMaxScore <= 0
      ? 0
      : sub.essayScore != null
        ? Number(sub.essayScore.toFixed(2))
        : details?.essayTotal != null
          ? Number(details.essayTotal.toFixed(2))
          : details?.essayItems && details.essayItems.length > 0
            ? Number(
                Math.min(
                  alloc.essayMaxScore,
                  details.essayItems.reduce(
                    (acc, it) =>
                      acc +
                      (Number.isFinite(it.lecturerScore) ? it.lecturerScore : 0),
                    0
                  )
                ).toFixed(2)
              )
            : aiEssayScore;

  const essayScore = isFinalized ? lecturerEssayScore : aiEssayScore;
  const essayStatus: "Đã chấm" | "AI chấm, chờ Giảng viên chốt" =
    isFinalized || alloc.essayMaxScore <= 0
      ? "Đã chấm"
      : "AI chấm, chờ Giảng viên chốt";

  let totalScore: number | null = null;
  if (isFinalized) {
    if (sub.score != null) {
      totalScore = Number(sub.score.toFixed(2));
    } else if (details?.finalTotalScore != null) {
      totalScore = Number(details.finalTotalScore.toFixed(2));
    } else {
      totalScore = Number(
        Math.min(
          totalMaxScore,
          objectiveScore + (vivaScore ?? 0) + (essayScore ?? 0)
        ).toFixed(2)
      );
    }
  } else if (details?.aiTotalScore != null) {
    totalScore = Number(
      Math.min(totalMaxScore, details.aiTotalScore).toFixed(2)
    );
  } else if (
    (alloc.vivaMaxScore <= 0 || aiVivaScore != null) &&
    (alloc.essayMaxScore <= 0 || aiEssayScore != null)
  ) {
    totalScore = Number(
      Math.min(
        totalMaxScore,
        objectiveScore + (aiVivaScore ?? 0) + (aiEssayScore ?? 0)
      ).toFixed(2)
    );
  }

  const totalStatus: "Đã chấm" | "AI chấm, chờ Giảng viên chốt" = isFinalized
    ? "Đã chấm"
    : "AI chấm, chờ Giảng viên chốt";

  const aiFeedback =
    details?.aiOverallFeedback?.trim() ||
    quiz?.interviewAiSummary?.trim() ||
    null;
  const vivaAiRationale = details?.vivaAiRationale?.trim() || null;
  const lecturerFeedback = sub.feedback?.trim() || null;

  return {
    isFinalized,
    totalMaxScore,
    objectiveScore,
    objectiveMaxScore: alloc.objectiveMaxScore,
    objectiveStatus: "Đã chấm",
    vivaScore,
    vivaMaxScore: alloc.vivaMaxScore,
    vivaStatus,
    essayScore,
    essayMaxScore: alloc.essayMaxScore,
    essayStatus,
    totalScore,
    totalStatus,
    aiFeedback,
    vivaAiRationale,
    lecturerFeedback,
  };
}

// ==================== SAMPLE DEMO EXAM (HACKATHON PRESET) ====================

export const SAMPLE_CALCULUS_QUESTIONS: ExamQuestion[] = [
  {
    number: 1,
    type: "singleChoice",
    topic: "GIỚI HẠN DẠNG 0/0",
    question:
      "Khi $x \\to 0$, giới hạn $L = \\lim_{x \\to 0} \\frac{\\sin(3x)}{x}$ có giá trị bằng bao nhiêu?",
    options: [
      { label: "A", text: "$1$", isCorrect: false },
      { label: "B", text: "$3$", isCorrect: true },
      { label: "C", text: "$0$", isCorrect: false },
      { label: "D", text: "$\\frac{1}{3}$", isCorrect: false },
    ],
  },
  {
    number: 2,
    type: "singleChoice",
    topic: "ĐẠO HÀM HÀM HỢP",
    question:
      "Đạo hàm cấp 1 của hàm số $y = \\ln(x^2 + 1)$ là biểu thức nào sau đây?",
    options: [
      { label: "A", text: "$\\frac{1}{x^2 + 1}$", isCorrect: false },
      { label: "B", text: "$\\frac{x}{x^2 + 1}$", isCorrect: false },
      { label: "C", text: "$\\frac{2x}{x^2 + 1}$", isCorrect: true },
      { label: "D", text: "$2x \\cdot \\ln(x^2 + 1)$", isCorrect: false },
    ],
  },
  {
    number: 3,
    type: "singleChoice",
    topic: "TÍCH PHÂN ĐỔI BIẾN",
    question:
      "Khi tính tích phân $I = \\int_0^1 x \\cdot e^{x^2}\\,dx$ bằng phép đặt ẩn phụ $u = x^2$, cặp cận mới và biểu thức theo $u$ là:",
    options: [
      { label: "A", text: "$u = x^2$, cận $[0, 1]$, $I = \\frac{1}{2}\\int_0^1 e^u\\,du$", isCorrect: true },
      { label: "B", text: "$u = x^2$, cận $[0, 2]$, $I = \\int_0^2 e^u\\,du$", isCorrect: false },
      { label: "C", text: "$u = e^{x^2}$, cận $[0, 1]$, $I = \\int_0^1 u\\,du$", isCorrect: false },
      { label: "D", text: "$u = x^2$, cận $[1, e]$, $I = 2\\int_1^e e^u\\,du$", isCorrect: false },
    ],
  },
  {
    number: 4,
    type: "singleChoice",
    topic: "NGUYÊN HÀM CƠ BẢN",
    question:
      "Họ nguyên hàm của hàm số $f(x) = \\frac{1}{x}$ trên khoảng $(0, +\\infty)$ là:",
    options: [
      { label: "A", text: "$-\\frac{1}{x^2} + C$", isCorrect: false },
      { label: "B", text: "$\\ln|x| + C$", isCorrect: true },
      { label: "C", text: "$e^x + C$", isCorrect: false },
      { label: "D", text: "$x\\ln x - x + C$", isCorrect: false },
    ],
  },
  {
    number: 5,
    type: "singleChoice",
    topic: "TÍCH PHÂN SUY RỘNG LOẠI 1",
    question:
      "Tích phân suy rộng $J = \\int_1^{+\\infty} \\frac{1}{x^p}\\,dx$ hội tụ khi và chỉ khi tham số thực $p$ thỏa mãn:",
    options: [
      { label: "A", text: "$p > 0$", isCorrect: false },
      { label: "B", text: "$p \\ge 1$", isCorrect: false },
      { label: "C", text: "$p > 1$", isCorrect: true },
      { label: "D", text: "$0 < p < 1$", isCorrect: false },
    ],
  },
  {
    number: 6,
    type: "trueFalse",
    topic: "TÍNH CHẤT TÍCH PHÂN XÁC ĐỊNH",
    question:
      "Xét tính Đúng / Sai của các mệnh đề sau về tích phân xác định của hàm liên tục trên $[a, b]$:",
    options: [
      { label: "A", text: "$\\int_a^b f(x)\\,dx = -\\int_b^a f(x)\\,dx$", isCorrect: true },
      { label: "B", text: "Nếu $f(x) \\ge 0$ trên $[a, b]$ thì $\\int_a^b f(x)\\,dx \\ge 0$", isCorrect: true },
      { label: "C", text: "$\\int_a^b f(x)g(x)\\,dx = \\left(\\int_a^b f(x)\\,dx\\right)\\left(\\int_a^b g(x)\\,dx\\right)$", isCorrect: false },
      { label: "D", text: "Tích phân xác định không phụ thuộc vào ký hiệu biến lấy tích phân", isCorrect: true },
    ],
  },
  {
    number: 7,
    type: "trueFalse",
    topic: "ĐỔI BIẾN & CẬN TÍCH PHÂN",
    question:
      "Khi áp dụng phương pháp đổi biến $u = \\varphi(x)$ cho $\\int_a^b f(x)\\,dx$, xét các khẳng định sau:",
    options: [
      { label: "A", text: "Bắt buộc đổi cận $x=a \\Rightarrow u=\\varphi(a)$ và $x=b \\Rightarrow u=\\varphi(b)$", isCorrect: true },
      { label: "B", text: "Nếu cận mới tình cờ vẫn là $[0, 1]$ thì không cần ghi bước đổi cận", isCorrect: false },
      { label: "C", text: "Hàm $\\varphi(x)$ cần có đạo hàm liên tục trên $[a, b]$", isCorrect: true },
      { label: "D", text: "Sau khi đổi biến và đổi cận xong vẫn phải trả lại biến $x$ rồi mới thay cận cũ", isCorrect: false },
    ],
  },
  {
    number: 8,
    type: "trueFalse",
    topic: "TÍCH PHÂN TỪNG PHẦN",
    question:
      "Xét công thức tích phân từng phần $\\int u\\,dv = uv - \\int v\\,du$:",
    options: [
      { label: "A", text: "Với $\\int x\\ln(x)\\,dx$, nên ưu tiên đặt $u = \\ln(x)$ và $dv = x\\,dx$", isCorrect: true },
      { label: "B", text: "Với $\\int x e^x\\,dx$, nên ưu tiên đặt $u = x$ và $dv = e^x\\,dx$", isCorrect: true },
      { label: "C", text: "Thứ tự ưu tiên đặt $u$ thường là: Logarit → Đa thức → Lượng giác / Mũ", isCorrect: true },
      { label: "D", text: "Công thức từng phần chỉ áp dụng được cho tích phân bất định", isCorrect: false },
    ],
  },
  {
    number: 9,
    type: "trueFalse",
    topic: "TÍCH PHÂN SUY RỘNG & GIỚI HẠN",
    question:
      "Xét tích phân suy rộng loại 1 dạng $\\int_a^{+\\infty} f(x)\\,dx$:",
    options: [
      { label: "A", text: "Theo định nghĩa, $\\int_a^{+\\infty} f(x)\\,dx = \\lim_{b \\to +\\infty} \\int_a^b f(x)\\,dx$", isCorrect: true },
      { label: "B", text: "Nếu $\\lim_{x \\to +\\infty} f(x) = 0$ thì tích phân luôn hội tụ", isCorrect: false },
      { label: "C", text: "$\\int_1^{+\\infty} \\frac{1}{x}\\,dx$ phân kỳ vì $\\lim_{b \\to +\\infty} \\ln(b) = +\\infty$", isCorrect: true },
      { label: "D", text: "Có thể thay trực tiếp ký hiệu $+\\infty$ vào nguyên hàm mà không cần viết $\\lim$", isCorrect: false },
    ],
  },
  {
    number: 10,
    type: "trueFalse",
    topic: "HÀM CHẴN LẺ TRÊN ĐOẠN ĐỐI XỨNG",
    question:
      "Cho hàm $f(x)$ liên tục trên $[-a, a]$ ($a > 0$). Xét các phát biểu sau:",
    options: [
      { label: "A", text: "Nếu $f(x)$ là hàm lẻ thì $\\int_{-a}^a f(x)\\,dx = 0$", isCorrect: true },
      { label: "B", text: "Nếu $f(x)$ là hàm chẵn thì $\\int_{-a}^a f(x)\\,dx = 2\\int_0^a f(x)\\,dx$", isCorrect: true },
      { label: "C", text: "$\\int_{-1}^1 x^3 \\cos(x)\\,dx = 0$", isCorrect: true },
      { label: "D", text: "$\\int_{-1}^1 x^2\\,dx = 0$", isCorrect: false },
    ],
  },
];

export const SAMPLE_CALCULUS_ESSAYS: EssayQuestion[] = [
  {
    number: 11,
    topic: "TÍCH PHÂN ĐỔI BIẾN CHỨA CĂN THỨC",
    question:
      "Tính tích phân xác định $I = \\int_0^3 \\frac{x}{\\sqrt{x + 1}}\\,dx$ bằng phương pháp đặt ẩn phụ $u = \\sqrt{x + 1}$. Trình bày đầy đủ bước đổi cận.",
    maxPoints: 1.5,
    rubricHint:
      "Đặt u = sqrt(x+1) => u^2 = x+1 => x = u^2 - 1, dx = 2u du. Đổi cận: x=0 -> u=1; x=3 -> u=2. I = 2 * int_1^2 (u^2 - 1) du = 2 * [u^3/3 - u]_1^2 = 8/3.",
  },
  {
    number: 12,
    topic: "TÍCH PHÂN SUY RỘNG LOẠI 1",
    question:
      "Xét sự hội tụ và tính giá trị (nếu có) của tích phân suy rộng $J = \\int_1^{+\\infty} \\frac{1}{x^2}\\,dx$.",
    maxPoints: 1.5,
    rubricHint:
      "Bắt buộc viết định nghĩa giới hạn lim_{b -> +inf} int_1^b x^{-2} dx = lim_{b -> +inf} [-1/x]_1^b = lim_{b -> +inf} (1 - 1/b) = 1 (Hội tụ). Trừ 0.5đ nếu thế trực tiếp cận ∞ mà thiếu bước lấy lim.",
  },
  {
    number: 13,
    topic: "TÍCH PHÂN TỪNG PHẦN KẾT HỢP ĐẠI SỐ",
    question:
      "Tính $K = \\int_1^e x \\cdot \\ln(x)\\,dx$ và giải thích điều kiện chọn $u$ theo thứ tự ưu tiên.",
    maxPoints: 2.0,
    rubricHint:
      "Đặt u = ln(x) => du = (1/x)dx; dv = x dx => v = x^2/2. K = [x^2/2 * ln(x)]_1^e - int_1^e (x/2) dx = e^2/2 - (e^2 - 1)/4 = (e^2 + 1)/4. Giải thích ưu tiên chọn u = ln(x) để đạo hàm khử logarit.",
  },
];
