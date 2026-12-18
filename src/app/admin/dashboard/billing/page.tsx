"use client";

import dynamic from "next/dynamic";
import { Loader2 } from "lucide-react";

const BillingWorkspace = dynamic(
    () => import("@/components/admin/billing-workspace").then((m) => m.BillingWorkspace),
    {
        ssr: false,
        loading: () => (
            <div className="flex items-center justify-center py-20 text-muted-foreground gap-2">
                <Loader2 className="h-5 w-5 animate-spin" />
                <span className="text-sm">Cargando facturación...</span>
            </div>
        ),
    }
);

export default function BillingPage() {
    return <BillingWorkspace />;
}
