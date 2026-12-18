"use client";

import type React from "react";

export type SectionPageLoader = () => Promise<{ default: React.ComponentType<any> }>;

/**
 * Complete registry of Employee dashboard client pages for Admin-authorized Company PCs.
 */
export const EMPLOYEE_OFFLINE_SECTION_LOADERS: Record<string, SectionPageLoader> = {
  "/employee/dashboard": () => import("@/app/employee/dashboard/page"),
  "/employee/dashboard/reservations": () => import("@/app/employee/dashboard/reservations/page"),
  "/employee/dashboard/trips": () => import("@/app/employee/dashboard/trips/page"),
  "/employee/dashboard/passengers": () => import("@/app/employee/dashboard/passengers/page"),
  "/employee/dashboard/tickets": () => import("@/app/employee/dashboard/tickets/page"),
  "/employee/dashboard/receipts": () => import("@/app/employee/dashboard/receipts/page"),
  "/employee/dashboard/flyers": () => import("@/app/employee/dashboard/flyers/page"),
  "/employee/dashboard/settings": () => import("@/app/employee/dashboard/settings/page"),
  "/employee/dashboard/community": () => import("@/app/employee/dashboard/community/page"),
  "/employee/dashboard/benefits": () => import("@/app/employee/dashboard/benefits/page"),
  "/employee/dashboard/raffles": () => import("@/app/employee/dashboard/raffles/page"),
};
