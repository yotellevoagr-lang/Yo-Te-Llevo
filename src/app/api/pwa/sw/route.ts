import { readFile } from "fs/promises";
import path from "path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";

const FALLBACK_SW = `
const CACHE_NAME = 'ytl-pwa-fallback-v1';
self.addEventListener('install', (event) => {
  self.skipWaiting();
});
self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request).catch(() => caches.match('/'))
    );
  }
});
`.trim();

export async function GET() {
  let script = FALLBACK_SW;
  try {
    const swPath = path.join(process.cwd(), "public", "sw.js");
    script = await readFile(swPath, "utf-8");
  } catch {
    // Fallback minimal SW keeps PWA installability valid even in standalone builds
  }

  return new NextResponse(script, {
    status: 200,
    headers: {
      "Content-Type": "application/javascript; charset=utf-8",
      "Cache-Control": "no-cache, no-store, must-revalidate",
      "Service-Worker-Allowed": "/",
    },
  });
}
