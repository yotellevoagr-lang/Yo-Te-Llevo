import { NextRequest, NextResponse } from "next/server";
import { subscribeLiveHub } from "@/lib/tombola-live-hub";
import { getTrustedClientIp } from "@/lib/server-rate-limit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_GLOBAL_SSE_CONNECTIONS = 250;
const MAX_PER_IP_SSE_CONNECTIONS = 6;

const globalSseTracker = globalThis as typeof globalThis & {
  __tombolaSseCounts?: { total: number; perIp: Map<string, number> };
};

const sseTracker = (globalSseTracker.__tombolaSseCounts ??= {
  total: 0,
  perIp: new Map<string, number>(),
});

export async function GET(request: NextRequest) {
  const clientIp = getTrustedClientIp(request);
  const currentForIp = sseTracker.perIp.get(clientIp) ?? 0;

  if (
    sseTracker.total >= MAX_GLOBAL_SSE_CONNECTIONS ||
    currentForIp >= MAX_PER_IP_SSE_CONNECTIONS
  ) {
    return NextResponse.json(
      { error: "Demasiadas conexiones simultáneas al vivo. Intentá nuevamente en un momento." },
      { status: 429, headers: { "Cache-Control": "no-store" } }
    );
  }

  sseTracker.total += 1;
  sseTracker.perIp.set(clientIp, currentForIp + 1);

  const roleParam = request.nextUrl.searchParams.get("role");
  const role = roleParam === "director" ? "director" : "viewer";

  const encoder = new TextEncoder();
  let cleanupFn: (() => void) | null = null;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;

      const sendEvent = (eventName: string, data: unknown) => {
        if (closed) return;
        try {
          const chunk = `event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`;
          controller.enqueue(encoder.encode(chunk));
        } catch {
          cleanup();
        }
      };

      const unsubscribe = subscribeLiveHub(role, sendEvent);

      const heartbeat = setInterval(() => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`: keepalive ${Date.now()}\n\n`));
        } catch {
          cleanup();
        }
      }, 20_000);

      const cleanup = () => {
        if (closed) return;
        closed = true;
        clearInterval(heartbeat);
        unsubscribe();
        sseTracker.total = Math.max(0, sseTracker.total - 1);
        const remaining = (sseTracker.perIp.get(clientIp) ?? 1) - 1;
        if (remaining <= 0) {
          sseTracker.perIp.delete(clientIp);
        } else {
          sseTracker.perIp.set(clientIp, remaining);
        }
        try {
          controller.close();
        } catch {
          // Ignore already closed controller
        }
      };

      cleanupFn = cleanup;
      request.signal.addEventListener("abort", cleanup);
    },
    cancel() {
      cleanupFn?.();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
