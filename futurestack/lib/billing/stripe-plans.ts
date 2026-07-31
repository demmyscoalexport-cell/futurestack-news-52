/** Allowlisted Stripe price IDs → Discova plan. Unknown prices never grant a plan. */

export type StripePlan = "pro" | "team";

function configuredPriceIds(): { pro: string[]; team: string[] } {
  return {
    pro: [
      process.env.STRIPE_PRO_MONTHLY_PRICE_ID,
      process.env.STRIPE_PRO_ANNUAL_PRICE_ID,
      process.env.NEXT_PUBLIC_STRIPE_PRO_MONTHLY,
      process.env.NEXT_PUBLIC_STRIPE_PRO_ANNUAL,
    ].filter((v): v is string => Boolean(v)),
    team: [
      process.env.STRIPE_TEAM_MONTHLY_PRICE_ID,
      process.env.STRIPE_TEAM_ANNUAL_PRICE_ID,
      process.env.NEXT_PUBLIC_STRIPE_TEAM_MONTHLY,
      process.env.NEXT_PUBLIC_STRIPE_TEAM_ANNUAL,
    ].filter((v): v is string => Boolean(v)),
  };
}

/** Returns the plan for a Stripe price ID, or null if not allowlisted. */
export function planForStripePriceId(priceId: string | null | undefined): StripePlan | null {
  if (!priceId) return null;
  const { pro, team } = configuredPriceIds();
  if (pro.includes(priceId)) return "pro";
  if (team.includes(priceId)) return "team";
  return null;
}
