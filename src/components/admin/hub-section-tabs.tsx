"use client";

import Link from "next/link";
import { cn } from "@/lib/utils";
import type { AdminModuleVisibilityConfig } from "@/lib/types";
import { getHubForPathname } from "@/lib/agency-operations-utils";

interface HubSectionTabsProps {
  pathname: string;
  visibility: Required<AdminModuleVisibilityConfig>;
  onNavigate?: (href: string) => void;
}

export function HubSectionTabs({
  pathname,
  visibility,
  onNavigate,
}: HubSectionTabsProps) {
  if (!visibility.simplifiedNav) return null;
  const match = getHubForPathname(pathname, visibility);
  if (!match || match.tabs.length <= 1) return null;

  return (
    <div className="border-b border-border bg-card/95 px-4 sm:px-6">
      <div className="flex items-center gap-3 overflow-x-auto no-scrollbar">
        <span className="hidden md:inline-block text-[11px] font-semibold text-muted-foreground whitespace-nowrap shrink-0 pr-3 border-r border-border">
          {match.hub.label}
        </span>
        <nav
          aria-label={match.hub.label}
          className="flex items-center gap-1 -mb-px"
        >
          {match.tabs.map((tab) => {
            const isActive =
              pathname === tab.href || pathname.startsWith(`${tab.href}/`);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                onClick={(e) => {
                  if (onNavigate && typeof navigator !== "undefined" && !navigator.onLine) {
                    e.preventDefault();
                    onNavigate(tab.href);
                  }
                }}
                className={cn(
                  "px-3 py-2.5 text-xs sm:text-sm font-medium border-b-2 whitespace-nowrap shrink-0 transition-colors",
                  isActive
                    ? "border-primary text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground hover:border-border"
                )}
              >
                {tab.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
