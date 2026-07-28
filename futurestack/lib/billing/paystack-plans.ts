export type PaystackPlan = "pro" | "team";

export interface PaystackPlanConfig {
  amountUsdCents: number;
  amountNgnKobo: number;
  plan: PaystackPlan;
  label: string;
}

/** Canonical Paystack plan pricing (smallest currency units). */
export const PAYSTACK_PLAN_PRICES: Record<string, PaystackPlanConfig> = {
  pro_monthly: {
    amountUsdCents: 1200,
    amountNgnKobo: 14_400 * 100, // ₦14,400
    plan: "pro",
    label: "Pro Monthly",
  },
  pro_annual: {
    amountUsdCents: 9900,
    amountNgnKobo: 118_800 * 100, // ₦118,800
    plan: "pro",
    label: "Pro Annual",
  },
  team_monthly: {
    amountUsdCents: 4900,
    amountNgnKobo: 58_800 * 100, // ₦58,800
    plan: "team",
    label: "Team Monthly",
  },
  team_annual: {
    amountUsdCents: 39900,
    amountNgnKobo: 478_800 * 100, // ₦478,800
    plan: "team",
    label: "Team Annual",
  },
};

export function expectedPaystackAmount(
  planId: string | undefined,
  currency: string | undefined,
): number | null {
  if (!planId) return null;
  const config = PAYSTACK_PLAN_PRICES[planId];
  if (!config) return null;
  const resolved = (currency ?? "USD").toUpperCase();
  return resolved === "NGN" ? config.amountNgnKobo : config.amountUsdCents;
}

export function resolvePaystackPlan(
  planId: string | undefined,
  metadataPlan: string | undefined,
): PaystackPlan | null {
  if (planId && PAYSTACK_PLAN_PRICES[planId]) {
    return PAYSTACK_PLAN_PRICES[planId].plan;
  }
  if (metadataPlan === "pro" || metadataPlan === "team") {
    return metadataPlan;
  }
  return null;
}

/**
 * Returns true when the paid amount matches the catalog price for planId.
 * Rejects underpayment (and unknown planId/currency pairs).
 */
export function isPaystackAmountValid(input: {
  planId?: string;
  currency?: string;
  amount?: number;
}): boolean {
  const expected = expectedPaystackAmount(input.planId, input.currency);
  if (expected == null || typeof input.amount !== "number") return false;
  return input.amount === expected;
}
