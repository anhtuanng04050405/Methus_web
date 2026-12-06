import { getSupabaseClient } from "../supabase/client";
import { type AssignmentModel, assignmentFromMap } from "../models/domain";

function serializeDescriptionForDb(description?: string | null): unknown {
  if (description == null) return null;
  const trimmed = description.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("{") && trimmed.endsWith("}")) {
    try {
      const parsed = JSON.parse(trimmed) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return Object.keys(parsed as Record<string, unknown>).length === 0
          ? null
          : parsed;
      }
    } catch {
      // Fall back to wrapping plain text as {"note": ...}
    }
  }
  return { note: trimmed };
}

export const assignmentsService = {
  async getAll(): Promise<AssignmentModel[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("assignments")
      .select()
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) =>
      assignmentFromMap(r as Record<string, unknown>)
    );
  },

  async getByClass(classId: string): Promise<AssignmentModel[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("assignments")
      .select()
      .eq("class_id", classId)
      .order("created_at", { ascending: true });
    if (error) throw error;
    return (data ?? []).map((r) =>
      assignmentFromMap(r as Record<string, unknown>)
    );
  },

  async getByClasses(classIds: string[]): Promise<AssignmentModel[]> {
    if (classIds.length === 0) return [];
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("assignments")
      .select()
      .in("class_id", classIds)
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((r) =>
      assignmentFromMap(r as Record<string, unknown>)
    );
  },

  async getById(id: string): Promise<AssignmentModel | null> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("assignments")
      .select()
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data ? assignmentFromMap(data as Record<string, unknown>) : null;
  },

  async create(params: {
    classId: string;
    title: string;
    description?: string | null;
    dueDate?: Date | null;
    maxScore?: number;
    assignmentCode?: number;
  }): Promise<AssignmentModel> {
    const supabase = getSupabaseClient();
    const payload: Record<string, unknown> = {
      class_id: params.classId,
      title: params.title.trim(),
      max_score: params.maxScore ?? 10.0,
    };
    if (params.assignmentCode != null) {
      payload.assignment_code = params.assignmentCode;
    }
    const serializedDescription = serializeDescriptionForDb(params.description);
    if (serializedDescription != null) {
      payload.description = serializedDescription;
    }
    if (params.dueDate) {
      payload.due_date = params.dueDate.toISOString();
    }
    const { data, error } = await supabase
      .from("assignments")
      .insert(payload)
      .select()
      .single();
    if (error) throw error;
    return assignmentFromMap(data as Record<string, unknown>);
  },

  async update(
    id: string,
    params: {
      title?: string;
      description?: string | null;
      questionsJson?: Record<string, unknown>[];
      dueDate?: Date | null;
      clearDueDate?: boolean;
      maxScore?: number;
    }
  ): Promise<AssignmentModel> {
    const supabase = getSupabaseClient();
    const basePayload: Record<string, unknown> = {};
    if (params.title !== undefined) basePayload.title = params.title.trim();
    if (params.description !== undefined) {
      basePayload.description = serializeDescriptionForDb(params.description);
    }
    if (params.clearDueDate) {
      basePayload.due_date = null;
    } else if (params.dueDate !== undefined) {
      basePayload.due_date = params.dueDate
        ? params.dueDate.toISOString()
        : null;
    }
    if (params.maxScore !== undefined) basePayload.max_score = params.maxScore;

    const v2Payload: Record<string, unknown> = { ...basePayload };
    if (params.questionsJson !== undefined) {
      v2Payload.questions = params.questionsJson;
    }

    const { data, error } = await supabase
      .from("assignments")
      .update(v2Payload)
      .eq("id", id)
      .select()
      .single();

    if (!error) {
      return assignmentFromMap(data as Record<string, unknown>);
    }

    const msg = `${error.code ?? ""} ${error.message ?? ""}`;
    if (!msg.includes("PGRST204") && !msg.includes("42703")) {
      throw error;
    }

    const { data: fallbackData, error: fallbackError } = await supabase
      .from("assignments")
      .update(basePayload)
      .eq("id", id)
      .select()
      .single();
    if (fallbackError) throw fallbackError;
    return assignmentFromMap(fallbackData as Record<string, unknown>);
  },

  async delete(id: string): Promise<void> {
    const supabase = getSupabaseClient();
    const { error } = await supabase.from("assignments").delete().eq("id", id);
    if (error) throw error;
  },
};
