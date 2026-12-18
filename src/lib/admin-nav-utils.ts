export interface FeatureVisibilityConfig {
  communityClients: boolean;
  communityEmployees: boolean;
  benefitsClients: boolean;
  benefitsEmployees: boolean;
  rafflesClients: boolean;
  rafflesEmployees: boolean;
}

export const DEFAULT_FEATURE_VISIBILITY: FeatureVisibilityConfig = {
  communityClients: true,
  communityEmployees: true,
  benefitsClients: true,
  benefitsEmployees: true,
  rafflesClients: true,
  rafflesEmployees: true,
};

export function resolveFeatureVisibility(
  raw?: Partial<FeatureVisibilityConfig> | null
): FeatureVisibilityConfig {
  return {
    communityClients: raw?.communityClients ?? DEFAULT_FEATURE_VISIBILITY.communityClients,
    communityEmployees: raw?.communityEmployees ?? DEFAULT_FEATURE_VISIBILITY.communityEmployees,
    benefitsClients: raw?.benefitsClients ?? DEFAULT_FEATURE_VISIBILITY.benefitsClients,
    benefitsEmployees: raw?.benefitsEmployees ?? DEFAULT_FEATURE_VISIBILITY.benefitsEmployees,
    rafflesClients: raw?.rafflesClients ?? DEFAULT_FEATURE_VISIBILITY.rafflesClients,
    rafflesEmployees: raw?.rafflesEmployees ?? DEFAULT_FEATURE_VISIBILITY.rafflesEmployees,
  };
}

export type AdminNavGroupId = 'operacion' | 'finanzas' | 'clientes' | 'sistema';

export interface AdminNavGroupMeta {
  id: AdminNavGroupId;
  label: string;
}

export const ADMIN_NAV_GROUPS: AdminNavGroupMeta[] = [
  { id: 'operacion', label: 'Operación diaria' },
  { id: 'finanzas', label: 'Finanzas y Ventas' },
  { id: 'clientes', label: 'Clientes y Marketing' },
  { id: 'sistema', label: 'Equipo y Sistema' },
];

export interface SearchableAdminNavItem {
  href: string;
  label: string;
  group: AdminNavGroupId;
  keywords?: string[];
}

export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function filterAdminNavItems<T extends SearchableAdminNavItem>(
  items: T[],
  query: string
): T[] {
  const q = normalizeSearchText(query);
  if (!q) return items;

  const tokens = q.split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    const haystack = normalizeSearchText(
      [item.label, item.href, ...(item.keywords || [])].join(' ')
    );
    return tokens.every((token) => haystack.includes(token));
  });
}

export function togglePinnedHref(
  pinned: string[],
  href: string,
  maxPinned = 6
): string[] {
  if (pinned.includes(href)) {
    return pinned.filter((h) => h !== href);
  }
  const next = [...pinned, href];
  return next.slice(-maxPinned);
}

export function resolvePinnedItems<T extends { href: string }>(
  items: T[],
  pinnedHrefs: string[]
): T[] {
  const byHref = new Map(items.map((item) => [item.href, item]));
  const result: T[] = [];
  for (const href of pinnedHrefs) {
    const found = byHref.get(href);
    if (found) result.push(found);
  }
  return result;
}

export function toggleCollapsedGroup(
  collapsed: Record<string, boolean>,
  groupId: AdminNavGroupId
): Record<string, boolean> {
  return {
    ...collapsed,
    [groupId]: !collapsed[groupId],
  };
}

export function isAdminGroupCollapsed(
  collapsed: Record<string, boolean>,
  groupId: AdminNavGroupId,
  isSearching = false
): boolean {
  if (isSearching) return false;
  return Boolean(collapsed[groupId]);
}
