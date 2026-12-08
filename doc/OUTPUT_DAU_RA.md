# OUTPUT DỮ LIỆU ĐẦU RA — `Methus_web` (Schema v9)

Tài liệu tóm tắt ngắn gọn các **đầu ra dữ liệu** trong Supabase & API của `Methus_web` (thay thế bản cũ của Flutter), phục vụ ghép nối AI Vấn đáp, OCR, Chấm điểm và Phân tích lớp.

---

## Sơ đồ luồng dữ liệu tổng quan

```text
[1. Giảng viên tạo kíp thi & up .docx]
   └─► public.assignments (questions + description + max_score)

[2. Sinh viên thi 3 bước]
   Bước 1: TN + Đúng/Sai (/lam-bai)
   Bước 2: Vấn đáp AI 2 phần (/van-dap) ──► POST /fake_api/fake_ai/van_dap_ai + /fake_api/fake_ai/ocr
   Bước 3: Tự luận viết tay (/tu-luan)  ──► Storage `essay-submissions` + POST /fake_api/fake_ai/ocr
   └─► Nộp 1 lượt (gọi POST /fake_api/fake_ai/grade chấm tạm) ghi đồng bộ vào:
         • public.submissions       (bài nộp tổng + quiz_answers + điểm + content JSONB)
         • public.interview_answers (chi tiết từng câu Vấn đáp AI)
         • public.essay_submissions (chi tiết từng câu Tự luận + nhiều ảnh + OCR)

[3. Giảng viên chấm & chốt điểm / AI phân tích cả lớp]
   └─► Đọc theo assignment_id từ 4 bảng trên + profiles (MSSV, họ tên)
```

---

## 1. Đề thi do Giảng viên tải lên cho 1 kíp (`public.assignments`)

**Luồng:** `/gv/lop/[classId]/bai-tap/[assignmentId]` → `docx-parser.ts` → `encodeAssignmentQuestions()` + `encodeExamDescription()` → `assignmentsService.update()` → `public.assignments`

| Cột | Kiểu | Ý nghĩa |
| --- | --- | --- |
| `id` | `UUID` | Mã kíp thi (`assignment_id`) |
| `class_id` | `UUID` | Lớp học chứa kíp thi (qua `classes.lecturer_id` để biết Giảng viên) |
| `questions` | `JSONB` | **Toàn bộ ngân hàng câu hỏi** gồm 3 loại: Trắc nghiệm, Đúng/Sai (`type: "trueFalse"`) và **Tự luận (`type: "tl"`)** |
| `description` | `JSONB` | Cấu hình kíp thi (lịch mở/đóng, thời lượng, cơ cấu số câu, **phân bổ điểm 3 phần**) — không còn chứa câu hỏi |
| `max_score` | `NUMERIC` | Tổng điểm tối đa (`objectiveMaxScore + vivaMaxScore + essayMaxScore`) |

### JSON mẫu `assignments.questions`
- **Trắc nghiệm 1 đáp án:** không có key `type` (mặc định `singleChoice`), chỉ đáp án đúng có `"isCorrect": true`.
- **Đúng/Sai:** có `"type": "trueFalse"`, mỗi mệnh đề đúng có `"isCorrect": true`.
- **Tự luận (`_TL_`):** có `"type": "tl"`, kèm `topic`, `question`, `maxPoints` (và `rubricHint` nếu có).

```json
[
  {
    "number": 1,
    "question": "Tính giới hạn $L = \\lim_{x \\to 0} \\frac{\\sin(3x)}{x}$?",
    "options": [
      { "label": "A", "text": "$1$" },
      { "label": "B", "text": "$3$", "isCorrect": true },
      { "label": "C", "text": "$0$" },
      { "label": "D", "text": "$\\frac{1}{3}$" }
    ]
  },
  {
    "number": 6,
    "type": "trueFalse",
    "question": "Xét tính Đúng/Sai các mệnh đề về tích phân xác định:",
    "options": [
      { "label": "A", "text": "$\\int_a^b f(x)dx = -\\int_b^a f(x)dx$", "isCorrect": true },
      { "label": "B", "text": "$f(x) \\ge 0 \\Rightarrow \\int_a^b f(x)dx \\ge 0$", "isCorrect": true },
      { "label": "C", "text": "$\\int_a^b fg = (\\int_a^b f)(\\int_a^b g)$" },
      { "label": "D", "text": "Không phụ thuộc ký hiệu biến lấy tích phân", "isCorrect": true }
    ]
  },
  {
    "number": 11,
    "type": "tl",
    "topic": "TÍCH PHÂN ĐỔI BIẾN",
    "question": "Tính $I = \\int_0^3 \\frac{x}{\\sqrt{x+1}}\\,dx$ bằng đặt $u = \\sqrt{x+1}$.",
    "maxPoints": 1.5
  }
]
```

