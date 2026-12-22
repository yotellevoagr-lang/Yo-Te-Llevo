"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Shield } from "lucide-react";
import {
  clearInMemoryDevSession,
  getInMemoryDevSession,
} from "@/lib/dev-panel-shortcut";

export default function DevLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    let active = true;
    const verifyAccess = async () => {
      const session = getInMemoryDevSession();
      if (!session?.token) {
        router.replace("/admin/dashboard/settings");
        return;
      }

      try {
        const res = await fetch("/api/dev-panel/auth", {
          method: "GET",
          headers: { "X-Dev-Session": session.token },
          cache: "no-store",
        });
        if (!active) return;
        if (res.ok) {
          setAuthorized(true);
        } else {
          clearInMemoryDevSession();
          router.replace("/admin/dashboard/settings");
        }
      } catch {
        if (!active) return;
        clearInMemoryDevSession();
        router.replace("/admin/dashboard/settings");
      }
    };

    verifyAccess();
    return () => {
      active = false;
    };
  }, [router]);

  if (!authorized) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen gap-4 bg-background text-foreground">
        <Shield className="w-8 h-8 text-primary animate-pulse" />
        <p className="text-muted-foreground text-xs">Verificando sesión de programador...</p>
      </div>
    );
  }

  return <div className="min-h-screen bg-background text-foreground">{children}</div>;
}
