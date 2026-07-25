import { NextResponse } from "next/server";
import { getOptionalUser } from "@/lib/auth/require-user";

const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY;

const PLAN_PRICES: Record<string, { amount: number; currency: string; plan: "pro" | "team"; label: string }> = {
  pro_monthly:  { amount: 1200,  currency: "USD", plan: "pro",  label: "Pro Monthly"  },
  pro_annual:   { amount: 9900,  currency: "USD", plan: "pro",  label: "Pro Annual"   },
  team_monthly: { amount: 4900,  currency: "USD", plan: "team", label: "Team Monthly" },
  team_annual:  { amount: 39900, currency: "USD", plan: "team", label: "Team Annual"  },
};

export async function POST(req: Request) {
  if (!PAYSTACK_SECRET) {
    return NextResponse.json(
      { error: "Paystack is not configured on this deployment" },
      { status: 503 },
    );
  }

  try {
    const { planId, email: bodyEmail, currency = "USD" } = await req.json();

    const priceConfig = PLAN_PRICES[planId];
    if (!priceConfig) {
      return NextResponse.json({ error: "Invalid plan ID" }, { status: 400 });
    }

    let userEmail = bodyEmail as string | undefined;
    let userId: string | undefined;
    const appUser = await getOptionalUser();
    if (appUser?.email) {
      userEmail = appUser.email;
      userId = appUser.profileId;
    }

    if (!userEmail) {
      return NextResponse.json({ error: "Email is required" }, { status: 400 });
    }

    // Paystack amount must be in the smallest currency unit (cents for USD, kobo for NGN).
    // Derive kobo as naira × 100 so display prices on /pricing stay in sync.
    const resolvedCurrency = (currency === "NGN" ? "NGN" : "USD").toUpperCase();
    const ngnKobo: Record<string, number> = {
      pro_monthly: 14_400 * 100, // ₦14,400
      pro_annual: 118_800 * 100, // ₦118,800
      team_monthly: 58_800 * 100, // ₦58,800
      team_annual: 478_800 * 100, // ₦478,800
    };
    const amount =
      resolvedCurrency === "NGN" ? ngnKobo[planId] : priceConfig.amount;
    if (!amount) {
      return NextResponse.json({ error: "Invalid plan ID" }, { status: 400 });
    }

    const base = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
    const callbackUrl = `${base}/api/paystack/verify`;

    const body = {
      email: userEmail,
      amount,
      currency: resolvedCurrency,
      callback_url: callbackUrl,
      metadata: {
        plan: priceConfig.plan,
        planId,
        label: priceConfig.label,
        userId: userId ?? "",
        cancel_action: `${base}/pricing`,
      },
    };

    const res = await fetch("https://api.paystack.co/transaction/initialize", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${PAYSTACK_SECRET}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    });

    const data = await res.json();

    if (!data.status) {
      return NextResponse.json(
        { error: data.message || "Failed to initialize Paystack transaction" },
        { status: 500 },
      );
    }

    return NextResponse.json({ url: data.data.authorization_url, reference: data.data.reference });
  } catch (err) {
    console.error("[paystack/checkout]", err);
    return NextResponse.json({ error: "Failed to create Paystack checkout" }, { status: 500 });
  }
}