### JSON mẫu `assignments.description`
```json
{
  "openAt": "2026-12-07T08:00:00.000Z",
  "closeAt": "2026-12-07T10:00:00.000Z",
  "durationMinutes": 45,
  "fileName": "de_giai_tich.docx",
  "shuffleQuestions": true,
  "questionsPerExam": 10,
  "trueFalseCount": 5,
  "essayCountPerExam": 2,
  "objectiveMaxScore": 5,
  "vivaMaxScore": 2,
  "essayMaxScore": 3
}
```

---

## 2. Đề thi & bài làm của Sinh viên (3 bước nộp 1 lượt)

**Luồng:** `/lam-bai` → `/van-dap` → `/tu-luan` → `finalizeAndSubmitExam()` (`src/lib/services/exam-draft.ts`) → ghi đồng bộ vào 3 bảng + Storage.

### 2.1. Bảng `public.submissions` (Bài nộp tổng — mỗi SV 1 dòng / kíp thi)

| Cột chính | Kiểu | Ý nghĩa |
| --- | --- | --- |
| `id`, `assignment_id`, `student_id` | `UUID` | Định danh bài nộp, kíp thi, sinh viên |
| `quiz_answers` | `JSONB` | Đáp án Bước 1 theo đúng thứ tự đề đã đảo của SV |
| `auto_score` | `NUMERIC` | Điểm Phần 1 (TN + Đúng/Sai) chấm tự động |
| `interview_score` / `essay_score` / `score` | `NUMERIC` | Điểm Phần 2 (Vấn đáp) / Phần 3 (Tự luận) / Tổng điểm (**GV chốt**) |
| `viva_understanding_pct` | `INT` | % hiểu bản chất ở Bước 2 (0–100) |
| `focus_violations`, `submit_reason` | `INT`, `VARCHAR` | Số lần rời tab (cột SQL riêng); lý do nộp (`manual` \| `timeout` \| `left_screen`) |
| `feedback` / `interview_ai_feedback` | `TEXT` | Nhận xét của GV / Tóm tắt vấn đáp AI (tách riêng 2 cột) |
| `content` | `JSONB` | Metadata mở rộng (`startedAt`, `selectedEssayNumbers`) + bản lưu dự phòng `vivaDetails`, `essayAnswers`, `gradingDetails` |

**JSON mẫu `submissions.quiz_answers`:**
- Thứ tự phần tử = thứ tự câu SV nhìn thấy (`1..N`).
- `question` = `number` gốc trong `assignments.questions`.
- `answer` = `"B"` (Trắc nghiệm), `{"A": true, "B": false, ...}` (Đúng/Sai), hoặc `null` (bỏ trống).

```json
[
  { "question": 3, "answer": "A" },
  { "question": 1, "answer": "B" },
  { "question": 6, "answer": { "A": true, "B": true, "C": false, "D": true } },
  { "question": 2, "answer": null }
]
```

**JSON mẫu `submissions.content` (rút gọn các trường chính):**
```jsonc
{
  "startedAt": "2026-12-07T08:05:00.000Z",
  "selectedEssayNumbers": [11, 12],
  "vivaDetails": [ /* mảng InterviewQuestionRecord[] đầy đủ kèm aiFeedback, rating, images, ocrText */ ],
  "essayAnswers": [ /* mảng EssaySubmissionItem[] đầy đủ kèm images[], ocrText, ocrStatus */ ],
  "gradingDetails": {
    "objectiveScore": 4.5,
    "objectiveMaxScore": 5,
    "vivaMaxScore": 2,
    "aiSuggestedVivaScore": 1.7,
    "vivaLecturerScore": 1.7,
    "vivaAiRationale": "Lý do AI: Hiểu bản chất 85%...",
    "essayItems": [
      {
        "questionNumber": 11,
        "label": "Câu 11 (Tự luận)",
        "maxPoints": 1.5,
        "aiSuggestedScore": 1.5,
        "aiRationale": "Lý do AI: Đổi biến và đổi cận chuẩn xác...",
        "lecturerScore": 1.5
      }
    ],
    "aiEssayTotal": 2.5,
    "essayTotal": 2.5,
    "essayMaxScore": 3,
    "aiTotalScore": 8.7,
    "finalTotalScore": 8.7,
    "aiOverallFeedback": "Nhận xét tổng của AI...",
    "finalizedAt": null,
    "finalizedBy": null
  }
}
```

