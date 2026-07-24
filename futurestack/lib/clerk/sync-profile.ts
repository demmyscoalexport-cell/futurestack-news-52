import { createAdminClient } from "@/lib/supabase/admin";

export interface ClerkProfilePayload {
  clerkUserId: string;
  email: string;
  fullName?: string | null;
  avatarUrl?: string | null;
}

export async function syncClerkProfile(
  payload: ClerkProfilePayload,
): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const supabase = createAdminClient();
    const { clerkUserId, email, fullName, avatarUrl } = payload;

    const { data: byClerk } = await supabase
      .from("profiles")
      .select("id")
      .eq("clerk_user_id", clerkUserId)
      .maybeSingle();

    const profilePatch = {
      clerk_user_id: clerkUserId,
      email,
      full_name: fullName ?? null,
      avatar_url: avatarUrl ?? null,
      updated_at: new Date().toISOString(),
    };

    if (byClerk?.id) {
      const { error } = await supabase
        .from("profiles")
        .update(profilePatch)
        .eq("id", byClerk.id);
      if (error) return { ok: false, error: error.message };
      return { ok: true };
    }

    // Never claim an existing profile by email alone — that lets a Clerk
    // signup inherit another account's authorization role (including admin).
    const { error } = await supabase.from("profiles").insert({
      ...profilePatch,
      role: "user",
    });

    if (error) return { ok: false, error: error.message };
    return { ok: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Profile sync failed";
    return { ok: false, error: message };
  }
}
