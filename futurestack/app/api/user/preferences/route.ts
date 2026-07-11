import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/auth/require-user";

const preferencesSchema = z.object({
  role: z
    .enum([
      "founder",
      "developer",
      "designer",
      "marketer",
      "student",
      "agency",
      "freelancer",
      "creator",
    ])
    .or(z.literal(""))
    .optional(),
  goals: z.array(z.string()).max(20).optional(),
  monthlyBudget: z.number().min(0).max(100000).optional(),
});

export async function POST(req: NextRequest) {
  try {
    const auth = await requireUser();
    if ("error" in auth) return auth.error;

    const body = preferencesSchema.parse(await req.json());
    const supabase = createAdminClient();
    const { error } = await supabase
      .from("profiles")
      .update({
        persona_role: body.role || null,
        primary_goals: body.goals ?? [],
        monthly_tool_budget: body.monthlyBudget ?? 50,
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
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { success: false, error: "Invalid preferences payload" },
        { status: 400 },
      );
    }

    return NextResponse.json(
      { success: false, error: "Failed to save preferences" },
      { status: 500 },
    );
  }
}