---

### 2.2. Bảng `public.interview_answers` (Chi tiết Vấn đáp AI — nối qua `submission_id`)

Mỗi câu vấn đáp là 1 dòng (`UNIQUE(submission_id, question_number)`), gồm 2 chế độ:
- `mode = "repeat_objective"`: Câu **làm đúng** ở Bước 1 → hỏi lại / thay số dạng Trắc nghiệm hoặc Đúng/Sai (`student_answer`, `expected_answer`, `is_correct`, `rating`).
- `mode = "convert_essay"`: Câu **làm sai** ở Bước 1 → chuyển thành **Tự luận viết tay** (`images[]`, `ocr_text`, `ocr_confidence`, `ocr_status`). Nếu câu gốc là Đúng/Sai (`source_question_type = "trueFalse"`), cột `sub_statements` giữ đủ 4 ý `[{"label":"A","text":"..."}, ...]`.

Các cột chính: `submission_id`, `question_number`, `mode`, `source_question_number` *(vị trí `1..N` trong đề Bước 1 của SV)*, `source_question_type`, `question_text`, `sub_statements`, `student_answer`, `images`, `ocr_text`, `ocr_confidence`, `ocr_status`, `expected_answer`, `is_correct`, `rating` (`dat` \| `kha` \| `can_cai_thien`), `ai_feedback`, `lecturer_feedback`.

---

### 2.3. Bảng `public.essay_submissions` (Phần III Tự luận — nối qua `submission_id`)

Mỗi câu tự luận `_TL_` là 1 dòng (`UNIQUE(submission_id, question_number)`):
- Nội dung SV nộp: `question_number` *(khớp `number` của phần tử `type: "tl"` trong `assignments.questions`)*, `question_text`, `images` *(JSONB nhiều ảnh/câu)*, `ocr_text`, `ocr_confidence`, `ocr_status` (`waiting` \| `processing` \| `needs_review` \| `confirmed`), `student_edited_ocr`.
- Điểm chấm: `max_points`, `ai_suggested_score`, `ai_rationale`, `lecturer_score`.

### 2.4. Định dạng mảng `images` (JSONB) & Storage Bucket `essay-submissions`
- **Bucket:** `essay-submissions`
- **Đường dẫn file:** `{assignment_id}/{student_id}/{essay|viva}_q{num}_p{page}_{timestamp}_{rand}_{fileName}`
- **Phần tử trong `images[]`:**
```json
{
  "id": "img-1",
  "imageUrl": "https://<project>.supabase.co/storage/v1/object/public/essay-submissions/...",
  "storagePath": "<assignment_id>/<student_id>/essay_q11_p1_...jpg",
  "storageProvider": "supabase",
  "fileName": "bai_lam_11.jpg",
  "ocrText": "Đặt u = √(x+1)...",
  "ocrConfidence": 98
}
```

---

## 3. Giảng viên / AI lấy toàn bộ dữ liệu bài làm của 1 kíp thi

Chỉ cần **`assignment_id`** (và kiểm tra quyền GV qua `classes.lecturer_id`):

1. **Lấy đề gốc & cấu hình:** `SELECT * FROM assignments WHERE id = :assignment_id`
   → Có toàn bộ câu hỏi trong `questions` (TN, Đúng/Sai `type: "trueFalse"`, Tự luận `type: "tl"`), cấu hình & phân bổ điểm 3 phần trong `description`, và tổng điểm `max_score`.
