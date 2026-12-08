import { getSupabaseClient } from "../supabase/client";
import { type ClassModel, classFromMap } from "../models/domain";

export const classesService = {
  async getByLecturer(lecturerId: string): Promise<ClassModel[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("classes")
      .select("*, courses(*)")
      .eq("lecturer_id", lecturerId)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) => classFromMap(r as Record<string, unknown>));
  },

  async getAll(status?: string): Promise<ClassModel[]> {
    const supabase = getSupabaseClient();
    let query = supabase.from("classes").select("*, courses(*)");
    if (status) {
      query = query.eq("status", status);
    }
    const { data, error } = await query.order("created_at", {
      ascending: false,
    });
    if (error) throw error;
    return (data ?? []).map((r) => classFromMap(r as Record<string, unknown>));
  },

  async getById(id: string): Promise<ClassModel | null> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("classes")
      .select("*, courses(*)")
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data ? classFromMap(data as Record<string, unknown>) : null;
  },

  async create(params: {
    courseId?: string | null;
    lecturerId: string;
    name: string;
    semester: string;
    classCode?: number;
    room?: string | null;
    status?: string;
  }): Promise<ClassModel> {
    const supabase = getSupabaseClient();
    const payload: Record<string, unknown> = {
      lecturer_id: params.lecturerId,
      name: params.name.trim(),
      semester: params.semester.trim(),
      status: params.status ?? "active",
    };
    if (params.classCode != null) payload.class_code = params.classCode;
    if (params.courseId && params.courseId.trim()) {
      payload.course_id = params.courseId;
    }
    if (params.room && params.room.trim()) {
      payload.room = params.room.trim();
    }

    const { data, error } = await supabase
      .from("classes")
      .insert(payload)
      .select("*, courses(*)")
      .single();
    if (error) throw error;
    return classFromMap(data as Record<string, unknown>);
  },

  async update(
    id: string,
    params: {
      courseId?: string | null;
      clearCourse?: boolean;
      classCode?: number;
      name?: string;
      semester?: string;
      room?: string | null;
      status?: string;
    }
  ): Promise<ClassModel> {
    const supabase = getSupabaseClient();
    const payload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (params.clearCourse) {
      payload.course_id = null;
    } else if (params.courseId !== undefined) {
      payload.course_id = params.courseId ? params.courseId : null;
    }
    if (params.classCode !== undefined) payload.class_code = params.classCode;
    if (params.name !== undefined) payload.name = params.name.trim();
    if (params.semester !== undefined) payload.semester = params.semester.trim();
    if (params.room !== undefined) {
      payload.room =
        params.room && params.room.trim() ? params.room.trim() : null;
    }
    if (params.status !== undefined) payload.status = params.status;

    const { data, error } = await supabase
      .from("classes")
      .update(payload)
      .eq("id", id)
      .select("*, courses(*)")
      .single();
    if (error) throw error;
    return classFromMap(data as Record<string, unknown>);
  },

  async delete(id: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from("classes").delete().eq("id", id);
    if (error) throw error;
  },
};
