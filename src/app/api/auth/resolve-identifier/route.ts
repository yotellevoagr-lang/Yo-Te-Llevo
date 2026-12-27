import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdminDb } from "@/lib/firebase-admin";
import { checkServerRateLimit, getTrustedClientIp } from "@/lib/server-rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/auth/resolve-identifier
 * Safely resolves a login identifier (email, DNI, or username) into login email(s)
 * on the server so `admin`, `employees`, and `passengers` collections never need public Firestore reads.
 * Returns minimal data ONLY (no PII, no 2FA secrets, no salaries).
 */
export async function POST(request: NextRequest) {
  const ip = getTrustedClientIp(request);
  const limit = checkServerRateLimit({
    key: `auth_resolve_id:${ip}`,
    maxRequests: 20,
    windowMs: 5 * 60_000,
    blockDurationMs: 5 * 60_000,
  });

  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, error: `Demasiados intentos. Esperá ${limit.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  let body: { identifier?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Solicitud inválida." }, { status: 400 });
  }

  const rawIdentifier = typeof body?.identifier === "string" ? body.identifier.trim() : "";
  if (!rawIdentifier || rawIdentifier.length > 160) {
    return NextResponse.json({ ok: false, error: "Ingresá un usuario, DNI o correo válido." }, { status: 400 });
  }

  // Fast path: if the user already entered an email address, no Firestore lookup is needed!
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawIdentifier)) {
    return NextResponse.json({
      ok: true,
      candidates: [{ email: rawIdentifier }],
    });
  }

  const adminDb = getFirebaseAdminDb();
  if (!adminDb) {
    return NextResponse.json(
      {
        ok: false,
        code: "ADMIN_UNAVAILABLE",
        error: "Ingresá directamente con tu correo electrónico registrado.",
      },
      { status: 503 }
    );
  }

  try {
    const emailSet = new Set<string>();
    const normalizedDni = rawIdentifier.replace(/\D/g, "");
    const collections: Array<"passengers" | "employees" | "admin"> = [
      "passengers",
      "employees",
      "admin",
    ];

    for (const colName of collections) {
      const queries = [
        adminDb.collection(colName).where("username", "==", rawIdentifier).limit(5).get(),
        adminDb.collection(colName).where("dni", "==", rawIdentifier).limit(5).get(),
      ];
      if (normalizedDni && normalizedDni !== rawIdentifier) {
        queries.push(adminDb.collection(colName).where("dni", "==", normalizedDni).limit(5).get());
      }

      const snaps = await Promise.all(queries);
      for (const snap of snaps) {
        for (const docSnap of snap.docs) {
          const email = docSnap.data()?.email;
          if (typeof email === "string" && email.trim().includes("@")) {
            emailSet.add(email.trim());
          }
        }
      }
    }

    const candidates = Array.from(emailSet)
      .slice(0, 5)
      .map((email) => ({ email }));

    return NextResponse.json({ ok: true, candidates }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    console.error("[api/auth/resolve-identifier] Error:", err instanceof Error ? err.message : String(err));
    return NextResponse.json(
      { ok: false, error: "No se pudo verificar el identificador. Probá ingresando con tu correo." },
      { status: 500 }
    );
  }
}
