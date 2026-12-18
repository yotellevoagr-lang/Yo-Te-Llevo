"use client";

import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";

const VotesWorkspace = dynamic(
  () => import("@/components/admin/votes-workspace").then((m) => m.VotesWorkspace),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center py-20 text-sm text-muted-foreground">
        <Loader2 className="w-5 h-5 animate-spin mr-2.5 text-primary" />
        Cargando panel de Votos por Zona...
      </div>
    ),
  }
);

export default function VotesPage() {
  return <VotesWorkspace />;
}
