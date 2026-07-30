import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { claimPaystackReference } from "@/lib/billing/paystack-references";

const PAYSTACK_SECRET = process.env.PAYSTACK_SECRET_KEY;
const BASE = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const reference = searchParams.get("reference") || searchParams.get("trxref");

  if (!reference) {
    return NextResponse.redirect(`${BASE}/pricing?error=missing_reference`);
  }

  if (!PAYSTACK_SECRET) {
    return NextResponse.redirect(`${BASE}/pricing?error=not_configured`);
  }

  try {
    const res = await fetch(`https://api.paystack.co/transaction/verify/${reference}`, {
      headers: { Authorization: `Bearer ${PAYSTACK_SECRET}` },
    });
    const data = await res.json();

    if (!data.status || data.data?.status !== "success") {
      console.error("[paystack/verify] Payment not successful:", data.data?.gateway_response);
      return NextResponse.redirect(`${BASE}/pricing?error=payment_failed`);
    }

    const meta = data.data.metadata as {
      plan?: "pro" | "team";
      planId?: string;
      userId?: string;
      label?: string;
    };

    const email: string = data.data.customer?.email;
    const plan = meta?.plan ?? "pro";
    const userId = meta?.userId;
    const amount: number | undefined = data.data.amount;
    const currency: string | undefined = data.data.currency;

    const supabase = createAdminClient();

    const claimed = await claimPaystackReference(supabase, {
      reference,
      plan,
      userId,
      email,
      amount,
      currency,
      source: "verify",
    });

    if (!claimed) {
      // Reference already granted — do not re-upgrade after cancel/downgrade
      console.log(
        `[paystack/verify] Reference already processed — skipping grant ref:${reference}`,
      );
      return NextResponse.redirect(`${BASE}/dashboard?upgraded=true&via=paystack`);
    }

    if (userId) {
      await supabase.from("profiles").update({ plan, updated_at: new Date().toISOString() }).eq("id", userId);
    } else if (email) {
      await supabase.from("profiles").update({ plan, updated_at: new Date().toISOString() }).eq("email", email);
    }

    console.log(
      `[paystack/verify] ✓ Payment verified — plan:${plan} email:${email} ref:${reference} amount:${(amount ?? 0) / 100} ${currency}`,
    );

    return NextResponse.redirect(`${BASE}/dashboard?upgraded=true&via=paystack`);
  } catch (err) {
    console.error("[paystack/verify] Error:", err);
    return NextResponse.redirect(`${BASE}/pricing?error=verification_failed`);
  }
}
