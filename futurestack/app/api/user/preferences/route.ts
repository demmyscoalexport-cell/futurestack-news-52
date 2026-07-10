import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/auth/require-user";

const USER_PERSONAS = new Set(["freelancer", "agency", "saas-founder"]);

interface PreferencesPayload {
  role?: unknown;
  goals?: unknown;
  monthlyBudget?: unknown;
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireUser();
    if ("error" in auth) return auth.error;

    const body = (await req.json()) as PreferencesPayload;
    const personaRole =
      typeof body.role === "string" && USER_PERSONAS.has(body.role)
        ? body.role
        : null;
    const goals = Array.isArray(body.goals) ? body.goals : [];
    const monthlyBudget =
      typeof body.monthlyBudget === "number" ? body.monthlyBudget : 50;
    const supabase = createAdminClient();
    const { error } = await supabase
      .from("profiles")
      .update({
        persona_role: personaRole,
        primary_goals: goals,
        monthly_tool_budget: monthlyBudget,
        onboarding_completed: true,
      })
      .eq("id", auth.user.profileId);

    if (error) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 },
      );
    }

    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json(
      { success: false, error: "Failed to save preferences" },
      { status: 500 },
    );
  }
}
