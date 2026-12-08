import { getSupabaseClient } from "../supabase/client";
import { type CourseModel, courseFromMap } from "../models/domain";

export const coursesService = {
  async getAll(): Promise<CourseModel[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("courses")
      .select()
      .order("course_code", { ascending: true });
    if (error) throw error;
    return (data ?? []).map((r) => courseFromMap(r as Record<string, unknown>));
  },

  async getById(id: string): Promise<CourseModel | null> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("courses")
      .select()
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data ? courseFromMap(data as Record<string, unknown>) : null;
  },

  async create(params: {
    name: string;
    credits?: number;
    description?: string | null;
    courseCode?: number;
  }): Promise<CourseModel> {
    const supabase = getSupabaseClient();
    const payload: Record<string, unknown> = {
      name: params.name.trim(),
      credits: params.credits ?? 3,
    };
    if (params.courseCode != null) payload.course_code = params.courseCode;
    if (params.description && params.description.trim()) {
      payload.description = params.description.trim();
    }
    const { data, error } = await supabase
      .from("courses")
      .insert(payload)
      .select()
      .single();
    if (error) throw error;
    return courseFromMap(data as Record<string, unknown>);
  },

  async update(
    id: string,
    params: {
      courseCode?: number;
      name?: string;
      credits?: number;
      description?: string | null;
    }
  ): Promise<CourseModel> {
    const supabase = getSupabaseClient();
    const payload: Record<string, unknown> = {};
    if (params.courseCode !== undefined) payload.course_code = params.courseCode;
    if (params.name !== undefined) payload.name = params.name.trim();
    if (params.credits !== undefined) payload.credits = params.credits;
    if (params.description !== undefined) {
      payload.description =
        params.description && params.description.trim()
          ? params.description.trim()
          : null;
    }
    const { data, error } = await supabase
      .from("courses")
      .update(payload)
      .eq("id", id)
      .select()
      .single();
    if (error) throw error;
    return courseFromMap(data as Record<string, unknown>);
  },

  async delete(id: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from("courses").delete().eq("id", id);
    if (error) throw error;
  },
};
