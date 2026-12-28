import { NextResponse } from "next/server";
import { getPwaBrandSnapshot } from "@/lib/pwa-brand-server";

export const runtime = "nodejs";

export async function GET() {
  const brand = await getPwaBrandSnapshot();
  const v = encodeURIComponent(brand.logoVersion);

  const iconUrl = (size: number, maskable = false) =>
    `/api/pwa/icon?size=${size}${maskable ? "&maskable=1" : ""}&v=${v}`;

  const manifest = {
    id: "/",
    name: "YO TE LLEVO - Agencia de Viajes",
    short_name: "YO TE LLEVO",
    description:
      "Tu próxima aventura comienza aquí. Explorá destinos, clima en vivo, cuotas y tus viajes con Vali.",
    start_url: "/?source=pwa",
    scope: "/",
    display: "standalone",
    display_override: ["window-controls-overlay", "standalone", "minimal-ui"],
    orientation: "any",
    background_color: "#FAF5F0",
    theme_color: "#E95289",
    lang: "es",
    dir: "ltr",
    categories: ["travel", "tourism", "lifestyle"],
    prefer_related_applications: false,
    related_applications: [
      {
        platform: "webapp",
        url: "https://yotellevo.cc/api/pwa/manifest",
      },
      {
        platform: "play",
        id: "cc.yotellevo.app",
      },
    ],
    launch_handler: {
      client_mode: "navigate-existing",
    },
    icons: [
      { src: iconUrl(72), sizes: "72x72", type: "image/png", purpose: "any" },
      { src: iconUrl(96), sizes: "96x96", type: "image/png", purpose: "any" },
      { src: iconUrl(128), sizes: "128x128", type: "image/png", purpose: "any" },
      { src: iconUrl(144), sizes: "144x144", type: "image/png", purpose: "any" },
      { src: iconUrl(152), sizes: "152x152", type: "image/png", purpose: "any" },
      { src: iconUrl(192), sizes: "192x192", type: "image/png", purpose: "any" },
      { src: iconUrl(384), sizes: "384x384", type: "image/png", purpose: "any" },
      { src: iconUrl(512), sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: iconUrl(192, true),
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: iconUrl(512, true),
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    // OS Long-Press App Icon Shortcuts (Android launcher long-press menu + draggable home shortcuts)
    shortcuts: [
      {
        name: "Próxima Salida",
        short_name: "Próx. Salida",
        description: "Abrí la cuenta regresiva en vivo de la próxima salida",
        url: "/tours",
        icons: [{ src: iconUrl(96), sizes: "96x96", type: "image/png" }],
      },
      {
        name: "Clima en Vivo",
        short_name: "Clima Viaje",
        description: "Consultá el clima del destino y el tip de Vali",
        url: "/?widget=weather",
        icons: [{ src: iconUrl(96), sizes: "96x96", type: "image/png" }],
      },
      {
        name: "Cotizar Cuotas",
        short_name: "Cuotas",
        description: "Calculá seña y cuotas al instante con Vali",
        url: "/?widget=quote",
        icons: [{ src: iconUrl(96), sizes: "96x96", type: "image/png" }],
      },
      {
        name: "Mi Pase QR y Viajes",
        short_name: "Mi Viaje",
        description: "Accedé directo a tus reservas y pase de embarque",
        url: "/profile/my-trips",
        icons: [{ src: iconUrl(96), sizes: "96x96", type: "image/png" }],
      },
    ],
    // W3C PWA Widgets specification (Windows 11 / Edge Widgets Board & future mobile PWA widget hosts)
    widgets: [
      {
        name: "Próxima Salida · Yo Te Llevo",
        short_name: "Próx. Salida",
        description:
          "Cuenta regresiva en vivo hacia la próxima salida grupal de Yo Te Llevo.",
        tag: "proxima-salida",
        ms_ac_template: "/api/pwa/widgets/proxima-salida",
        data: "/api/pwa/widgets/proxima-salida?mode=data",
        type: "application/json",
        screenshots: [
          {
            src: iconUrl(512),
            sizes: "512x512",
            label: "Widget de Próxima Salida",
          },
        ],
        icons: [{ src: iconUrl(96), sizes: "96x96", type: "image/png" }],
        update: 3600,
      },
      {
        name: "Clima y Vali Express",
        short_name: "Clima Vali",
        description:
          "Consultá el clima de nuestros destinos y calculá tu próxima seña.",
        tag: "clima-destino",
        ms_ac_template: "/api/pwa/widgets/clima-destino",
        data: "/api/pwa/widgets/clima-destino?mode=data",
        type: "application/json",
        screenshots: [
          {
            src: iconUrl(512),
            sizes: "512x512",
            label: "Widget de Clima en Vivo",
          },
        ],
        icons: [{ src: iconUrl(96), sizes: "96x96", type: "image/png" }],
        update: 3600,
      },
    ],
  };

  return NextResponse.json(manifest, {
    status: 200,
    headers: {
      "Content-Type": "application/manifest+json; charset=utf-8",
      "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
    },
  });
}
