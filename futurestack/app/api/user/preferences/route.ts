import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/auth/require-user";

const preferencesSchema = z.object({
  goals: z.array(z.string()).max(12).optional(),
  monthlyBudget: z.coerce.number().int().min(0).max(100000).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const auth = await requireUser();
    if ("error" in auth) return auth.error;

    const parsed = preferencesSchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { success: false, error: "Invalid preferences payload" },
        { status: 400 },
      );
    }

    const { goals, monthlyBudget } = parsed.data;
    const supabase = createAdminClient();
    const { error } = await supabase
      .from("profiles")
      .update({
        primary_goals: goals ?? [],
        monthly_tool_budget: monthlyBudget ?? 50,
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
