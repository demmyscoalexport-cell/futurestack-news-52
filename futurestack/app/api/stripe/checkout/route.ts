import Stripe from "stripe";
import { NextResponse } from "next/server";

const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY;

const PRICE_IDS: Record<string, string> = {
  pro_monthly:
    process.env.STRIPE_PRO_MONTHLY_PRICE_ID ||
    process.env.NEXT_PUBLIC_STRIPE_PRO_MONTHLY ||
    "",
  pro_annual:
    process.env.STRIPE_PRO_ANNUAL_PRICE_ID ||
    process.env.NEXT_PUBLIC_STRIPE_PRO_ANNUAL ||
    "",
  team_monthly:
    process.env.STRIPE_TEAM_MONTHLY_PRICE_ID ||
    process.env.NEXT_PUBLIC_STRIPE_TEAM_MONTHLY ||
    "",
  team_annual:
    process.env.STRIPE_TEAM_ANNUAL_PRICE_ID ||
    process.env.NEXT_PUBLIC_STRIPE_TEAM_ANNUAL ||
    "",
};

function resolveAllowedPriceId(priceId: unknown): string | null {
  if (typeof priceId !== "string" || !priceId.trim()) return null;

  const byKey = PRICE_IDS[priceId];
  if (byKey) return byKey;

  const known = Object.values(PRICE_IDS).filter(Boolean);
  if (known.includes(priceId)) return priceId;

  return null;
}

export async function POST(req: Request) {
  if (!STRIPE_SECRET_KEY) {
    return NextResponse.json(
      { error: "Stripe is not configured on this deployment" },
      { status: 503 },
    );
  }

  const stripe = new Stripe(STRIPE_SECRET_KEY, { apiVersion: "2026-03-25.dahlia" });

  try {
    const { priceId, email } = await req.json();

    const resolvedPriceId = resolveAllowedPriceId(priceId);
    if (!resolvedPriceId) {
      return NextResponse.json({ error: "Invalid price ID" }, { status: 400 });
    }

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      payment_method_types: ["card"],
      line_items: [{ price: resolvedPriceId, quantity: 1 }],
      customer_email: email || undefined,
      success_url: `${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}/dashboard?upgraded=true`,
      cancel_url: `${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}/pricing`,
      subscription_data: { trial_period_days: 14 },
    });

    return NextResponse.json({ url: session.url });
  } catch (err) {
    console.error("[stripe/checkout]", err);
    return NextResponse.json({ error: "Failed to create checkout session" }, { status: 500 });
  }
}
