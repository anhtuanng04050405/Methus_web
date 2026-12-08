export type InterviewRating = "dat" | "kha" | "can_cai_thien";

export interface InterviewUploadedImage {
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

export interface InterviewSubStatement {
  label: string;
  text: string;
}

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
  /** Chủ đề ngắn hiển thị trong thẻ review (tuỳ chọn) */
  topic?: string | null;
  /** Mức độ đạt ý cốt lõi ("dat" | "kha" | "can_cai_thien") */
  rating?: InterviewRating | null;
  /** Danh sách số câu Phần I/II mà AI truy vấn từ đó */
  sourceQuestions?: number[];
  /** Chế độ câu hỏi vấn đáp: câu đúng hỏi lại/thay số vs câu sai làm tự luận viết tay */
  mode?: "repeat_objective" | "convert_essay" | null;
  /** Loại câu gốc ở Bước 1 ("singleChoice" | "trueFalse") */
  sourceQuestionType?: "singleChoice" | "trueFalse" | null;
  /** Với câu Đúng/Sai làm sai -> giữ lại 4 mệnh đề để làm tự luận */
  subStatements?: InterviewSubStatement[];
  /** Danh sách nhiều ảnh viết tay đã tải lên cho câu tự luận vấn đáp */
  images?: InterviewUploadedImage[];
  /** Bản đọc OCR / LaTeX của ảnh viết tay */
  ocrText?: string | null;
  ocrConfidence?: number | null;
  ocrStatus?: "waiting" | "processing" | "needs_review" | "confirmed" | null;
  studentEditedOcr?: boolean | null;
}

export function getInterviewRatingLabel(
  rating?: InterviewRating | null,
  isCorrect?: boolean | null
): string {
  if (rating === "dat") return "Đạt";
  if (rating === "kha") return "Khá";
  if (rating === "can_cai_thien") return "Cần cải thiện";
  if (isCorrect === true) return "Đạt";
  if (isCorrect === false) return "Cần cải thiện";
  return "Đã ghi nhận";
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
  if (record.topic && record.topic.trim().length > 0) {
    out.topic = record.topic.trim();
  }
  if (record.rating) {
    out.rating = record.rating;
  }
  if (record.sourceQuestions && record.sourceQuestions.length > 0) {
    out.sourceQuestions = record.sourceQuestions;
  }
  if (record.mode) {
    out.mode = record.mode;
  }
  if (record.sourceQuestionType) {
    out.sourceQuestionType = record.sourceQuestionType;
  }
  if (record.subStatements && record.subStatements.length > 0) {
    out.subStatements = record.subStatements;
  }
  if (record.images && record.images.length > 0) {
    out.images = record.images;
  }
  if (record.ocrText && record.ocrText.trim().length > 0) {
    out.ocrText = record.ocrText.trim();
  }
  if (typeof record.ocrConfidence === "number") {
    out.ocrConfidence = record.ocrConfidence;
  }
  if (record.ocrStatus) {
    out.ocrStatus = record.ocrStatus;
  }
  if (typeof record.studentEditedOcr === "boolean") {
    out.studentEditedOcr = record.studentEditedOcr;
  }
  return out;
}

