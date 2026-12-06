import type { User } from "@supabase/supabase-js";
import {
  type InterviewQuestionRecord,
  interviewRecordFromMap,
} from "./interview";

export type UserRole = "student" | "lecturer" | "admin";

export interface UserProfile {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  avatarUrl?: string | null;
  studentCode?: number | null;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export function isLecturerRole(role: string): boolean {
  return role === "lecturer" || role === "admin";
}

export function isStudentRole(role: string): boolean {
  return role === "student";
}

export function getRoleLabel(role: string): string {
  switch (role) {
    case "lecturer":
      return "Giảng viên";
    case "admin":
      return "Quản trị viên";
    default:
      return "Sinh viên";
  }
}

export function getStudentCodeText(profile?: UserProfile | null): string {
  return profile?.studentCode != null ? String(profile.studentCode) : "Chưa cấp";
}

export function matchesRequestedRole(
  profile: UserProfile,
  requestedRole: string
): boolean {
  const normalized = requestedRole.trim().toLowerCase();
  if (normalized === "lecturer") return isLecturerRole(profile.role);
  if (normalized === "student") return isStudentRole(profile.role);
  return profile.role === normalized;
}

export function normalizeRole(value?: string | null): UserRole {
  const n = value?.trim().toLowerCase();
  if (n === "lecturer" || n === "admin" || n === "student") {
    return n;
  }
  return "student";
}

function parseIntOrNull(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value === "number" && Number.isFinite(value)) {
    return Math.trunc(value);
  }
  const parsed = Number.parseInt(String(value).trim(), 10);
  return Number.isNaN(parsed) ? null : parsed;
}

function parseFloatOrNull(value: unknown): number | null {
  if (value == null) return null;
  if (typeof value === "number" && Number.isFinite(value)) return value;
  const parsed = Number.parseFloat(String(value).trim());
  return Number.isNaN(parsed) ? null : parsed;
}

function parseDateOrNull(value: unknown): Date | null {
  if (value == null) return null;
  const d = new Date(String(value));
  return Number.isNaN(d.getTime()) ? null : d;
}

function firstNonEmpty(values: Array<string | null | undefined>): string | null {
  for (const v of values) {
    if (v && v.trim().length > 0) return v.trim();
  }
  return null;
}

export function userProfileFromMap(map: Record<string, unknown>): UserProfile {
  return {
    id: String(map.id ?? ""),
    email: String(map.email ?? ""),
    fullName: String(map.full_name ?? ""),
    role: normalizeRole(map.role != null ? String(map.role) : null),
    avatarUrl: map.avatar_url != null ? String(map.avatar_url) : null,
    studentCode: parseIntOrNull(map.student_code),
    createdAt: parseDateOrNull(map.created_at),
    updatedAt: parseDateOrNull(map.updated_at),
  };
}

export function userProfileFromAuthUser(
  authUser: User | null,
  row?: Record<string, unknown> | null
): UserProfile {
  if (row) return userProfileFromMap(row);
  const email = authUser?.email ?? "Chưa có";
  const meta = (authUser?.user_metadata ?? {}) as Record<string, unknown>;
  const fullName =
    firstNonEmpty([
      meta.full_name != null ? String(meta.full_name) : null,
      meta.name != null ? String(meta.name) : null,
      meta.username != null ? String(meta.username) : null,
      email.includes("@") ? email.split("@")[0] : email,
    ]) ?? "Người dùng";

  return {
    id: authUser?.id ?? "",
    email,
    fullName,
    role: normalizeRole(meta.role != null ? String(meta.role) : null),
    avatarUrl: firstNonEmpty([
      meta.avatar_url != null ? String(meta.avatar_url) : null,
      meta.picture != null ? String(meta.picture) : null,
    ]),
    studentCode: parseIntOrNull(meta.student_code),
  };
}

// ==================== COURSE ====================

export interface CourseModel {
  id: string;
  courseCode?: number | null;
  name: string;
  credits: number;
  description?: string | null;
  createdAt?: Date | null;
}

