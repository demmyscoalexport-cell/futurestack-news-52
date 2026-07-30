import type { SupabaseClient } from "@supabase/supabase-js";

export type PaystackPlanGrant = "pro" | "team";

/**
 * Atomically claims a Paystack payment reference for plan grant.
 * Returns true on first claim, false if the reference was already processed
 * (unique constraint), so verify/webhook cannot re-upgrade after cancel.
 */
export async function claimPaystackReference(
  supabase: SupabaseClient,
  input: {
    reference: string;
    plan: PaystackPlanGrant;
    userId?: string | null;
    email?: string | null;
    amount?: number | null;
    currency?: string | null;
    source: "verify" | "webhook";
  },
): Promise<boolean> {
  const { error } = await supabase.from("paystack_processed_references").insert({
    reference: input.reference,
    user_id: input.userId || null,
    email: input.email || null,
    plan: input.plan,
    amount: input.amount ?? null,
    currency: input.currency ?? null,
    source: input.source,
  });

  if (!error) return true;

  // Unique violation — already consumed
  if (error.code === "23505") return false;

  throw new Error(
    `[paystack] failed to claim reference ${input.reference}: ${error.message}`,
  );
}