export function interviewRecordFromMap(
  map: Record<string, unknown>
): InterviewQuestionRecord {
  const rawNum = map.number ?? map.question_number;
  const rawIsCorrect = map.isCorrect ?? map.is_correct;
  const rawRating = map.rating != null ? String(map.rating) : null;
  const rating: InterviewRating | null =
    rawRating === "dat" || rawRating === "kha" || rawRating === "can_cai_thien"
      ? rawRating
      : null;

  const rawSources = map.sourceQuestions ?? map.source_questions;
  const sourceQuestions = Array.isArray(rawSources)
    ? rawSources
        .map((n) => Number.parseInt(String(n), 10))
        .filter((n) => !Number.isNaN(n))
    : typeof (map.source_question_number) === "number"
      ? [Math.trunc(map.source_question_number)]
      : undefined;

  const rawMode = map.mode != null ? String(map.mode) : null;
  const mode: "repeat_objective" | "convert_essay" | null =
    rawMode === "repeat_objective" || rawMode === "convert_essay"
      ? rawMode
      : null;

  const rawSrcType =
    (map.sourceQuestionType ?? map.source_question_type) != null
      ? String(map.sourceQuestionType ?? map.source_question_type)
      : null;
  const sourceQuestionType: "singleChoice" | "trueFalse" | null =
    rawSrcType === "singleChoice" || rawSrcType === "trueFalse"
      ? rawSrcType
      : null;

  const rawSubStatements = map.subStatements ?? map.sub_statements;
  const subStatements: InterviewSubStatement[] | undefined = Array.isArray(
    rawSubStatements
  )
    ? rawSubStatements
        .filter(
          (s): s is Record<string, unknown> =>
            s !== null && typeof s === "object"
        )
        .map((s) => ({
          label: String(s.label ?? ""),
          text: String(s.text ?? ""),
        }))
        .filter((s) => s.label.length > 0 || s.text.length > 0)
    : undefined;

  const rawImages = map.images ?? map.image_urls;
  const images: InterviewUploadedImage[] | undefined = Array.isArray(rawImages)
    ? rawImages
        .map((img, idx): InterviewUploadedImage | null => {
          if (typeof img === "string" && img.trim()) {
            return { id: `img-${idx}`, imageUrl: img.trim() };
          }
          if (img && typeof img === "object") {
            const obj = img as Record<string, unknown>;
            const url = String(obj.imageUrl ?? obj.image_url ?? "").trim();
            if (!url) return null;
            const rawProv =
              (obj.storageProvider ?? obj.storage_provider) != null
                ? String(obj.storageProvider ?? obj.storage_provider)
                : null;
            return {
              id: String(obj.id ?? `img-${idx}`),
              imageUrl: url,
              storagePath:
                (obj.storagePath ?? obj.storage_path) != null
                  ? String(obj.storagePath ?? obj.storage_path)
                  : null,
              storageProvider:
                rawProv === "supabase" || rawProv === "inline_fallback"
                  ? rawProv
                  : null,
              fileName:
                (obj.fileName ?? obj.file_name) != null
                  ? String(obj.fileName ?? obj.file_name)
                  : null,
              fileSizeBytes:
                typeof (obj.fileSizeBytes ?? obj.file_size_bytes) === "number"
                  ? Number(obj.fileSizeBytes ?? obj.file_size_bytes)
                  : null,
              ocrText:
                (obj.ocrText ?? obj.ocr_text) != null
                  ? String(obj.ocrText ?? obj.ocr_text)
                  : null,
              ocrConfidence:
                typeof (obj.ocrConfidence ?? obj.ocr_confidence) === "number"
                  ? Number(obj.ocrConfidence ?? obj.ocr_confidence)
                  : null,
              uploadedAt:
                (obj.uploadedAt ?? obj.uploaded_at) != null
                  ? String(obj.uploadedAt ?? obj.uploaded_at)
                  : null,
            };
          }
          return null;
        })
        .filter((x): x is InterviewUploadedImage => Boolean(x))
    : undefined;

  const rawOcrStatus =
    (map.ocrStatus ?? map.ocr_status) != null
      ? String(map.ocrStatus ?? map.ocr_status)
      : null;
  const ocrStatus:
    | "waiting"
    | "processing"
    | "needs_review"
    | "confirmed"
    | null =
    rawOcrStatus === "waiting" ||
    rawOcrStatus === "processing" ||
    rawOcrStatus === "needs_review" ||
    rawOcrStatus === "confirmed"
      ? rawOcrStatus
      : null;

  return {
    id: map.id != null ? String(map.id) : null,
    submissionId:
      (map.submissionId ?? map.submission_id) != null
        ? String(map.submissionId ?? map.submission_id)
        : null,
    number:
      typeof rawNum === "number" ? Math.trunc(rawNum) : Number(rawNum) || 1,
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
    topic: map.topic != null ? String(map.topic) : null,
    rating,
    sourceQuestions,
    mode,
    sourceQuestionType,
    subStatements: subStatements && subStatements.length > 0 ? subStatements : undefined,
    images: images && images.length > 0 ? images : undefined,
    ocrText:
      (map.ocrText ?? map.ocr_text) != null
        ? String(map.ocrText ?? map.ocr_text)
        : null,
    ocrConfidence:
      typeof (map.ocrConfidence ?? map.ocr_confidence) === "number"
        ? Number(map.ocrConfidence ?? map.ocr_confidence)
        : null,
    ocrStatus,
    studentEditedOcr:
      typeof (map.studentEditedOcr ?? map.student_edited_ocr) === "boolean"
        ? Boolean(map.studentEditedOcr ?? map.student_edited_ocr)
        : null,
  };
}
