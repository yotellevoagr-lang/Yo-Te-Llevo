import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdminDb } from "@/lib/firebase-admin";
import { checkServerRateLimit, getTrustedClientIp } from "@/lib/server-rate-limit";
import { verifyFirebaseBearerToken } from "@/lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/auth/check-availability
 * Server-side username and DNI uniqueness check so clients never need to scan
 * `passengers`, `employees`, or `admin` collections directly.
 */
export async function POST(request: NextRequest) {
  const ip = getTrustedClientIp(request);
  const limit = checkServerRateLimit({
    key: `auth_check_avail:${ip}`,
    maxRequests: 30,
    windowMs: 5 * 60_000,
  });

  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, error: `Demasiadas consultas. Esperá ${limit.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  let body: { username?: unknown; dni?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "JSON inválido." }, { status: 400 });
  }

  const username = typeof body?.username === "string" ? body.username.trim() : "";
  const dni = typeof body?.dni === "string" ? body.dni.trim() : "";

  if (!username && !dni) {
    return NextResponse.json({ ok: false, error: "Especificá usuario o DNI a verificar." }, { status: 400 });
  }
  if (username.length > 64 || dni.length > 32) {
    return NextResponse.json({ ok: false, error: "Parámetros demasiado largos." }, { status: 400 });
  }

  // If caller is authenticated, exclude their own UID from conflict detection
  let callerUid: string | null = null;
  if (request.headers.get("authorization")) {
    const authRes = await verifyFirebaseBearerToken(request);
    if (authRes.ok) callerUid = authRes.user.uid;
  }

  const adminDb = getFirebaseAdminDb();
  if (!adminDb) {
    return NextResponse.json(
      { ok: false, code: "ADMIN_UNAVAILABLE", error: "Servicio de validación temporalmente no disponible." },
      { status: 503 }
    );
  }

  try {
    let usernameAvailable = true;
    let dniAvailable = true;

    if (username) {
      const cols: Array<"passengers" | "employees" | "admin"> = [
        "passengers",
        "employees",
        "admin",
      ];
      const snaps = await Promise.all(
        cols.map((c) => adminDb.collection(c).where("username", "==", username).limit(3).get())
      );
      for (const snap of snaps) {
        if (snap.docs.some((d) => !callerUid || d.id !== callerUid)) {
          usernameAvailable = false;
          break;
        }
      }
    }

    if (dni) {
      const normalizedDni = dni.replace(/\D/g, "");
      const queries = [adminDb.collection("passengers").where("dni", "==", dni).limit(5).get()];
      if (normalizedDni && normalizedDni !== dni) {
        queries.push(
          adminDb.collection("passengers").where("dni", "==", normalizedDni).limit(5).get()
        );
      }
      const snaps = await Promise.all(queries);
      for (const snap of snaps) {
        for (const docSnap of snap.docs) {
          const data = docSnap.data();
          const hasAccountEmail = typeof data?.email === "string" && data.email.trim().length > 0;
          if (hasAccountEmail && (!callerUid || docSnap.id !== callerUid)) {
            dniAvailable = false;
            break;
          }
        }
        if (!dniAvailable) break;
      }
    }

    return NextResponse.json(
      { ok: true, usernameAvailable, dniAvailable },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("[api/auth/check-availability] Error:", err instanceof Error ? err.message : String(err));
    return NextResponse.json({ ok: false, error: "Error verificando disponibilidad." }, { status: 500 });
  }
}
