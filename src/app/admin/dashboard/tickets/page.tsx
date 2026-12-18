"use client";

import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";

const TicketsWorkspace = dynamic(
  () => import("@/components/admin/tickets-workspace").then((m) => m.TicketsWorkspace),
  {
    ssr: false,
    loading: () => (
      <div className="flex items-center justify-center py-20 text-muted-foreground gap-2">
        <Loader2 className="h-5 w-5 animate-spin" />
        <span className="text-sm">Cargando tickets y embarque...</span>
      </div>
    ),
  }
);

export default function TicketsAdminPage() {
  return <TicketsWorkspace role="admin" />;
}
