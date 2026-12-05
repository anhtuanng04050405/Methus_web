/**
 * Một câu hỏi và phần trả lời trong phiên vấn đáp AI của học sinh
 * (tương ứng một dòng trong bảng `public.interview_answers`).
 */
export interface InterviewQuestionRecord {
  id?: string | null;
  submissionId?: string | null;
  number: number;
  question: string;
  studentAnswer?: string | null;
  expectedAnswer?: string | null;
  isCorrect?: boolean | null;
  aiFeedback?: string | null;
  lecturerFeedback?: string | null;
}

export function interviewRecordToMap(
  record: InterviewQuestionRecord
): Record<string, unknown> {
  const out: Record<string, unknown> = {
    number: record.number,
    question: record.question,
  };
  if (record.id) out.id = record.id;
  if (record.submissionId) out.submissionId = record.submissionId;
  if (record.studentAnswer && record.studentAnswer.trim().length > 0) {
    out.studentAnswer = record.studentAnswer.trim();
  }
  if (record.expectedAnswer && record.expectedAnswer.trim().length > 0) {
    out.expectedAnswer = record.expectedAnswer.trim();
  }
  if (typeof record.isCorrect === "boolean") {
    out.isCorrect = record.isCorrect;
  }
  if (record.aiFeedback && record.aiFeedback.trim().length > 0) {
    out.aiFeedback = record.aiFeedback.trim();
  }
  if (record.lecturerFeedback && record.lecturerFeedback.trim().length > 0) {
    out.lecturerFeedback = record.lecturerFeedback.trim();
  }
  return out;
}

export function interviewRecordFromMap(
  map: Record<string, unknown>
): InterviewQuestionRecord {
  const rawNum = map.number ?? map.question_number;
  const rawIsCorrect = map.isCorrect ?? map.is_correct;
  return {
    id: map.id != null ? String(map.id) : null,
    submissionId:
      (map.submissionId ?? map.submission_id) != null
        ? String(map.submissionId ?? map.submission_id)
        : null,
    number: typeof rawNum === "number" ? Math.trunc(rawNum) : Number(rawNum) || 1,
    question: String(map.question ?? map.question_text ?? ""),
    studentAnswer:
      (map.studentAnswer ?? map.student_answer) != null
        ? String(map.studentAnswer ?? map.student_answer)
        : null,
    expectedAnswer:
      (map.expectedAnswer ?? map.expected_answer) != null
        ? String(map.expectedAnswer ?? map.expected_answer)
        : null,
    isCorrect: typeof rawIsCorrect === "boolean" ? rawIsCorrect : null,
    aiFeedback:
      (map.aiFeedback ?? map.ai_feedback) != null
        ? String(map.aiFeedback ?? map.ai_feedback)
        : null,
    lecturerFeedback:
      (map.lecturerFeedback ?? map.lecturer_feedback) != null
        ? String(map.lecturerFeedback ?? map.lecturer_feedback)
        : null,
  };
}
