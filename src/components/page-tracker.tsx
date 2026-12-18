"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { updatePresence, trackPageView } from "@/lib/analytics-service";
import { useAuth } from "@/components/auth/auth-provider";

export function PageTracker() {
  const pathname = usePathname();
  const { user, userRole } = useAuth();
  const lastPath = useRef<string | null>(null);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    const userId = (user as any)?.id;
    const role = userRole || undefined;
    const isNewPath = pathname !== lastPath.current;

    const initialTimer = setTimeout(() => {
      if (isNewPath) {
        lastPath.current = pathname;
        let analyticsAllowed = true;
        if (typeof window !== 'undefined') {
          try {
            const savedConsent = localStorage.getItem('ytl_cookie_consent_v1');
            if (savedConsent) {
              const parsed = JSON.parse(savedConsent);
              if (parsed && parsed.analytics === false) {
                analyticsAllowed = false;
              }
            }
          } catch {}
        }

        if (analyticsAllowed) {
          // Firestore-based tracking (admin panel)
          trackPageView(pathname, userId, role);
          // Firebase Analytics logEvent (appears in Firebase console dashboard)
          if (typeof window !== 'undefined') {
            import('@/lib/firebase').then(({ app, hasValidFirebaseConfig }) => {
              if (!hasValidFirebaseConfig) return;
              import('firebase/analytics').then(({ logEvent, getAnalytics, isSupported }) => {
                isSupported().then(supported => {
                  if (supported && process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID) {
                    try {
                      const analyticsInstance = getAnalytics(app);
                      logEvent(analyticsInstance, 'page_view', {
                        page_path: pathname,
                        page_title: document.title,
                      });
                    } catch {}
                  }
                }).catch(() => {});
              }).catch(() => {});
            }).catch(() => {});
          }
        }
      }

      if (!pathname.startsWith('/admin')) {
        updatePresence(pathname, userId, role);
      }
    }, 1500);

    // Keep presence alive every 3 minutes only when tab is visible (public pages)
    if (intervalRef.current) clearInterval(intervalRef.current);
    if (!pathname.startsWith('/admin')) {
      intervalRef.current = setInterval(() => {
        if (typeof document === 'undefined' || !document.hidden) {
          updatePresence(pathname, userId, role);
        }
      }, 180_000);
    }

    return () => {
      clearTimeout(initialTimer);
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [pathname, (user as any)?.id, userRole]);

  return null;
}
