"use client";

import type React from "react";

export type SectionPageLoader = () => Promise<{ default: React.ComponentType<any> }>;

/**
 * Complete registry of Admin dashboard client pages for seamless offline navigation.
 * Core operational sections are listed first so they preload immediately.
 */
export const ADMIN_OFFLINE_SECTION_LOADERS: Record<string, SectionPageLoader> = {
  "/admin/dashboard": () => import("@/app/admin/dashboard/page"),
  "/admin/dashboard/reservations": () => import("@/app/admin/dashboard/reservations/page"),
  "/admin/dashboard/trips": () => import("@/app/admin/dashboard/trips/page"),
  "/admin/dashboard/passengers": () => import("@/app/admin/dashboard/passengers/page"),
  "/admin/dashboard/tickets": () => import("@/app/admin/dashboard/tickets/page"),
  "/admin/dashboard/receipts": () => import("@/app/admin/dashboard/receipts/page"),
  "/admin/dashboard/sellers": () => import("@/app/admin/dashboard/sellers/page"),
  "/admin/dashboard/employees": () => import("@/app/admin/dashboard/employees/page"),
  "/admin/dashboard/calendar": () => import("@/app/admin/dashboard/calendar/page"),
  "/admin/dashboard/reports": () => import("@/app/admin/dashboard/reports/page"),
  "/admin/dashboard/flyers": () => import("@/app/admin/dashboard/flyers/page"),
  "/admin/dashboard/settings": () => import("@/app/admin/dashboard/settings/page"),
  "/admin/dashboard/billing": () => import("@/app/admin/dashboard/billing/page"),
  "/admin/dashboard/raffles": () => import("@/app/admin/dashboard/raffles/page"),
  "/admin/dashboard/benefits": () => import("@/app/admin/dashboard/benefits/page"),
  "/admin/dashboard/community": () => import("@/app/admin/dashboard/community/page"),
  "/admin/dashboard/votes": () => import("@/app/admin/dashboard/votes/page"),
  "/admin/dashboard/weather": () => import("@/app/admin/dashboard/weather/page"),
  "/admin/dashboard/whatsapp": () => import("@/app/admin/dashboard/whatsapp/page"),
  "/admin/dashboard/chatbot": () => import("@/app/admin/dashboard/chatbot/page"),
  "/admin/dashboard/analytics": () => import("@/app/admin/dashboard/analytics/page"),
};
