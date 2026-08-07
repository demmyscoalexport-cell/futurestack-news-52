import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireUser } from "@/lib/auth/require-user";

export async function GET(): Promise<NextResponse> {
  const auth = await requireUser();
  if ("error" in auth) return auth.error;

  try {
    const supabase = createAdminClient();
    const { data, error } = await supabase
      .from("profiles")
      .select("plan")
      .eq("id", auth.user.profileId)
      .maybeSingle();

    if (error) {
      return NextResponse.json(
        { success: false, error: error.message },
        { status: 500 },
      );
    }

    return NextResponse.json({
      success: true,
      plan: data?.plan ?? "free",
    });
  } catch {
    return NextResponse.json(
      { success: false, error: "Failed to load plan" },
      { status: 500 },
    );
  }
}
