"use client";

import dynamic from "next/dynamic";

const PwaServiceWorkerRegister = dynamic(
  () =>
    import("@/components/pwa-service-worker-register").then(
      (m) => m.PwaServiceWorkerRegister
    ),
  { ssr: false }
);
const DevTelemetryMonitor = dynamic(
  () =>
    import("@/components/dev-telemetry-monitor").then(
      (m) => m.DevTelemetryMonitor
    ),
  { ssr: false }
);
const FirebaseMessaging = dynamic(
  () =>
    import("@/components/firebase-messaging").then((m) => m.FirebaseMessaging),
  { ssr: false }
);
const PageTracker = dynamic(
  () => import("@/components/page-tracker").then((m) => m.PageTracker),
  { ssr: false }
);
const CustomScrollbar = dynamic(
  () => import("@/components/custom-scrollbar").then((m) => m.CustomScrollbar),
  { ssr: false }
);
const FixedActionButtons = dynamic(
  () =>
    import("@/components/fixed-action-buttons").then(
      (m) => m.FixedActionButtons
    ),
  { ssr: false }
);
const NotificationPermission = dynamic(
  () =>
    import("@/components/notification-permission").then(
      (m) => m.NotificationPermission
    ),
  { ssr: false }
);
const CookieConsent = dynamic(
  () => import("@/components/cookie-consent").then((m) => m.CookieConsent),
  { ssr: false }
);
const ValiCompanion = dynamic(
  () =>
    import("@/components/client/vali-companion").then((m) => m.ValiCompanion),
  { ssr: false }
);
const PwaWelcomeSplash = dynamic(
  () =>
    import("@/components/pwa-welcome-splash").then((m) => m.PwaWelcomeSplash),
  { ssr: false }
);
const MobileAppShell = dynamic(
  () =>
    import("@/components/mobile/mobile-app-shell").then(
      (m) => m.MobileAppShell
    ),
  { ssr: false }
);

export function RootDeferredWidgets() {
  return (
    <>
      <PwaServiceWorkerRegister />
      <PwaWelcomeSplash />
      <DevTelemetryMonitor />
      <FirebaseMessaging />
      <PageTracker />
      <CustomScrollbar />
      <FixedActionButtons />
      <ValiCompanion />
      <MobileAppShell />
      <NotificationPermission />
      <CookieConsent />
    </>
  );
}
