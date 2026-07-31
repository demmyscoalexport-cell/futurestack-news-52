import Stripe from "stripe";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { createAdminClient } from "@/lib/supabase/admin";
import { planForStripePriceId } from "@/lib/billing/stripe-plans";

const STRIPE_SECRET_KEY = process.env.STRIPE_SECRET_KEY;
const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;

export async function POST(req: Request) {
  if (!STRIPE_SECRET_KEY) {
    return NextResponse.json(
      { error: "Stripe is not configured" },
      { status: 503 },
    );
  }

  // Fail closed: empty/missing secret makes HMAC forgery trivial (HMAC key "").
  if (!webhookSecret) {
    return NextResponse.json(
      { error: "Stripe webhook secret is not configured" },
      { status: 503 },
    );
  }

  const stripe = new Stripe(STRIPE_SECRET_KEY, { apiVersion: "2026-03-25.dahlia" });

  const payload = await req.text();
  const sig = req.headers.get("stripe-signature");
  if (!sig) {
    return NextResponse.json({ error: "Missing stripe-signature header" }, { status: 400 });
  }

  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(payload, sig, webhookSecret);
  } catch (err: unknown) {
    return NextResponse.json(
      { error: `Webhook signature verification failed: ${err instanceof Error ? err.message : "unknown"}` },
      { status: 400 },
    );
  }

  try {
    switch (event.type) {
      case "checkout.session.completed": {
        const session = event.data.object as Stripe.Checkout.Session;
        const userEmail = session.customer_email || session.customer_details?.email;
        const subscriptionId =
          typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
        const customerId =
          typeof session.customer === "string" ? session.customer : session.customer?.id;

        if (!userEmail && !customerId) break;

        const expandedSession = await stripe.checkout.sessions.retrieve(session.id, {
          expand: ["line_items"],
        });
        const priceId = expandedSession.line_items?.data[0]?.price?.id;
        const plan = planForStripePriceId(priceId);

        // Never default unknown / missing prices to a paid plan.
        if (!plan) {
          console.warn(
            `[stripe/webhook] Ignoring checkout ${session.id}: price ${priceId ?? "(none)"} is not allowlisted`,
          );
          break;
        }

        console.log(
          `[stripe/webhook] Subscription created: ${plan} for ${userEmail}, sub: ${subscriptionId}`,
        );

        if (userEmail) {
          const supabase = createAdminClient();
          const updates: Record<string, string> = {
            plan,
            updated_at: new Date().toISOString(),
          };
          if (customerId) updates.stripe_customer_id = customerId;
          if (subscriptionId) updates.stripe_subscription_id = subscriptionId;

          const { error: profileError } = await supabase
            .from("profiles")
            .update(updates)
            .eq("email", userEmail.toLowerCase());
          if (profileError) {
            console.error("[stripe/webhook] profile update failed:", profileError.message);
          }

          await db
            .query(
              `INSERT INTO newsletter_subscribers (email, status, subscribed_at)
               VALUES ($1, 'active', NOW())
               ON CONFLICT (email) DO UPDATE SET status = 'active', updated_at = NOW()`,
              [userEmail.toLowerCase()],
            )
            .catch(() => {});
        }
        break;
      }

      case "customer.subscription.deleted": {
        const subscription = event.data.object as Stripe.Subscription;
        const customerId =
          typeof subscription.customer === "string"
            ? subscription.customer
            : subscription.customer?.id;

        if (customerId) {
          const supabase = createAdminClient();
          const { error } = await supabase
            .from("profiles")
            .update({
              plan: "free",
              stripe_subscription_id: null,
              updated_at: new Date().toISOString(),
            })
            .eq("stripe_customer_id", customerId);
          if (error) {
            console.error("[stripe/webhook] downgrade failed:", error.message);
          }
        }

        console.log(`[stripe/webhook] Subscription cancelled: ${subscription.id}`);
        break;
      }

      case "invoice.payment_failed": {
        const invoice = event.data.object as Stripe.Invoice;
        console.error(`[stripe/webhook] Payment failed for: ${invoice.customer_email}`);
        break;
      }

      default:
        console.log(`[stripe/webhook] Unhandled event: ${event.type}`);
    }

    return NextResponse.json({ received: true });
  } catch (err) {
    console.error("[stripe/webhook] Handler failed:", err);
    return NextResponse.json({ error: "Handler failed" }, { status: 500 });
  }
}
