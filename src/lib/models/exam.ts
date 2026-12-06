import type { AssignmentModel, SubmissionModel } from "./domain";
import {
  type InterviewQuestionRecord,
  interviewRecordFromMap,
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
}

export interface QuizEvaluationResult {
  answeredCount: number;
  correctCount: number;
  totalQuestions: number;
  autoScore: number;
}

export interface AssignmentExamConfig {
  note: string;
  openAt?: Date | null;
  closeAt?: Date | null;
  durationMinutes?: number | null;
  sourceFileName?: string | null;
  questions: ExamQuestion[];
  shuffleQuestions: boolean;
  questionsPerExam?: number | null;
  trueFalseCount?: number | null;
}

export interface StudentQuizSubmissionData {
  answers: Record<string, string>;
  trueFalseAnswers: Record<string, Record<string, boolean>>;
  selectedQuestionNumbers: number[];
  note: string;
  autoSubmitted: boolean;
  submitReason?: string | null;
  startedAt?: Date | null;
  submittedAt?: Date | null;
  autoScore?: number | null;
  interviewCompleted: boolean;
  interviewCompletedAt?: Date | null;
  interviewScore?: number | null;
  interviewAiSummary?: string | null;
  interviewRecords: InterviewQuestionRecord[];
}

export const EXAM_ENVELOPE_KEY = "_methusExamV1";
export const QUIZ_SUB_ENVELOPE_KEY = "_methusQuizSubV1";
export const DEFAULT_DURATION_MINUTES = 45;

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
  };
}

// ==================== ASSIGNMENT EXAM CONFIG ====================

export function clamp(val: number, minVal: number, maxVal: number): number {
  return Math.max(minVal, Math.min(maxVal, val));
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

  const picked = [
    ...scPool.slice(0, dist.singleChoice),
    ...tfPool.slice(0, dist.trueFalse),
  ];

  if (config.shuffleQuestions) {
    shuffleInPlace(picked);
  } else {
    const orderMap = new Map<number, number>();
    config.questions.forEach((q, idx) => orderMap.set(q.number, idx));
    picked.sort(
      (a, b) =>
        (orderMap.get(a.number) ?? a.number) -
        (orderMap.get(b.number) ?? b.number)
    );
  }

  return picked;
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
  if (Object.keys(payload).length === 0) return "";
  return JSON.stringify(payload);
}

export function parseAssignmentExamConfig(
  assignment: AssignmentModel
): AssignmentExamConfig {
  const columnQuestions = assignment.questionsJson.map(examQuestionFromMap);
  const raw = (assignment.description ?? "").trim();
  if (raw.startsWith("{") && raw.endsWith("}")) {
    try {
      const decoded = JSON.parse(raw);
      if (decoded && typeof decoded === "object" && !Array.isArray(decoded)) {
        const openAt = decoded.openAt ? new Date(String(decoded.openAt)) : null;
        const closeAt = decoded.closeAt
          ? new Date(String(decoded.closeAt))
          : assignment.dueDate ?? null;

        const legacyQuestions = Array.isArray(decoded.questions)
          ? decoded.questions
              .filter(
                (e: unknown): e is Record<string, unknown> =>
                  e !== null && typeof e === "object"
              )
              .map(examQuestionFromMap)
          : [];

        const resolvedQuestions =
          columnQuestions.length > 0 ? columnQuestions : legacyQuestions;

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
          shuffleQuestions: decoded.shuffleQuestions === true,
          questionsPerExam:
            typeof decoded.questionsPerExam === "number"
              ? Math.trunc(decoded.questionsPerExam)
              : null,
          trueFalseCount:
            typeof decoded.trueFalseCount === "number"
              ? Math.trunc(decoded.trueFalseCount)
              : null,
        };
      }
    } catch {
      // Fallback to plain description
    }
  }

  return {
    note: raw,
    openAt: null,
    closeAt: assignment.dueDate ?? null,
    durationMinutes: null,
    sourceFileName: null,
    questions: columnQuestions,
    shuffleQuestions: false,
    questionsPerExam: null,
    trueFalseCount: null,
  };
}

// ==================== STUDENT QUIZ SUBMISSION DATA ====================

/**
 * Lưu bài làm trắc nghiệm & đúng/sai dưới dạng mảng JSONB có thứ tự theo đúng
 * `selectedQuestionNumbers` (VD: 32, 26, 9, ...), gộp chung đáp án trắc nghiệm
 * (`"A"`) và đúng/sai (`{"A": true, "B": false}`) vào cùng trường `answer`.
 */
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
 * Chỉ lưu metadata gọn nhẹ không có cột SQL riêng vào `submissions.content` (`JSONB`).
 * Không lặp lại `answers`, `autoScore`, `submitReason`, `interview_*` hay `interviewRecords`.
 */
