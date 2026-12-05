import JSZip from "jszip";
import type { ExamOption, ExamQuestion } from "../models/exam";

const QUESTION_HEADER_REGEX =
  /^(?:Câu|Cau|Question)(?:\s+(?:\d+|\?+|\.{2,})\s*[\.:\-\)]?|\s*[\.:\-\)]|\s*$)\s*(.*)$/i;

const OPTION_LINE_REGEX =
  /^\s*(\*)?\s*([A-Ha-h])\s*(\*)?\s*[\.:\)]\s*(\*)?\s*(.*)$/;

const BARE_TRUE_FALSE_LINE_REGEX =
  /^\s*(\*)?\s*(Đúng|Dung|Sai|True|False)\s*(\*)?\s*$/i;

const TRUE_FALSE_STEM_HINT_REGEX =
  /(?:đúng\s*[/\-]?\s*sai|đúng\s+hay\s+sai|\[đs\]|\(đ\/s\)|true\s*\/\s*false)/i;

const TRAILING_TRUE_TAG_REGEX =
  /(?:\s*[\[\(]\s*(?:Đúng|Dung|Đ|True)\s*[\]\)]|\s*[-–:]\s*(?:Đúng|True))\s*$/i;

const TRAILING_FALSE_TAG_REGEX =
  /(?:\s*[\[\(]\s*(?:Sai|S|False)\s*[\]\)]|\s*[-–:]\s*(?:Sai|False))\s*$/i;

/**
 * Đọc danh sách câu hỏi trắc nghiệm và câu hỏi Đúng/Sai từ file Word `.docx`
 * theo đúng quy tắc của `demo_app/lib/utils/exam_session_docx_parser.dart`.
 */
export async function parseQuestionsFromDocx(
  buffer: ArrayBuffer,
  startNumber = 1
): Promise<ExamQuestion[]> {
  let zip: JSZip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new Error(
      "File không đúng định dạng Word (.docx). Vui lòng tải file mẫu cauhoi_mau.docx."
    );
  }

  const docEntry = zip.file("word/document.xml");
  if (!docEntry) {
    throw new Error(
      "Không tìm thấy nội dung văn bản (word/document.xml) trong file .docx."
    );
  }

  const xmlText = await docEntry.async("string");
  const parser = new DOMParser();
  const xmlDoc = parser.parseFromString(xmlText, "application/xml");
  if (xmlDoc.getElementsByTagName("parsererror").length > 0) {
    throw new Error("Không thể đọc cấu trúc XML của file Word (.docx).");
  }

  const lines: string[] = [];
  const paragraphs = Array.from(xmlDoc.getElementsByTagName("*")).filter(
    (el) => el.localName === "p"
  );

  for (const p of paragraphs) {
    let bufferStr = "";
    const walker = xmlDoc.createTreeWalker(p, NodeFilter.SHOW_ELEMENT);
    let node = walker.nextNode() as Element | null;
    while (node) {
      if (node.localName === "t") {
        bufferStr += node.textContent ?? "";
      } else if (node.localName === "br") {
        bufferStr += "\n";
      } else if (node.localName === "tab") {
        bufferStr += " ";
      }
      node = walker.nextNode() as Element | null;
    }

    for (const subLine of bufferStr.split("\n")) {
      const trimmed = subLine.trim();
      if (trimmed.length > 0) {
        lines.push(trimmed);
      }
    }
  }

  const questions: ExamQuestion[] = [];
  let inQuestion = false;
  const currentStemParts: string[] = [];
  let currentOptions: ExamOption[] = [];
  let hasExplicitTrueFalseTag = false;

  const flushQuestion = () => {
    if (!inQuestion && currentStemParts.length === 0) return;
    const stem = currentStemParts.join("\n").trim();
    if (stem.length > 0 && currentOptions.length > 0) {
      const correctCount = currentOptions.filter((o) => o.isCorrect).length;
      const isTrueFalse =
        hasExplicitTrueFalseTag ||
        correctCount > 1 ||
        TRUE_FALSE_STEM_HINT_REGEX.test(stem);

      questions.push({
        number: startNumber + questions.length,
        question: stem,
        options: [...currentOptions],
        type: isTrueFalse ? "trueFalse" : "singleChoice",
      });
    }
    inQuestion = false;
    currentStemParts.length = 0;
    currentOptions = [];
    hasExplicitTrueFalseTag = false;
  };

  for (const line of lines) {
    const qMatch = QUESTION_HEADER_REGEX.exec(line);
    if (qMatch) {
      flushQuestion();
      inQuestion = true;
      const firstStem = (qMatch[1] ?? "").trim();
      if (firstStem.length > 0) {
        currentStemParts.push(firstStem);
      }
      continue;
    }

    const optMatch = OPTION_LINE_REGEX.exec(line);
    if (optMatch && (inQuestion || currentStemParts.length > 0)) {
      const hasStar =
        optMatch[1] === "*" || optMatch[3] === "*" || optMatch[4] === "*";
      const label = (optMatch[2] ?? "").toUpperCase();
      let optionText = (optMatch[5] ?? "").trim();
      const startsWithStar = optionText.startsWith("*");
      if (startsWithStar) {
        optionText = optionText.slice(1).trim();
      }
      let isCorrect = hasStar || startsWithStar;
      if (TRAILING_TRUE_TAG_REGEX.test(optionText)) {
        isCorrect = true;
        hasExplicitTrueFalseTag = true;
        optionText = optionText.replace(TRAILING_TRUE_TAG_REGEX, "").trim();
      } else if (TRAILING_FALSE_TAG_REGEX.test(optionText)) {
        isCorrect = false;
        hasExplicitTrueFalseTag = true;
        optionText = optionText.replace(TRAILING_FALSE_TAG_REGEX, "").trim();
      }
      currentOptions.push({ label, text: optionText, isCorrect });
      continue;
    }

    const bareTfMatch = BARE_TRUE_FALSE_LINE_REGEX.exec(line);
    if (bareTfMatch && (inQuestion || currentStemParts.length > 0)) {
      const hasStar = bareTfMatch[1] === "*" || bareTfMatch[3] === "*";
      const rawWord = (bareTfMatch[2] ?? "").trim();
      const nextLabel = String.fromCharCode(65 + currentOptions.length);
      hasExplicitTrueFalseTag = true;
      currentOptions.push({
        label: nextLabel,
        text: rawWord,
        isCorrect: hasStar,
      });
      continue;
    }

    if (
      currentOptions.length === 0 &&
      (inQuestion || currentStemParts.length > 0)
    ) {
      currentStemParts.push(line);
    }
  }

  flushQuestion();
  return questions;
}

export function renumberExamQuestions(questions: ExamQuestion[]): ExamQuestion[] {
  return questions.map((q, idx) => ({
    ...q,
    number: idx + 1,
  }));
}
