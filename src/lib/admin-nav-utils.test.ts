import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_FEATURE_VISIBILITY,
  resolveFeatureVisibility,
  filterAdminNavItems,
  togglePinnedHref,
  resolvePinnedItems,
  toggleCollapsedGroup,
  isAdminGroupCollapsed,
  type SearchableAdminNavItem,
} from './admin-nav-utils';

const SAMPLE_ITEMS: SearchableAdminNavItem[] = [
  { href: '/admin/dashboard', label: 'Panel Principal', group: 'operacion', keywords: ['inicio', 'resumen'] },
  { href: '/admin/dashboard/billing', label: 'Facturación ARCA', group: 'finanzas', keywords: ['afip', 'comprobantes', 'facturas'] },
  { href: '/admin/dashboard/community', label: 'Comunidad', group: 'clientes', keywords: ['posts', 'publicaciones', 'novedades'] },
  { href: '/admin/dashboard/benefits', label: 'Beneficios', group: 'clientes', keywords: ['cupones', 'descuentos', 'promociones'] },
];

describe('admin-nav-utils', () => {
  it('filters nav items accent-insensitively across labels and keywords', () => {
    const byAccent = filterAdminNavItems(SAMPLE_ITEMS, 'facturacion');
    assert.deepEqual(byAccent.map((i) => i.href), ['/admin/dashboard/billing']);

    const byKeyword = filterAdminNavItems(SAMPLE_ITEMS, 'cupones');
    assert.deepEqual(byKeyword.map((i) => i.href), ['/admin/dashboard/benefits']);

    const byMultiToken = filterAdminNavItems(SAMPLE_ITEMS, 'afip arca');
    assert.deepEqual(byMultiToken.map((i) => i.href), ['/admin/dashboard/billing']);

    const emptyQuery = filterAdminNavItems(SAMPLE_ITEMS, '   ');
    assert.equal(emptyQuery.length, SAMPLE_ITEMS.length);
  });

  it('pins and unpins routes while respecting max pin cap and preserving pin order', () => {
    let pinned: string[] = [];
    pinned = togglePinnedHref(pinned, '/admin/dashboard/benefits', 2);
    pinned = togglePinnedHref(pinned, '/admin/dashboard/community', 2);
    assert.deepEqual(pinned, ['/admin/dashboard/benefits', '/admin/dashboard/community']);

    const resolved = resolvePinnedItems(SAMPLE_ITEMS, pinned);
    assert.deepEqual(resolved.map((r) => r.href), ['/admin/dashboard/benefits', '/admin/dashboard/community']);

    // Adding third evicts oldest when max=2
    pinned = togglePinnedHref(pinned, '/admin/dashboard/billing', 2);
    assert.deepEqual(pinned, ['/admin/dashboard/community', '/admin/dashboard/billing']);

    // Toggling an already pinned route unpins it
    pinned = togglePinnedHref(pinned, '/admin/dashboard/community', 2);
    assert.deepEqual(pinned, ['/admin/dashboard/billing']);
  });

  it('toggles collapsed nav groups cleanly and allows active groups to stay collapsed', () => {
    const initial: Record<string, boolean> = {};
    const step1 = toggleCollapsedGroup(initial, 'operacion');
    assert.equal(step1.operacion, true);
    // Even if 'operacion' holds the current route, it MUST report collapsed when toggled closed
    assert.equal(isAdminGroupCollapsed(step1, 'operacion', false), true);
    // Searching temporarily expands all groups so matches are visible
    assert.equal(isAdminGroupCollapsed(step1, 'operacion', true), false);

    const step2 = toggleCollapsedGroup(step1, 'operacion');
    assert.equal(step2.operacion, false);
    assert.equal(isAdminGroupCollapsed(step2, 'operacion', false), false);
  });

  it('resolves feature visibility with clean defaults and partial overrides', () => {
    assert.deepEqual(resolveFeatureVisibility(undefined), DEFAULT_FEATURE_VISIBILITY);
    assert.deepEqual(resolveFeatureVisibility({ communityClients: false, benefitsEmployees: false }), {
      communityClients: false,
      communityEmployees: true,
      benefitsClients: true,
      benefitsEmployees: false,
      rafflesClients: true,
      rafflesEmployees: true,
    });
  });
});
