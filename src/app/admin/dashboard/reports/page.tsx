"use client";

import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";

const ReportsWorkspace = dynamic(
  () => import("@/components/admin/reports-workspace").then((m) => m.ReportsWorkspace),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center py-20 text-muted-foreground gap-2">
        <Loader2 className="h-5 w-5 animate-spin" />
        <span className="text-sm">Cargando reportes...</span>
      </div>
    ),
  }
);

export default function ReportsPage() {
  return <ReportsWorkspace />;
}