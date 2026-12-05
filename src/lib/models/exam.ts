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
  if (
    config.questions.length === 0 &&
    !config.openAt &&
    !config.closeAt &&
    config.durationMinutes == null &&
    !config.shuffleQuestions &&
    config.questionsPerExam == null &&
    config.trueFalseCount == null
  ) {
    return trimmedNote;
  }

  const payload: Record<string, unknown> = {
    [EXAM_ENVELOPE_KEY]: 1,
  };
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
  if (config.questions.length > 0) {
    payload.questions = config.questions.map(examQuestionToMap);
  }
  return JSON.stringify(payload);
}

export function parseAssignmentExamConfig(
  assignment: AssignmentModel
): AssignmentExamConfig {
  const raw = (assignment.description ?? "").trim();
  if (raw.startsWith("{") && raw.endsWith("}")) {
    try {
      const decoded = JSON.parse(raw);
      if (
        decoded &&
        typeof decoded === "object" &&
        decoded[EXAM_ENVELOPE_KEY] != null
      ) {
        const openAt = decoded.openAt ? new Date(String(decoded.openAt)) : null;
        const closeAt = decoded.closeAt
          ? new Date(String(decoded.closeAt))
          : assignment.dueDate ?? null;

        const parsedQuestions = Array.isArray(decoded.questions)
          ? decoded.questions
              .filter(
                (e: unknown): e is Record<string, unknown> =>
                  e !== null && typeof e === "object"
              )
              .map(examQuestionFromMap)
          : [];

        const fallbackQuestions =
          parsedQuestions.length > 0
            ? parsedQuestions
            : assignment.questionsJson.map(examQuestionFromMap);

        return {
          note: decoded.note != null ? String(decoded.note) : "",
          openAt: openAt && !Number.isNaN(openAt.getTime()) ? openAt : null,
          closeAt: closeAt && !Number.isNaN(closeAt.getTime()) ? closeAt : null,
          durationMinutes:
            typeof decoded.durationMinutes === "number"
              ? Math.trunc(decoded.durationMinutes)
              : null,
          sourceFileName:
            decoded.fileName != null ? String(decoded.fileName) : null,
          questions: fallbackQuestions,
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
    questions: assignment.questionsJson.map(examQuestionFromMap),
    shuffleQuestions: false,
    questionsPerExam: null,
    trueFalseCount: null,
  };
}

// ==================== STUDENT QUIZ SUBMISSION DATA ====================

export function encodeQuizSubmissionContent(
  data: StudentQuizSubmissionData
): string {
  const payload: Record<string, unknown> = {
    [QUIZ_SUB_ENVELOPE_KEY]: 1,
    answers: data.answers,
  };
  if (Object.keys(data.trueFalseAnswers).length > 0) {
    payload.trueFalseAnswers = data.trueFalseAnswers;
  }
  if (data.selectedQuestionNumbers.length > 0) {
    payload.questionNumbers = data.selectedQuestionNumbers;
  }
  if (data.note && data.note.trim().length > 0) {
    payload.note = data.note.trim();
  }
  if (data.autoSubmitted) payload.autoSubmitted = true;
  if (data.submitReason && data.submitReason.trim().length > 0) {
    payload.submitReason = data.submitReason;
  }
  if (data.startedAt) payload.startedAt = data.startedAt.toISOString();
  if (data.submittedAt) payload.submittedAt = data.submittedAt.toISOString();
  if (data.autoScore != null) payload.autoScore = data.autoScore;
  if (data.interviewCompleted) payload.interviewCompleted = true;
  if (data.interviewCompletedAt) {
    payload.interviewCompletedAt = data.interviewCompletedAt.toISOString();
  }
  if (data.interviewScore != null) payload.interviewScore = data.interviewScore;
  if (data.interviewAiSummary && data.interviewAiSummary.trim().length > 0) {
    payload.interviewAiSummary = data.interviewAiSummary.trim();
  }
  if (data.interviewRecords.length > 0) {
    payload.interviewRecords = data.interviewRecords.map(interviewRecordToMap);
  }
  return JSON.stringify(payload);
}

export function tryParseQuizSubmissionContent(
  rawContent?: string | null
): StudentQuizSubmissionData | null {
  const raw = (rawContent ?? "").trim();
  if (!raw.startsWith("{") || !raw.endsWith("}")) return null;
  try {
    const decoded = JSON.parse(raw);
    if (
      !decoded ||
      typeof decoded !== "object" ||
      decoded[QUIZ_SUB_ENVELOPE_KEY] == null
    ) {
      return null;
    }

    const answers: Record<string, string> = {};
    if (decoded.answers && typeof decoded.answers === "object") {
      for (const [k, v] of Object.entries(decoded.answers)) {
        const key = k.trim();
        const val = String(v ?? "")
          .trim()
          .toUpperCase();
        if (key && val) answers[key] = val;
      }
    }

    const trueFalseAnswers: Record<string, Record<string, boolean>> = {};
    if (
      decoded.trueFalseAnswers &&
      typeof decoded.trueFalseAnswers === "object"
    ) {
      for (const [qKey, innerVal] of Object.entries(decoded.trueFalseAnswers)) {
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

    const selectedQuestionNumbers: number[] = Array.isArray(
      decoded.questionNumbers
    )
      ? decoded.questionNumbers
          .map((e: unknown) =>
            typeof e === "number" ? Math.trunc(e) : Number.parseInt(String(e), 10)
          )
          .filter((n: number) => !Number.isNaN(n))
      : [];

    const rawRecords = decoded.interviewRecords ?? decoded.vivaRecords;
    const interviewRecords: InterviewQuestionRecord[] = Array.isArray(rawRecords)
      ? rawRecords
          .filter(
            (e: unknown): e is Record<string, unknown> =>
              e !== null && typeof e === "object"
          )
          .map(interviewRecordFromMap)
      : [];

    const rawCompletedAt =
      decoded.interviewCompletedAt ?? decoded.vivaCompletedAt;
    const rawInterviewScore = decoded.interviewScore ?? decoded.vivaScore;
    const rawSummary = decoded.interviewAiSummary ?? decoded.vivaAiSummary;

    const parseDate = (v: unknown) => {
      if (!v) return null;
      const d = new Date(String(v));
      return Number.isNaN(d.getTime()) ? null : d;
    };

    return {
      answers,
      trueFalseAnswers,
      selectedQuestionNumbers,
      note: decoded.note != null ? String(decoded.note) : "",
      autoSubmitted: decoded.autoSubmitted === true,
      submitReason:
        decoded.submitReason != null ? String(decoded.submitReason) : null,
      startedAt: parseDate(decoded.startedAt),
      submittedAt: parseDate(decoded.submittedAt),
      autoScore: typeof decoded.autoScore === "number" ? decoded.autoScore : null,
      interviewCompleted:
        decoded.interviewCompleted === true || decoded.vivaCompleted === true,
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
  const parsed = tryParseQuizSubmissionContent(sub.content);
  const hasSqlInterview =
    sub.interviewCompleted ||
    sub.interviewScore != null ||
    (sub.interviewAiFeedback != null &&
      sub.interviewAiFeedback.trim().length > 0) ||
    sub.interviewAnswers.length > 0;

  if (!parsed && !hasSqlInterview) return null;

  const base: StudentQuizSubmissionData = parsed ?? {
    answers: {},
    trueFalseAnswers: {},
    selectedQuestionNumbers: [],
    note: "",
    autoSubmitted: false,
    interviewCompleted: false,
    interviewRecords: [],
  };

  const effectiveRecords =
    sub.interviewAnswers.length > 0
      ? sub.interviewAnswers
      : base.interviewRecords;
  const effectiveSummary =
    sub.interviewAiFeedback && sub.interviewAiFeedback.trim().length > 0
      ? sub.interviewAiFeedback
      : base.interviewAiSummary;

  return {
    ...base,
    autoScore: sub.autoScore ?? base.autoScore ?? null,
    submitReason: sub.submitReason ?? base.submitReason ?? null,
    interviewCompleted: sub.interviewCompleted || base.interviewCompleted,
    interviewCompletedAt:
      sub.interviewCompletedAt ?? base.interviewCompletedAt ?? null,
    interviewScore: sub.interviewScore ?? base.interviewScore ?? null,
    interviewAiSummary: effectiveSummary ?? null,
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
