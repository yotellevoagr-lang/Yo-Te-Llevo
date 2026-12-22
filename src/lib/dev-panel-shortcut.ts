export interface ShortcutKeyEventLike {
  ctrlKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  metaKey?: boolean;
  code?: string;
  key?: string;
}

/**
 * Matches ONLY Ctrl + Alt + Shift + B simultaneously.
 * Works regardless of CapsLock or international keyboard layout (uses physical KeyB or letter 'b').
 */
export function isSecretDevShortcut(e: ShortcutKeyEventLike): boolean {
  if (!e.ctrlKey || !e.altKey || !e.shiftKey || Boolean(e.metaKey)) {
    return false;
  }
  const codeMatch = e.code === "KeyB";
  const keyMatch = typeof e.key === "string" && e.key.toLowerCase() === "b";
  return codeMatch || keyMatch;
}

/**
 * Ephemeral in-memory Bearer token holder for the secret developer panel.
 * Deliberately NEVER persisted to localStorage or sessionStorage:
 * - Persists across Next.js SPA transitions (/admin/dashboard/settings -> /dev/panel)
 * - Immediately vanishes on page reload, browser close, or explicit exit.
 */
let activeDevBearerToken: string | null = null;
let activeDevTokenExpiresAt = 0;

export function setInMemoryDevSession(token: string, expiresAt: number): void {
  activeDevBearerToken = token;
  activeDevTokenExpiresAt = expiresAt;
}

export function getInMemoryDevSession(): { token: string; expiresAt: number } | null {
  if (!activeDevBearerToken) return null;
  if (activeDevTokenExpiresAt > 0 && Date.now() >= activeDevTokenExpiresAt) {
    activeDevBearerToken = null;
    activeDevTokenExpiresAt = 0;
    return null;
  }
  return { token: activeDevBearerToken, expiresAt: activeDevTokenExpiresAt };
}

export function clearInMemoryDevSession(): void {
  activeDevBearerToken = null;
  activeDevTokenExpiresAt = 0;
}
