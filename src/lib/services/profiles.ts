import { getSupabaseClient } from "../supabase/client";
import {
  type UserProfile,
  userProfileFromAuthUser,
  userProfileFromMap,
} from "../models/domain";

export interface ProfileLoadResult {
  profile: UserProfile | null;
  fromDatabase: boolean;
  warning?: string | null;
}

function firstNonEmpty(values: Array<string | null | undefined>): string | null {
  for (const v of values) {
    if (v && v.trim().length > 0) return v.trim();
  }
  return null;
}

export const profilesService = {
  async getAll(): Promise<UserProfile[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("profiles")
      .select()
      .order("created_at", { ascending: false });
    if (error) throw error;
    return (data ?? []).map((row) =>
      userProfileFromMap(row as Record<string, unknown>)
    );
  },

  async getById(id: string): Promise<UserProfile | null> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("profiles")
      .select()
      .eq("id", id)
      .maybeSingle();
    if (error) throw error;
    return data ? userProfileFromMap(data as Record<string, unknown>) : null;
  },

  async getByStudentCode(studentCode: string): Promise<UserProfile | null> {
    const parsed = Number.parseInt(studentCode.trim(), 10);
    if (Number.isNaN(parsed)) return null;
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("profiles")
      .select()
      .eq("student_code", parsed)
      .eq("role", "student")
      .maybeSingle();
    if (error) throw error;
    return data ? userProfileFromMap(data as Record<string, unknown>) : null;
  },

  async listByRole(role: string): Promise<UserProfile[]> {
    const supabase = getSupabaseClient();
    const { data, error } = await supabase
      .from("profiles")
      .select()
      .eq("role", role)
      .order("student_code", { ascending: true })
      .order("full_name", { ascending: true });
    if (error) throw error;
    return (data ?? []).map((row) =>
      userProfileFromMap(row as Record<string, unknown>)
    );
  },

  async searchStudents(query: string): Promise<UserProfile[]> {
    const trimmed = query.trim();
    if (!trimmed) {
      return this.listByRole("student");
    }

    if (/^[0-9]+$/.test(trimmed)) {
      const exact = await this.getByStudentCode(trimmed);
      if (exact) return [exact];
    }

    const allStudents = await this.listByRole("student");
    const lower = trimmed.toLowerCase();
    return allStudents.filter((student) => {
      const codeStr =
        student.studentCode != null ? String(student.studentCode) : "";
      return (
        student.fullName.toLowerCase().includes(lower) ||
        student.email.toLowerCase().includes(lower) ||
        codeStr.includes(trimmed)
      );
    });
  },

  async update(
    id: string,
    fields: { fullName?: string; avatarUrl?: string; role?: string }
  ): Promise<UserProfile> {
    const supabase = getSupabaseClient();
    const payload: Record<string, unknown> = {
      updated_at: new Date().toISOString(),
    };
    if (fields.fullName !== undefined) payload.full_name = fields.fullName.trim();
    if (fields.avatarUrl !== undefined) payload.avatar_url = fields.avatarUrl;
    if (fields.role !== undefined) payload.role = fields.role;

    const { data, error } = await supabase
      .from("profiles")
      .update(payload)
      .eq("id", id)
      .select()
      .single();
    if (error) throw error;
    return userProfileFromMap(data as Record<string, unknown>);
  },

  async getRegisteredProfileForCurrentUser(): Promise<UserProfile | null> {
    const supabase = getSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return null;
    const { data, error } = await supabase
      .from("profiles")
      .select()
      .eq("id", user.id)
      .maybeSingle();
    if (error) throw error;
    return data ? userProfileFromMap(data as Record<string, unknown>) : null;
  },

  async abortUnregisteredOAuthSignIn(): Promise<void> {
    try {
      const supabase = getSupabaseClient();
      await supabase.rpc("abort_unregistered_oauth_signin");
    } catch {
      // Ignore if RPC is not deployed
    }
  },

  async syncInitialProfile(params?: {
    role?: string | null;
    fullName?: string | null;
  }): Promise<UserProfile | null> {
    const supabase = getSupabaseClient();
    const rpcParams: Record<string, unknown> = {};
    if (params?.role && params.role.trim()) {
      rpcParams.p_role = params.role.trim();
    }
    if (params?.fullName && params.fullName.trim()) {
      rpcParams.p_full_name = params.fullName.trim();
    }
    const { data, error } = await supabase.rpc("sync_initial_profile", rpcParams);
    if (error) throw error;
    if (
      data &&
      typeof data === "object" &&
      (data as Record<string, unknown>).success === true &&
      (data as Record<string, unknown>).profile &&
      typeof (data as Record<string, unknown>).profile === "object"
    ) {
      return userProfileFromMap(
        (data as Record<string, unknown>).profile as Record<string, unknown>
      );
    }
    return null;
  },

  async loadCurrentUserProfile(options?: {
    syncRoleIfNew?: string | null;
    syncFullName?: string | null;
  }): Promise<ProfileLoadResult> {
    const supabase = getSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return { profile: null, fromDatabase: false };
    }

    if (options?.syncRoleIfNew && options.syncRoleIfNew.trim()) {
      try {
        const synced = await this.syncInitialProfile({
          role: options.syncRoleIfNew,
          fullName: options.syncFullName,
        });
        if (synced) {
          return { profile: synced, fromDatabase: true };
        }
      } catch {
        // Fallback to direct profiles read
      }
    }

    try {
      const { data: row, error } = await supabase
        .from("profiles")
        .select()
        .eq("id", user.id)
        .maybeSingle();

      if (error) throw error;

      if (row) {
        let loaded = userProfileFromMap(row as Record<string, unknown>);
        const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
        const googleAvatar = firstNonEmpty([
          meta.avatar_url != null ? String(meta.avatar_url) : null,
          meta.picture != null ? String(meta.picture) : null,
        ]);
        if ((!loaded.avatarUrl || !loaded.avatarUrl.trim()) && googleAvatar) {
          try {
            loaded = await this.update(user.id, { avatarUrl: googleAvatar });
          } catch {
            loaded = { ...loaded, avatarUrl: googleAvatar };
          }
        }
        return { profile: loaded, fromDatabase: true };
      }

      try {
        const meta = (user.user_metadata ?? {}) as Record<string, unknown>;
        const synced = await this.syncInitialProfile({
          role:
            options?.syncRoleIfNew ??
            (meta.role != null ? String(meta.role) : null),
          fullName: options?.syncFullName,
        });
        if (synced) {
          return { profile: synced, fromDatabase: true };
        }
      } catch {
        // Ignore
      }

      return {
        profile: userProfileFromAuthUser(user),
        fromDatabase: false,
        warning:
          "Chưa tìm thấy hồ sơ trong bảng public.profiles. Hãy chạy file SQL schema mới trong Supabase SQL Editor.",
      };
    } catch (error) {
      return {
        profile: userProfileFromAuthUser(user),
        fromDatabase: false,
        warning: `Không thể đọc bảng public.profiles: ${String(error)}`,
      };
    }
  },
};
