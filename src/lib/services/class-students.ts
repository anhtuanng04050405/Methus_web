import { getSupabaseClient } from "../supabase/client";
import {
  type ClassStudentModel,
  type UserProfile,
  classStudentFromMap,
  userProfileFromMap,
} from "../models/domain";

export interface AddStudentByCodeResult {
  success: boolean;
  alreadyEnrolled?: boolean;
  reactivated?: boolean;
  errorCode?: string | null;
  errorMessage?: string | null;
  student?: UserProfile | null;
}

export const classStudentsService = {
  async getStudentsInClass(
    classId: string,
    status: string | null = "active"
  ): Promise<ClassStudentModel[]> {
    const supabase = getSupabaseClient();
    let query = supabase
      .from("class_students")
      .select("*, student:profiles!student_id(*)")
      .eq("class_id", classId);
    if (status !== null) {
      query = query.eq("status", status);
    }
    const { data, error } = await query.order("enrolled_at", {
      ascending: false,
    });
    if (error) throw error;
    return (data ?? []).map((r) =>
      classStudentFromMap(r as Record<string, unknown>)
    );
  },

  async getStudentsByClasses(
    classIds: string[],
    status = "active"
  ): Promise<ClassStudentModel[]> {
    if (classIds.length === 0) return [];
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("class_students")
      .select("*, student:profiles!student_id(*)")
      .in("class_id", classIds)
      .eq("status", status)
      .order("enrolled_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) =>
      classStudentFromMap(r as Record<string, unknown>)
    );
  },

  async getClassesForStudent(
    studentId: string,
    status = "active"
  ): Promise<ClassStudentModel[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("class_students")
      .select("*, classes(*, courses(*))")
      .eq("student_id", studentId)
      .eq("status", status)
      .order("enrolled_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) =>
      classStudentFromMap(r as Record<string, unknown>)
    );
  },

  async addStudentByCode(params: {
    classId: string;
    studentCode: string;
  }): Promise<AddStudentByCodeResult> {
    const cleanCode = params.studentCode.trim();
    const supabase = getSupabaseClient();
    const { data, error } = await supabase.rpc("add_student_to_class_by_code", {
      p_class_id: params.classId,
      p_student_code: cleanCode,
    });
    if (error) throw error;
    if (!data || typeof data !== "object") {
      return {
        success: false,
        errorMessage: "Phản hồi không hợp lệ từ máy chủ.",
      };
    }

    const res = data as Record<string, unknown>;
    if (res.success === true) {
      const rawStudent = res.student;
      const student =
        rawStudent && typeof rawStudent === "object"
          ? userProfileFromMap({
              role: "student",
              ...(rawStudent as Record<string, unknown>),
            })
          : null;
      return {
        success: true,
        alreadyEnrolled: res.already_enrolled === true,
        reactivated: res.reactivated === true,
        student,
      };
    }

    const errorCode = res.error != null ? String(res.error) : null;
    let message: string;
    switch (errorCode) {
      case "UNAUTHENTICATED":
        message = "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";
        break;
      case "UNAUTHORIZED_LECTURER":
        message = "Bạn không phải giảng viên phụ trách lớp học này.";
        break;
      case "INVALID_STUDENT_CODE":
        message = "MSSV không hợp lệ. Vui lòng chỉ nhập chữ số.";
        break;
      case "STUDENT_NOT_FOUND":
        message = `Không tìm thấy tài khoản sinh viên có MSSV "${cleanCode}".`;
        break;
      default:
        message = errorCode ?? "Không thể thêm sinh viên vào lớp.";
    }
    return { success: false, errorCode, errorMessage: message };
  },

  async enrollStudent(params: {
    classId: string;
    studentId: string;
    addedBy?: string;
  }): Promise<ClassStudentModel> {
    const supabase = getSupabaseClient();
    const payload: Record<string, unknown> = {
      class_id: params.classId,
      student_id: params.studentId,
      status: "active",
      enrolled_at: new Date().toISOString(),
    };
    if (params.addedBy) payload.added_by = params.addedBy;

    const { data, error } = await supabase
      .from("class_students")
      .upsert(payload, { onConflict: "class_id,student_id" })
      .select("*, student:profiles!student_id(*)")
      .single();
    if (error) throw error;
    return classStudentFromMap(data as Record<string, unknown>);
  },

  async updateStatus(id: string, status: string): Promise<ClassStudentModel> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("class_students")
      .update({ status })
      .eq("id", id)
      .select("*, student:profiles!student_id(*)")
      .single();
    if (error) throw error;
    return classStudentFromMap(data as Record<string, unknown>);
  },

  async delete(id: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from("class_students").delete().eq("id", id);
    if (error) throw error;
  },
};
