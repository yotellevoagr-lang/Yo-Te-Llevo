import { NextRequest, NextResponse } from "next/server";
import { getPwaBrandSnapshot } from "@/lib/pwa-brand-server";
import { wmoCodeToSpanish } from "@/lib/chat-utils";

export const runtime = "nodejs";

async function fetchLiveWidgetWeather(cityQuery: string): Promise<{
  tempC: number;
  condition: string;
  tip: string;
} | null> {
  try {
    const cleanCity = cityQuery.split("+")[0].split("/")[0].trim();
    if (!cleanCity) return null;

    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanCity)}&count=3&language=es&format=json`,
      { cache: "no-store", signal: AbortSignal.timeout(3000) }
    );
    if (!geoRes.ok) return null;
    const geoData = await geoRes.json();
    const results: Array<{ latitude: number; longitude: number; country_code?: string }> =
      geoData?.results || [];
    if (results.length === 0) return null;

    const loc =
      results.find((r) => r.country_code === "AR") ||
      results.find((r) => ["BR", "UY", "CL", "PY", "BO", "PE"].includes(r.country_code || "")) ||
      results[0];

    const wxRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,weather_code&timezone=auto`,
      { cache: "no-store", signal: AbortSignal.timeout(3000) }
    );
    if (!wxRes.ok) return null;
    const wx = await wxRes.json();
    const tempRaw = wx?.current?.temperature_2m;
    const code = Number(wx?.current?.weather_code ?? 0);
    if (typeof tempRaw !== "number" || Number.isNaN(tempRaw)) return null;

    const tempC = Math.round(tempRaw);
    const condition = wmoCodeToSpanish(code);
    const tip =
      tempC <= 12
        ? "Vali dice: llevá campera abrigada y bufanda."
        : tempC >= 26
          ? "Vali dice: protector solar, gorra y agua fresca."
          : "Vali dice: clima ideal, llevá abrigo liviano.";

    return { tempC, condition, tip };
  } catch {
    return null;
  }
}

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
    const weather =
      id === "clima-destino"
        ? await fetchLiveWidgetWeather(dep?.destination || "Bariloche")
        : null;

    return NextResponse.json(
      {
        agency: brand.agencyName,
        widgetId: id,
        destination: dep?.destination || "Nuevos destinos disponibles",
        daysLeft: daysLeft ?? 0,
        price: formattedPrice,
        actionUrl:
          id === "clima-destino"
            ? "/tours"
            : dep
              ? `/booking/${dep.id}`
              : "/tours",
        weatherTemp: weather ? `${weather.tempC}°C` : null,
        weatherCondition: weather ? weather.condition : "Consultá el pronóstico",
        valiTip: weather ? weather.tip : "Tocá para ver el clima y los tips de Vali.",
        updatedAt: new Date().toISOString(),
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "public, max-age=300, stale-while-revalidate=900",
        },
      }
    );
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
