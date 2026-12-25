"use client";

import { useEffect, useRef } from "react";
import { CornerDownRight } from "lucide-react";
import { useSidebar } from "@/components/ui/sidebar";
import type { SearchableSectionShortcut } from "@/lib/admin-nav-utils";

export interface SidebarControllerHandle {
  openSidebar: () => void;
  closeSidebar: () => void;
}

/**
 * Bridges `useSidebar()` context with the dashboard layout so:
 * 1. Entering any section or clicking any search result automatically hides the sidebar
 *    on both desktop and mobile.
 * 2. Pressing Ctrl+K / Cmd+K opens the sidebar first (if hidden) and focuses the quick search input.
 */
export function SidebarAutoHideBridge({
  effectivePathname,
  controllerRef,
  searchInputRef,
}: {
  effectivePathname: string;
  controllerRef: React.MutableRefObject<SidebarControllerHandle | null>;
  searchInputRef: React.RefObject<HTMLInputElement | null>;
}) {
  const { setOpen, setOpenMobile, isMobile } = useSidebar();
  const prevPathRef = useRef<string>(effectivePathname);

  useEffect(() => {
    controllerRef.current = {
      openSidebar: () => {
        if (isMobile) {
          setOpenMobile(true);
        } else {
          setOpen(true);
        }
      },
      closeSidebar: () => {
        setOpenMobile(false);
        setOpen(false);
      },
    };
  }, [controllerRef, isMobile, setOpen, setOpenMobile]);

  // Auto-hide sidebar whenever the active route changes
  useEffect(() => {
    if (prevPathRef.current !== effectivePathname) {
      prevPathRef.current = effectivePathname;
      setOpenMobile(false);
      setOpen(false);
    }
  }, [effectivePathname, setOpen, setOpenMobile]);

  // Global Ctrl+K / Cmd+K opens the sidebar if collapsed and focuses the search bar
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (isMobile) {
          setOpenMobile(true);
        } else {
          setOpen(true);
        }
        window.setTimeout(() => {
          searchInputRef.current?.focus();
          searchInputRef.current?.select();
        }, 80);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isMobile, setOpen, setOpenMobile, searchInputRef]);

  return null;
}

export function SidebarShortcutSearchList({
  shortcuts,
  onSelectShortcut,
}: {
  shortcuts: SearchableSectionShortcut[];
  onSelectShortcut: (shortcut: SearchableSectionShortcut) => void;
}) {
  if (shortcuts.length === 0) return null;

  return (
    <div className="space-y-1 pt-2">
      <p className="px-2 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        Dentro de las secciones ({shortcuts.length})
      </p>
      <div className="space-y-0.5">
        {shortcuts.map((shortcut) => (
          <button
            key={shortcut.id}
            type="button"
            onClick={() => onSelectShortcut(shortcut)}
            className="w-full flex items-start gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sidebar-ring"
          >
            <CornerDownRight className="h-3.5 w-3.5 mt-0.5 shrink-0 text-primary/80" />
            <div className="min-w-0 flex-1">
              <p className="text-[12.5px] font-medium leading-tight truncate text-foreground">
                {shortcut.title}
              </p>
              <p className="text-[11px] text-muted-foreground leading-tight truncate mt-0.5">
                <span className="font-medium text-foreground/75">{shortcut.sectionLabel}</span>
                {shortcut.description ? ` · ${shortcut.description}` : ""}
              </p>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