export function encodeQuizSubmissionContent(
  data: StudentQuizSubmissionData
): string {
  const payload: Record<string, unknown> = {};
  if (data.startedAt) payload.startedAt = data.startedAt.toISOString();
  if (data.note && data.note.trim().length > 0) {
    payload.note = data.note.trim();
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

  // Định dạng mảng JSONB mới: [{ "question": 32, "answer": "C" | {"A": true} | null }, ...]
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

  // Tương thích ngược định dạng object cũ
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
      "interviewCompleted" in obj ||
      "interviewRecords" in obj ||
      "vivaCompleted" in obj ||
      "vivaRecords" in obj;
    if (!isQuizPayload) return null;

    const parsedQuiz = parseQuizAnswers(obj);

    const rawRecords = obj.interviewRecords ?? obj.vivaRecords;
    const interviewRecords: InterviewQuestionRecord[] = Array.isArray(rawRecords)
      ? rawRecords
          .filter(
            (e: unknown): e is Record<string, unknown> =>
              e !== null && typeof e === "object"
          )
          .map(interviewRecordFromMap)
      : [];

    const rawCompletedAt = obj.interviewCompletedAt ?? obj.vivaCompletedAt;
    const rawInterviewScore = obj.interviewScore ?? obj.vivaScore;
    const rawSummary = obj.interviewAiSummary ?? obj.vivaAiSummary;

    const parseDate = (v: unknown) => {
      if (!v) return null;
      const d = new Date(String(v));
      return Number.isNaN(d.getTime()) ? null : d;
    };

    return {
      answers: parsedQuiz.answers,
      trueFalseAnswers: parsedQuiz.trueFalseAnswers,
      selectedQuestionNumbers: parsedQuiz.selectedQuestionNumbers,
      note: obj.note != null ? String(obj.note) : "",
      autoSubmitted: obj.autoSubmitted === true,
      submitReason: obj.submitReason != null ? String(obj.submitReason) : null,
      startedAt: parseDate(obj.startedAt),
      submittedAt: parseDate(obj.submittedAt),
      autoScore: typeof obj.autoScore === "number" ? obj.autoScore : null,
      interviewCompleted:
        obj.interviewCompleted === true || obj.vivaCompleted === true,
      interviewCompletedAt: parseDate(rawCompletedAt),
      interviewScore:
        typeof rawInterviewScore === "number" ? rawInterviewScore : null,
      interviewAiSummary: rawSummary != null ? String(rawSummary) : null,
      interviewRecords,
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

  const effectiveRecords =
    sub.interviewAnswers.length > 0
      ? sub.interviewAnswers
      : parsedContent?.interviewRecords ?? [];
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
    note: parsedContent?.note ?? "",
    autoSubmitted: effectiveAutoSubmitted,
    submitReason: effectiveReason,
    startedAt: parsedContent?.startedAt ?? null,
    submittedAt: sub.submittedAt ?? parsedContent?.submittedAt ?? null,
    autoScore: sub.autoScore ?? parsedContent?.autoScore ?? null,
    interviewCompleted:
      sub.interviewCompleted || parsedContent?.interviewCompleted === true,
    interviewCompletedAt:
      sub.interviewCompletedAt ?? parsedContent?.interviewCompletedAt ?? null,
    interviewScore: sub.interviewScore ?? parsedContent?.interviewScore ?? null,
    interviewAiSummary: effectiveSummary,
    interviewRecords: effectiveRecords,
  };
}

export function evaluateQuizSubmission(
  data: StudentQuizSubmissionData,
  questions: ExamQuestion[],
  maxScore: number
): QuizEvaluationResult {
  if (questions.length === 0) {
    return {
      answeredCount:
        Object.keys(data.answers).length +
        Object.keys(data.trueFalseAnswers).length,
      correctCount: 0,
      totalQuestions: 0,
      autoScore: data.autoScore ?? 0,
    };
  }

  let answered = 0;
  let correct = 0;

  for (const q of questions) {
    if (isTrueFalseQuestion(q)) {
      const tfMap = data.trueFalseAnswers[String(q.number)];
      if (tfMap && Object.keys(tfMap).length > 0) {
        answered++;
      }
      if (q.options.length > 0) {
        let matched = 0;
        for (const opt of q.options) {
          const pick = tfMap?.[opt.label.trim().toUpperCase()];
          if (typeof pick === "boolean" && pick === opt.isCorrect) {
            matched++;
          }
        }
        if (matched === q.options.length) {
          correct++;
        }
      }
    } else {
      const picked = data.answers[String(q.number)]?.toUpperCase();
      if (picked && picked.length > 0) {
        answered++;
        const right = getCorrectLabel(q)?.toUpperCase();
        if (right && picked === right) {
          correct++;
        }
      }
    }
  }

  const rawScore = (correct / questions.length) * maxScore;
  const roundedScore = Number(rawScore.toFixed(2));
  return {
    answeredCount: answered,
    correctCount: correct,
    totalQuestions: questions.length,
    autoScore: roundedScore,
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
  return data.interviewRecords.filter((r) => r.isCorrect === false);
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
    return (a.assignmentCode ?? 0) - (b.assignmentCode ?? 0);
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
  const examQuestions = resolveQuestionsForSubmission(examConfig, quiz);
  if (examQuestions.length > 0) {
    return evaluateQuizSubmission(quiz, examQuestions, maxScore).autoScore;
  }
  return quiz.autoScore ?? null;
}
