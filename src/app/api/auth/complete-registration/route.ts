import { NextRequest, NextResponse } from "next/server";
import { getFirebaseAdminDb } from "@/lib/firebase-admin";
import { verifyFirebaseBearerToken } from "@/lib/server-auth";
import { checkServerRateLimit, getTrustedClientIp } from "@/lib/server-rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/auth/complete-registration
 * Authenticated endpoint called right after `createUserWithEmailAndPassword` or `signInWithPopup(Google)`.
 * Performs authoritative uniqueness checks, non-colliding family naming, and safe claiming of
 * pre-existing guest (no-email) passenger records atomically on the server.
 */
export async function POST(request: NextRequest) {
  const ip = getTrustedClientIp(request);
  const limit = checkServerRateLimit({
    key: `auth_complete_reg:${ip}`,
    maxRequests: 10,
    windowMs: 10 * 60_000,
  });

  if (!limit.allowed) {
    return NextResponse.json(
      { ok: false, error: `Demasiados intentos. Esperá ${limit.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  const authRes = await verifyFirebaseBearerToken(request);
  if (!authRes.ok) {
    return NextResponse.json({ ok: false, error: authRes.error }, { status: authRes.status });
  }

  const adminDb = getFirebaseAdminDb();
  if (!adminDb) {
    return NextResponse.json(
      { ok: false, code: "ADMIN_UNAVAILABLE", error: "Servicio de registro no disponible temporalmente." },
      { status: 503 }
    );
  }

  let body: {
    username?: unknown;
    firstName?: unknown;
    lastName?: unknown;
    dni?: unknown;
    phone?: unknown;
  };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: "Solicitud JSON inválida." }, { status: 400 });
  }

  const username = typeof body?.username === "string" ? body.username.trim().slice(0, 50) : "";
  const firstName = typeof body?.firstName === "string" ? body.firstName.trim().slice(0, 60) : "";
  const lastName = typeof body?.lastName === "string" ? body.lastName.trim().slice(0, 60) : "";
  const dni = typeof body?.dni === "string" ? body.dni.trim().slice(0, 24) : "";
  const phone = typeof body?.phone === "string" ? body.phone.trim().slice(0, 32) : "";

  if (!username || !firstName || !lastName || !dni) {
    return NextResponse.json({ ok: false, error: "Todos los campos obligatorios deben completarse." }, { status: 400 });
  }

  const uid = authRes.user.uid;
  const email = authRes.user.email;

  try {
    // 1. Check username uniqueness across all 3 user collections
    const [pSnap, eSnap, aSnap] = await Promise.all([
      adminDb.collection("passengers").where("username", "==", username).limit(3).get(),
      adminDb.collection("employees").where("username", "==", username).limit(3).get(),
      adminDb.collection("admin").where("username", "==", username).limit(3).get(),
    ]);
    const usernameConflict = [...pSnap.docs, ...eSnap.docs, ...aSnap.docs].some((d) => d.id !== uid);
    if (usernameConflict) {
      return NextResponse.json({ ok: false, error: "El nombre de usuario ya está en uso." }, { status: 409 });
    }

    // 2. Check DNI uniqueness against registered accounts (with email) and find guest doc if any
    const dniSnap = await adminDb.collection("passengers").where("dni", "==", dni).limit(10).get();
    const registeredConflict = dniSnap.docs.some((d) => {
      const data = d.data();
      return d.id !== uid && typeof data?.email === "string" && data.email.trim().length > 0;
    });
    if (registeredConflict) {
      return NextResponse.json(
        {
          ok: false,
          error: "Este DNI ya está registrado con una cuenta de correo electrónico. Por favor, iniciá sesión.",
        },
        { status: 409 }
      );
    }

    const existingGuestDoc = dniSnap.docs.find((d) => {
      const data = d.data();
      return d.id !== uid && (!data?.email || String(data.email).trim() === "");
    });

    // 3. Find non-colliding family name (bounded iterations)
    const baseFamilyName = `Familia ${lastName}`.trim();
    let familyName = baseFamilyName;
    for (let suffix = 2; suffix <= 50; suffix++) {
      const fsnap = await adminDb
        .collection("passengers")
        .where("family", "==", familyName)
        .limit(10)
        .get();
      if (fsnap.empty) break;
      const hasConflict = fsnap.docs.some((d) => {
        const data = d.data();
        return data.familyOwner && data.familyOwner !== uid && data.familyOwner !== existingGuestDoc?.id;
      });
      if (!hasConflict) break;
      familyName = `${baseFamilyName} ${suffix}`;
    }

    const existingData = existingGuestDoc?.data() || {};
    const newPassengerData = {
      ...existingData,
      id: uid,
      fullName: `${firstName} ${lastName}`.trim(),
      firstName,
      lastName,
      dni,
      email,
      username,
      phone: phone || (typeof existingData.phone === "string" ? existingData.phone : ""),
      family: (typeof existingData.family === "string" && existingData.family) || familyName,
      familyOwner: uid,
      nationality: (typeof existingData.nationality === "string" && existingData.nationality) || "Argentina",
      tierId: (typeof existingData.tierId === "string" && existingData.tierId) || "adult",
      suspended: false,
    };

    const batch = adminDb.batch();
    batch.set(adminDb.collection("passengers").doc(uid), newPassengerData, { merge: true });
    if (existingGuestDoc) {
      batch.delete(existingGuestDoc.ref);
    }
    await batch.commit();

    return NextResponse.json({
      ok: true,
      passengerId: uid,
      family: newPassengerData.family,
      claimedGuestRecord: Boolean(existingGuestDoc),
    });
  } catch (err) {
    console.error("[api/auth/complete-registration] Error:", err instanceof Error ? err.message : String(err));
    return NextResponse.json(
      { ok: false, error: "No se pudo completar el registro del perfil." },
      { status: 500 }
    );
  }
}
