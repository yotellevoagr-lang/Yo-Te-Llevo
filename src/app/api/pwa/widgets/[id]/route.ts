import { NextRequest, NextResponse } from "next/server";
import { getPwaBrandSnapshot } from "@/lib/pwa-brand-server";

export const runtime = "nodejs";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const mode = new URL(request.url).searchParams.get("mode") || "template";
  const brand = await getPwaBrandSnapshot();

  const dep = brand.nextDeparture;
  const daysLeft = dep
    ? Math.max(
        0,
        Math.floor((new Date(dep.dateIso).getTime() - Date.now()) / 86_400_000)
      )
    : null;
  const formattedPrice = dep
    ? `$${Math.round(dep.price).toLocaleString("es-AR")} ${dep.currency}`
    : "Consultá salidas";

  if (mode === "data") {
    return NextResponse.json({
      agency: brand.agencyName,
      widgetId: id,
      destination: dep?.destination || "Nuevos destinos disponibles",
      daysLeft: daysLeft ?? 0,
      price: formattedPrice,
      actionUrl: dep ? `/booking/${dep.id}` : "/tours",
      updatedAt: new Date().toISOString(),
    });
  }

  // W3C / Adaptive Card v1.5 JSON template for PWA Widgets hosts
  const isWeather = id === "clima-destino";
  const card = {
    type: "AdaptiveCard",
    version: "1.5",
    body: [
      {
        type: "TextBlock",
        text: isWeather
          ? "YO TE LLEVO · Clima & Vali"
          : "YO TE LLEVO · Próxima Salida",
        weight: "Bolder",
        size: "Small",
        color: "Accent",
      },
      {
        type: "TextBlock",
        text: dep ? dep.destination : "Explorá nuestros próximos viajes",
        weight: "Bolder",
        size: "Large",
        wrap: true,
      },
      {
        type: "TextBlock",
        text: isWeather
          ? "Tocá para ver el clima en vivo y los consejos de valija de Vali."
          : dep
            ? `Faltan ${daysLeft} días · Desde ${formattedPrice}`
            : "Consultá fechas, señas y cuotas con Vali.",
        isSubtle: true,
        wrap: true,
      },
    ],
    actions: [
      {
        type: "Action.OpenUrl",
        title: isWeather ? "Abrir Clima en Vivo" : "Ver salida",
        url: isWeather ? "/?widget=weather" : "/?widget=countdown",
      },
    ],
  };

  return NextResponse.json(card, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