export function getCourseCodeLabel(course: CourseModel): string {
  if (course.courseCode == null) return "MH";
  return `MH-${String(course.courseCode).padStart(3, "0")}`;
}

export function courseFromMap(map: Record<string, unknown>): CourseModel {
  return {
    id: String(map.id ?? ""),
    courseCode: parseIntOrNull(map.course_code ?? map.code),
    name: String(map.name ?? ""),
    credits: parseIntOrNull(map.credits) ?? 3,
    description: map.description != null ? String(map.description) : null,
    createdAt: parseDateOrNull(map.created_at),
  };
}

// ==================== CLASS ====================

export type ClassStatus = "active" | "completed" | "archived";

export interface ClassModel {
  id: string;
  classCode?: number | null;
  courseId?: string | null;
  lecturerId: string;
  name: string;
  semester: string;
  room?: string | null;
  status: ClassStatus;
  course?: CourseModel | null;
  lecturer?: UserProfile | null;
  createdAt?: Date | null;
  updatedAt?: Date | null;
}

export function getClassCodeLabel(cls: ClassModel): string {
  return cls.classCode == null ? "Không có mã lớp" : String(cls.classCode);
}

export function getClassStatusLabel(status: string): string {
  switch (status) {
    case "completed":
      return "Đã kết thúc";
    case "archived":
      return "Lưu trữ";
    default:
      return "Đang hoạt động";
  }
}

export function classFromMap(map: Record<string, unknown>): ClassModel {
  const rawCourse = map.courses;
  const rawLecturer = map.lecturer ?? map.profiles;
  const statusStr = String(map.status ?? "active");
  const status: ClassStatus =
    statusStr === "completed" || statusStr === "archived" ? statusStr : "active";

  return {
    id: String(map.id ?? ""),
    classCode: parseIntOrNull(map.class_code),
    courseId: map.course_id != null ? String(map.course_id) : null,
    lecturerId: String(map.lecturer_id ?? ""),
    name: String(map.name ?? ""),
    semester: String(map.semester ?? ""),
    room: map.room != null ? String(map.room) : null,
    status,
    course:
      rawCourse && typeof rawCourse === "object"
        ? courseFromMap(rawCourse as Record<string, unknown>)
        : null,
    lecturer:
      rawLecturer && typeof rawLecturer === "object"
        ? userProfileFromMap(rawLecturer as Record<string, unknown>)
        : null,
    createdAt: parseDateOrNull(map.created_at),
    updatedAt: parseDateOrNull(map.updated_at),
  };
}

// ==================== CLASS STUDENT ====================

export interface ClassStudentModel {
  id: string;
  classId: string;
  studentId: string;
  addedBy?: string | null;
  status: "active" | "removed" | "dropped" | string;
  enrolledAt?: Date | null;
  student?: UserProfile | null;
  classInfo?: ClassModel | null;
}

export function classStudentFromMap(
  map: Record<string, unknown>
): ClassStudentModel {
  const rawStudent = map.student ?? map.profiles;
  const rawClass = map.classes;
  return {
    id: String(map.id ?? ""),
    classId: String(map.class_id ?? ""),
    studentId: String(map.student_id ?? ""),
    addedBy: map.added_by != null ? String(map.added_by) : null,
    status: String(map.status ?? "active"),
    enrolledAt: parseDateOrNull(map.enrolled_at),
    student:
      rawStudent && typeof rawStudent === "object"
        ? userProfileFromMap(rawStudent as Record<string, unknown>)
        : null,
    classInfo:
      rawClass && typeof rawClass === "object"
        ? classFromMap(rawClass as Record<string, unknown>)
        : null,
  };
}

// ==================== ASSIGNMENT ====================

export interface AssignmentModel {
  id: string;
  assignmentCode?: number | null;
  classId: string;
  title: string;
  description?: string | null;
  questionsJson: Record<string, unknown>[];
  dueDate?: Date | null;
  maxScore: number;
  createdAt?: Date | null;
}

export function getAssignmentCodeLabel(assignment: AssignmentModel): string {
  if (assignment.assignmentCode == null) return "BT";
  return `BT-${String(assignment.assignmentCode).padStart(3, "0")}`;
}

