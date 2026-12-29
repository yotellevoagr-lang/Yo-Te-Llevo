import { Suspense } from "react";
import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { PrepareTripClient } from "@/components/prepare-trip/prepare-trip-client";

export const metadata: Metadata = {
  title: "Prepará tu Viaje | Checklist Interactiva · YO TE LLEVO",
  description:
    "Checklist interactiva para armar tu valija según el clima, documentación necesaria para viajar en micro y autorización de menores.",
};

export default function PrepareTripPage() {
  return (
    <div className="flex flex-col min-h-screen bg-background">
      <SiteHeader />
      <main className="flex-1">
        <Suspense
          fallback={
            <div className="container max-w-5xl px-4 py-16 text-center text-sm text-muted-foreground">
              Cargando tu checklist de viaje...
            </div>
          }
        >
          <PrepareTripClient />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  );
}
