"use client";

import { useEffect } from "react";
import { ensurePwaServiceWorkerRegistered } from "@/lib/pwa-sw-client";

export function PwaServiceWorkerRegister() {
  useEffect(() => {
    void ensurePwaServiceWorkerRegistered();
  }, []);

  return null;
}