export function assignmentFromMap(
  map: Record<string, unknown>
): AssignmentModel {
  const rawQuestions = map.questions;
  const questionsJson = Array.isArray(rawQuestions)
    ? rawQuestions.filter(
        (e): e is Record<string, unknown> => e !== null && typeof e === "object"
      )
    : [];

  const rawDesc = map.description;
  let parsedDescription: string | null = null;
  if (rawDesc != null) {
    parsedDescription =
      typeof rawDesc === "object" ? JSON.stringify(rawDesc) : String(rawDesc);
  }

  return {
    id: String(map.id ?? ""),
    assignmentCode: parseIntOrNull(map.assignment_code),
    classId: String(map.class_id ?? ""),
    title: String(map.title ?? ""),
    description: parsedDescription,
    questionsJson,
    dueDate: parseDateOrNull(map.due_date),
    maxScore: parseFloatOrNull(map.max_score) ?? 10.0,
    createdAt: parseDateOrNull(map.created_at),
  };
}

// ==================== SUBMISSION ====================

export interface SubmissionModel {
  id: string;
  assignmentId: string;
  studentId: string;
  fileUrl?: string | null;
  content?: string | null;
  quizAnswers?: unknown;
  autoScore?: number | null;
  submitReason?: string | null;
  score?: number | null;
  feedback?: string | null;
  interviewCompleted: boolean;
  interviewCompletedAt?: Date | null;
  interviewScore?: number | null;
  interviewAiFeedback?: string | null;
  interviewAnswers: InterviewQuestionRecord[];
  submittedAt?: Date | null;
  student?: UserProfile | null;
}

export function isSubmissionGraded(sub: SubmissionModel): boolean {
  return sub.score != null;
}

export function submissionFromMap(
  map: Record<string, unknown>
): SubmissionModel {
  const rawStudent = map.student ?? map.profiles;
  const rawQuiz = map.quiz_answers;
  const rawInterviewList = map.interview_answers ?? map.viva_answers;
  const interviewAnswers = Array.isArray(rawInterviewList)
    ? rawInterviewList
        .filter(
          (e): e is Record<string, unknown> =>
            e !== null && typeof e === "object"
        )
        .map(interviewRecordFromMap)
        .sort((a, b) => a.number - b.number)
    : [];

  const rawCompletedAt = map.interview_completed_at ?? map.viva_completed_at;
  const rawContent = map.content;
  let parsedContent: string | null = null;
  if (rawContent != null) {
    parsedContent =
      typeof rawContent === "object"
        ? JSON.stringify(rawContent)
        : String(rawContent);
  }

  return {
    id: String(map.id ?? ""),
    assignmentId: String(map.assignment_id ?? ""),
    studentId: String(map.student_id ?? ""),
    fileUrl: map.file_url != null ? String(map.file_url) : null,
    content: parsedContent,
    quizAnswers: Array.isArray(rawQuiz)
      ? rawQuiz
      : rawQuiz && typeof rawQuiz === "object"
        ? (rawQuiz as Record<string, unknown>)
        : null,
    autoScore: parseFloatOrNull(map.auto_score),
    submitReason: map.submit_reason != null ? String(map.submit_reason) : null,
    score: parseFloatOrNull(map.score),
    feedback: map.feedback != null ? String(map.feedback) : null,
    interviewCompleted:
      map.interview_completed === true || map.viva_completed === true,
    interviewCompletedAt: parseDateOrNull(rawCompletedAt),
    interviewScore: parseFloatOrNull(map.interview_score ?? map.viva_score),
    interviewAiFeedback:
      (map.interview_ai_feedback ?? map.viva_ai_feedback) != null
        ? String(map.interview_ai_feedback ?? map.viva_ai_feedback)
        : null,
    interviewAnswers,
    submittedAt: parseDateOrNull(map.submitted_at),
    student:
      rawStudent && typeof rawStudent === "object"
        ? userProfileFromMap(rawStudent as Record<string, unknown>)
        : null,
  };
}
