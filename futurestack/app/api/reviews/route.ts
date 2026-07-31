import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireUser } from "@/lib/auth/require-user";

export async function POST(req: NextRequest) {
  try {
    const auth = await requireUser();
    if ("error" in auth) return auth.error;

    const { toolId, rating, content, userName, location } = await req.json();

    if (!toolId || !rating || !content?.trim()) {
      return NextResponse.json(
        { error: "toolId, rating, and content are required" },
        { status: 400 },
      );
    }

    if (typeof rating !== "number" || rating < 1 || rating > 5) {
      return NextResponse.json(
        { error: "Rating must be between 1 and 5" },
        { status: 400 },
      );
    }

    // Only allow reviews on active catalog tools (blocks spam on pending submissions)
    const tool = await db.query(
      `SELECT id FROM tools WHERE id = $1 AND status = 'active' LIMIT 1`,
      [toolId],
    );
    if (!tool.rows[0]) {
      return NextResponse.json({ error: "Tool not found" }, { status: 404 });
    }

    const displayName =
      userName?.trim() ||
      auth.user.fullName ||
      auth.user.email?.split("@")[0] ||
      "Anonymous";

    const result = await db.query(
      `INSERT INTO reviews (tool_id, user_id, user_name, rating, content, location)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, tool_id, user_name, rating, content, location, upvotes, downvotes, created_at`,
      [
        toolId,
        auth.user.profileId,
        displayName.slice(0, 120),
        rating,
        content.trim().slice(0, 5000),
        location?.trim()?.slice(0, 120) || null,
      ],
    );

    return NextResponse.json({ review: result.rows[0] }, { status: 201 });
  } catch (err) {
    console.error("[POST /api/reviews]", err);
    return NextResponse.json(
      { error: "Failed to submit review" },
      { status: 500 },
    );
  }
}
