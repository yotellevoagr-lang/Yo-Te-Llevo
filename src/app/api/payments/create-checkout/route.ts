import { NextResponse } from "next/server";

interface CreateCheckoutBody {
  reservationId?: string;
  tripId?: string;
  destination?: string;
  amount?: number;
  currency?: "ARS" | "USD";
  paxCount?: number;
  payerName?: string;
  payerEmail?: string;
  customPaymentLink?: string;
}

function isSafeHttpsUrl(raw?: string): boolean {
  if (!raw || typeof raw !== "string") return false;
  try {
    const parsed = new URL(raw.trim());
    return parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => null)) as CreateCheckoutBody | null;
    if (!body || typeof body !== "object") {
      return NextResponse.json(
        { ok: false, error: "Cuerpo de solicitud inválido." },
        { status: 400 }
      );
    }

    const reservationId = String(body.reservationId || "").trim();
    const tripId = String(body.tripId || "").trim();
    const destination = String(body.destination || "").trim().slice(0, 120);
    const amount = Number(body.amount);
    const currency = body.currency === "USD" ? "USD" : "ARS";
    const paxCount = Math.max(1, Math.min(50, Math.floor(Number(body.paxCount) || 1)));
    const payerName = String(body.payerName || "").trim().slice(0, 100);
    const payerEmail = String(body.payerEmail || "").trim().slice(0, 120);
    const customPaymentLink = typeof body.customPaymentLink === "string" ? body.customPaymentLink.trim() : "";

    if (!reservationId || !tripId || !destination || !Number.isFinite(amount) || amount <= 0) {
      return NextResponse.json(
        { ok: false, error: "Faltan datos válidos de reserva o monto para iniciar el pago." },
        { status: 400 }
      );
    }

    const mpToken = process.env.MERCADOPAGO_ACCESS_TOKEN?.trim();
    const appUrl =
      process.env.NEXT_PUBLIC_APP_URL?.trim() ||
      process.env.APP_URL?.trim() ||
      "http://localhost:3000";

    // 1. Primary path: Mercado Pago Checkout Pro Preference (server-side secret token)
    if (mpToken) {
      const preferencePayload = {
        items: [
          {
            id: tripId,
            title: `Reserva YO TE LLEVO - ${destination} (${paxCount} pax)`,
            quantity: 1,
            currency_id: currency,
            unit_price: Math.round(amount * 100) / 100,
          },
        ],
        payer: {
          name: payerName || undefined,
          email: payerEmail || undefined,
        },
        external_reference: reservationId,
        back_urls: {
          success: `${appUrl}/booking/confirmation?payment=success&ref=${encodeURIComponent(reservationId)}`,
          pending: `${appUrl}/booking/confirmation?payment=pending&ref=${encodeURIComponent(reservationId)}`,
          failure: `${appUrl}/booking/confirmation?payment=failure&ref=${encodeURIComponent(reservationId)}`,
        },
        auto_return: "approved",
      };

      const mpRes = await fetch("https://api.mercadopago.com/checkout/preferences", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${mpToken}`,
        },
        body: JSON.stringify(preferencePayload),
      });

      const mpData = await mpRes.json().catch(() => ({}));
      if (mpRes.ok && (mpData.init_point || mpData.sandbox_init_point)) {
        return NextResponse.json({
          ok: true,
          provider: "mercadopago",
          checkoutUrl: mpData.init_point || mpData.sandbox_init_point,
          preferenceId: mpData.id,
        });
      }

      // Fall through to trip-level HTTPS payment link if MP rejected credentials
      if (isSafeHttpsUrl(customPaymentLink)) {
        return NextResponse.json({
          ok: true,
          provider: "custom_link",
          checkoutUrl: customPaymentLink,
        });
      }

      return NextResponse.json(
        {
          ok: false,
          error:
            "Mercado Pago no pudo crear la orden en este momento. Podés finalizar tu reserva por WhatsApp.",
        },
        { status: 502 }
      );
    }

    // 2. Fallback path: Per-trip validated HTTPS payment link (e.g., Mercado Pago Link / Mobbex / Modo)
    if (isSafeHttpsUrl(customPaymentLink)) {
      return NextResponse.json({
        ok: true,
        provider: "custom_link",
        checkoutUrl: customPaymentLink,
      });
    }

    return NextResponse.json(
      {
        ok: false,
        error:
          "La pasarela de pago online aún no tiene credenciales (MERCADOPAGO_ACCESS_TOKEN) ni un enlace de pago cargado en este viaje. Podés reservar por WhatsApp sin problemas.",
      },
      { status: 503 }
    );
  } catch {
    return NextResponse.json(
      { ok: false, error: "Error interno al iniciar el pago online." },
      { status: 500 }
    );
  }
}