2. **Lấy toàn bộ bài nộp của lớp:** `SELECT * FROM submissions WHERE assignment_id = :assignment_id` kèm join:
   - `profiles` (theo `student_id`) → lấy `full_name`, `student_code` (MSSV), `email`.
   - `interview_answers` (theo `submission_id`) → toàn bộ bài Vấn đáp 2 phần.
   - `essay_submissions` (theo `submission_id`) → toàn bộ bài Tự luận + ảnh + OCR.

**Quy tắc đối chiếu nhanh:**
- `submissions.quiz_answers[i].question` ↔ `assignments.questions[].number` *(các câu TN & Đúng/Sai)*
- `interview_answers.source_question_number` ↔ vị trí câu `1..N` trong `submissions.quiz_answers`
- `essay_submissions.question_number` ↔ `assignments.questions[].number` *(các câu có `type: "tl"`)*

---

## 4. Điểm nối API AI & Ghi chú triển khai (cho team AI — Sơn & Long)

### 4.1. 3 API Route đã cô lập sẵn trong `src/app/fake_api/fake_ai/`
Team AI chỉ cần thay/nối model vào 3 endpoint này là web tự hoạt động, không phải sửa UI:

| Endpoint | Đầu vào chính | Đầu ra bắt buộc |
| --- | --- | --- |
| `POST /fake_api/fake_ai/van_dap_ai` | • `action: "init"`: `questions`, `answers`, `trueFalseAnswers`<br>• `action: "evaluate_batch"`: `items`, `mcAnswers`, `tfAnswers`, `essaySubmissions` | • `init`: `{ items: VivaExamItem[] }` (tách Phần I `repeat_objective` thay số + Phần II `convert_essay`)<br>• `evaluate_batch`: `{ records: InterviewQuestionRecord[], understandingPct }` |
| `POST /fake_api/fake_ai/ocr` | `imageBase64`, `questionNumber`, `questionText`, `pageIndex`, `totalPages` | `{ ocrText, confidence, needsReview, warning, highlightSnippet, qualityNote }` |
| `POST /fake_api/fake_ai/grade` | `objectiveScore`, `objectiveMaxScore`, `vivaMaxScore`, `essayMaxScore`, `essayQuestions`, `essayAnswers`, `vivaRecords`, `vivaUnderstandingPct` | `{ aiSuggestedVivaScore, vivaAiRationale, items: EssayGradeItem[], overallFeedback }` |

### 4.2. 4 điểm chốt kỹ thuật quan trọng
1. **Giữ nguyên `assignments.questions` & `assignments.description` dạng JSONB:** Không tách thành nhiều bảng con (options/sub-questions) để tránh truy vấn N+1 và code đọc/ghi cồng kềnh.
2. **Tạo & chấm Vấn đáp AI:** Lấy đề + đáp án Bước 1 từ `POST /fake_api/fake_ai/van_dap_ai` (`init` / `evaluate_batch`). Câu đúng ở Bước 1 thay số kiểm tra lại (`repeat_objective`); câu sai chuyển sang tự luận viết tay (`convert_essay`, riêng câu Đúng/Sai giữ đủ 4 ý trong `options`/`sub_statements`).
3. **AI Phân tích chuyên đề & tổng thể lớp** *(Tab "Phân tích AI" ở màn hình GV)*: Query đúng theo **Mục 3** (`assignments` + toàn bộ `submissions`, `interview_answers`, `essay_submissions` của 1 `assignment_id`) để thống kê câu hay sai, tỷ lệ hiểu bản chất và lỗ hổng theo chuyên đề.
4. **Lưu ý Trigger bảo mật DB (rất quan trọng):** Khi SV nộp bài, trigger Supabase (`guard_submission_fields`, `guard_interview_answer_fields`, `guard_essay_submission_fields`) **tự khóa các cột điểm/nhận xét AI** (`score`, `interview_score`, `essay_score`, `ai_feedback`, `ai_suggested_score`, `lecturer_score` = `NULL`) để chống SV tự sửa điểm.
   - Điểm AI chấm tạm cho SV xem ngay được lưu trong `submissions.content.gradingDetails` (và `vivaDetails`).
   - Khi Giảng viên chốt điểm (hoặc nếu Backend AI ghi điểm trực tiếp bằng `service_role` key), các cột điểm SQL chính thức mới được cập nhật.
