import { NextRequest, NextResponse } from "next/server";
import { requireAdminCaller } from "@/lib/server-auth";
import {
  createEmptyLearnedBrain,
  getLearnedBrainStats,
  removeLearnedEntry,
} from "@/lib/vali-learned-memory";
import {
  getLearnedBrainServer,
  isLearnedR2Configured,
  saveLearnedBrainServer,
} from "@/lib/vali-learned-r2-server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/vali/learned
 * Public cached snapshot of Vali's learned knowledge (zero PII, zero Firestore reads).
 * Pass `?fresh=1` (Admin) to bypass CDN cache and inspect live R2 state.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const fresh = searchParams.get("fresh") === "1";

  const brain = await getLearnedBrainServer({ forceRefresh: fresh });
  const stats = getLearnedBrainStats(brain);

  return NextResponse.json(
    {
      ok: true,
      r2Configured: isLearnedR2Configured(),
      brain,
      stats,
    },
    {
      headers: {
        "Cache-Control": fresh ? "no-store" : "public, max-age=60, s-maxage=120",
      },
    }
  );
}

/**
 * PATCH /api/vali/learned
 * Admin-only toggle to pause or resume Vali automatic learning.
 */
export async function PATCH(req: NextRequest) {
  const adminRes = await requireAdminCaller(req);
  if (!adminRes.ok) {
    return NextResponse.json(
      { ok: false, error: "Acceso restringido a administradores." },
      { status: adminRes.status }
    );
  }

  const body = await req.json().catch(() => ({}));
  const current = await getLearnedBrainServer({ forceRefresh: true });
  const updated = {
    ...current,
    paused: typeof body?.paused === "boolean" ? body.paused : current.paused,
    updatedAt: new Date().toISOString(),
  };

  const saveRes = await saveLearnedBrainServer(updated);
  return NextResponse.json(
    {
      ok: saveRes.saved,
      error: saveRes.error,
      brain: saveRes.snapshot,
      stats: getLearnedBrainStats(saveRes.snapshot),
    },
    { status: saveRes.saved ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}

/**
 * DELETE /api/vali/learned
 * Admin-only endpoint to delete a learned entry by `id` or clear all (`clearAll: true`).
 */
export async function DELETE(req: NextRequest) {
  const adminRes = await requireAdminCaller(req);
  if (!adminRes.ok) {
    return NextResponse.json(
      { ok: false, error: "Acceso restringido a administradores." },
      { status: adminRes.status }
    );
  }

  const body = await req.json().catch(() => ({}));
  const current = await getLearnedBrainServer({ forceRefresh: true });

  const next = body?.clearAll
    ? { ...createEmptyLearnedBrain(), paused: current.paused }
    : typeof body?.id === "string" && body.id.trim().length > 0
      ? removeLearnedEntry(current, body.id.trim())
      : null;

  if (!next) {
    return NextResponse.json(
      { ok: false, error: "Especificá un ID válido o clearAll: true." },
      { status: 400 }
    );
  }

  const saveRes = await saveLearnedBrainServer(next);
  return NextResponse.json(
    {
      ok: saveRes.saved,
      error: saveRes.error,
      brain: saveRes.snapshot,
      stats: getLearnedBrainStats(saveRes.snapshot),
    },
    { status: saveRes.saved ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}
