import type { Metadata } from "next";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { DownloadPageClient } from "@/components/download/download-page-client";

export const metadata: Metadata = {
  title: "Descargar App | YO TE LLEVO",
  description:
    "Instalá la app de YO TE LLEVO en tu celular o PC. Elegí entre la versión rápida PWA (1 toque) o la app completa TWA / Escritorio con widgets nativos.",
};

export default function DownloadPage() {
  return (
    <div className="flex flex-col min-h-screen bg-background">
      <SiteHeader />
      <main className="flex-1">
        <DownloadPageClient />
      </main>
      <SiteFooter />
    </div>
  );
}
