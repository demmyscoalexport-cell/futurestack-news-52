import Stripe from "stripe";
import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth/require-user";
import { createAdminClient } from "@/lib/supabase/admin";

const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY;

async function resolveOwnedCustomerId(
  stripe: Stripe,
  profileId: string,
  email: string | null,
): Promise<string | null> {
  const supabase = createAdminClient();
  const { data: profile } = await supabase
    .from("profiles")
    .select("stripe_customer_id, email")
    .eq("id", profileId)
    .maybeSingle();

  if (profile?.stripe_customer_id) {
    return profile.stripe_customer_id;
  }

  const lookupEmail = email || profile?.email;
  if (!lookupEmail) return null;

  const customers = await stripe.customers.list({
    email: lookupEmail,
    limit: 1,
  });
  const customerId = customers.data[0]?.id;
  if (!customerId) return null;

  await supabase
    .from("profiles")
    .update({
      stripe_customer_id: customerId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", profileId);

  return customerId;
}

async function createPortalForUser(): Promise<NextResponse> {
  if (!STRIPE_SECRET_KEY) {
    return NextResponse.json(
      { error: "Stripe is not configured on this deployment" },
      { status: 503 },
    );
  }

  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  const stripe = new Stripe(STRIPE_SECRET_KEY, {
    apiVersion: "2026-03-25.dahlia",
  });

  try {
    const customerId = await resolveOwnedCustomerId(
      stripe,
      auth.user.profileId,
      auth.user.email,
    );

    if (!customerId) {
      return NextResponse.json(
        { error: "No Stripe billing account found for this user" },
        { status: 404 },
      );
    }

    const portalSession = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: `${process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"}/account`,
    });

    return NextResponse.json({ url: portalSession.url });
  } catch (err) {
    console.error("[stripe/portal]", err);
    return NextResponse.json(
      { error: "Failed to create portal session" },
      { status: 500 },
    );
  }
}

export async function GET() {
  return createPortalForUser();
}

export async function POST() {
  // Never trust a client-supplied customerId — resolve from the authenticated profile only.
  return createPortalForUser();
}
