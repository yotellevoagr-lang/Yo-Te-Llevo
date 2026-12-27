import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeFallbackCarouselImages,
  resolveHeroCarouselSlides,
  moveCarouselSlide,
} from './carousel-utils';
import { resolveBenefitDesign } from './community-benefits-utils';
import {
  buildSampleArcaInvoice,
  getVoucherVisualIdentity,
  hexToRgb,
  mixRgbWithWhite,
  resolveInvoiceDesignSpec,
} from './arca-invoice-design';

describe('carousel-utils (fallback hero slideshow)', () => {
  it('uses active tours with images first and maps them to /booking/<id>', () => {
    const slides = resolveHeroCarouselSlides(
      [
        { id: 't1', destination: 'Bariloche', backgroundImage: 'https://example.com/bari.jpg' },
        { id: 't2', destination: 'Sin Foto', backgroundImage: '   ' },
      ],
      [
        { id: 'fb1', url: 'https://example.com/fallback.jpg', title: 'Respaldo' },
      ]
    );

    assert.equal(slides.length, 1);
    assert.equal(slides[0].id, 't1');
    assert.equal(slides[0].href, '/booking/t1');
    assert.equal(slides[0].isFallback, false);
  });

  it('falls back to configured fallback images when there are no active tours or none have images', () => {
    const slides = resolveHeroCarouselSlides(
      [{ id: 't-empty', destination: 'Mendoza', backgroundImage: '' }],
      [
        { id: 'fb1', url: 'https://example.com/cataratas.jpg', title: 'Cataratas', subtitle: 'Próximamente' },
        { id: 'fb2', url: '   ', title: 'Inválida' },
        { id: 'fb3', url: 'https://example.com/salta.jpg', title: 'Norte Argentino', linkUrl: '/tours' },
      ]
    );

    assert.equal(slides.length, 2);
    assert.equal(slides[0].isFallback, true);
    assert.equal(slides[0].title, 'Cataratas');
    assert.equal(slides[0].href, undefined);
    assert.equal(slides[0].ctaLabel, undefined);

    assert.equal(slides[1].title, 'Norte Argentino');
    assert.equal(slides[1].href, '/tours');
    assert.equal(slides[1].ctaLabel, 'Explorar');
  });

  it('normalizes and reorders fallback carousel images cleanly', () => {
    const normalized = normalizeFallbackCarouselImages([
      { id: '', url: ' https://a.test/1.jpg ', title: ' Uno ' },
      { id: 's2', url: 'https://a.test/2.jpg', title: 'Dos' },
      { id: 's3', url: 'https://a.test/3.jpg', title: 'Tres' },
    ]);
    assert.equal(normalized.length, 3);
    assert.equal(normalized[0].id, 'fallback-slide-1');
    assert.equal(normalized[0].url, 'https://a.test/1.jpg');

    const movedUp = moveCarouselSlide(normalized, 's2', 'up');
    assert.deepEqual(movedUp.map((s) => s.id), ['s2', 'fallback-slide-1', 's3']);

    const movedDown = moveCarouselSlide(movedUp, 's2', 'down');
    assert.deepEqual(movedDown.map((s) => s.id), ['fallback-slide-1', 's2', 's3']);

    // Out-of-bounds move is a no-op
    const noOp = moveCarouselSlide(normalized, 's3', 'down');
    assert.deepEqual(noOp.map((s) => s.id), ['fallback-slide-1', 's2', 's3']);
  });
});

describe('coupon design resolver', () => {
  it('resolves defaults and enables dashed cut automatically for ticket preset', () => {
    const defaultResolved = resolveBenefitDesign(undefined);
    assert.equal(defaultResolved.layoutPreset, 'bold');
    assert.equal(defaultResolved.accentColor, '#E95289');
    assert.equal(defaultResolved.showLogo, true);
    assert.equal(defaultResolved.showDashedCut, false);

    const ticketResolved = resolveBenefitDesign({
      layoutPreset: 'ticket',
      accentColor: '#0F766E',
      secondaryColor: '#042F2E',
      pattern: 'dots',
      badgeText: 'VIP',
      footerText: 'Válido en salidas 2026',
      showLogo: false,
    });
    assert.equal(ticketResolved.layoutPreset, 'ticket');
    assert.equal(ticketResolved.pattern, 'dots');
    assert.equal(ticketResolved.showDashedCut, true);
    assert.equal(ticketResolved.showLogo, false);
    assert.equal(ticketResolved.badgeText, 'VIP');
    assert.equal(ticketResolved.footerText, 'Válido en salidas 2026');
  });
});

describe('arca-invoice-design (corporate branding & logo)', () => {
  it('assigns distinct visual identities per ARCA voucher category', () => {
    const factA = getVoucherVisualIdentity(1, '#E95289');
    const factB = getVoucherVisualIdentity(6, '#E95289');
    const factC = getVoucherVisualIdentity(11, '#E95289');
    const ncC = getVoucherVisualIdentity(13, '#E95289');
    const ndC = getVoucherVisualIdentity(12, '#E95289');

    assert.equal(factA.documentKindLabel, 'FACTURA A');
    assert.equal(factB.documentKindLabel, 'FACTURA B');
    assert.equal(factC.documentKindLabel, 'FACTURA C');
    assert.equal(ncC.documentKindLabel, 'NOTA DE CRÉDITO');
    assert.equal(ndC.documentKindLabel, 'NOTA DE DÉBITO');

    const distinctColors = new Set([
      factA.accentHex,
      factB.accentHex,
      factC.accentHex,
      ncC.accentHex,
      ndC.accentHex,
    ]);
    assert.equal(distinctColors.size, 5);
  });

  it('auto-syncs site logo by default, supports custom logo override and showLogo=false', () => {
    const synced = resolveInvoiceDesignSpec(11, undefined, {
      siteLogoUrl: 'https://cdn.example.com/site-logo.png',
    });
    assert.equal(synced.logoUrl, 'https://cdn.example.com/site-logo.png');
    assert.equal(synced.template, 'turismo');

    const custom = resolveInvoiceDesignSpec(
      1,
      {
        template: 'ejecutivo',
        useSiteLogo: false,
        logoUrl: 'https://cdn.example.com/custom-invoice-logo.png',
        showVoucherColorIdentity: false,
        primaryColor: '#4F46E5',
      },
      { siteLogoUrl: 'https://cdn.example.com/site-logo.png' }
    );
    assert.equal(custom.logoUrl, 'https://cdn.example.com/custom-invoice-logo.png');
    assert.equal(custom.voucherAccentHex, '#4F46E5');

    const hiddenLogo = resolveInvoiceDesignSpec(
      6,
      { template: 'ejecutivo', showLogo: false },
      { siteLogoUrl: 'https://cdn.example.com/site-logo.png' }
    );
    assert.equal(hiddenLogo.logoUrl, null);
  });

  it('converts hex to RGB safely and builds valid sample ARCA invoices across voucher types', () => {
    assert.deepEqual(hexToRgb('#E95289'), [233, 82, 137]);
    assert.deepEqual(hexToRgb('#FFF'), [255, 255, 255]);
    assert.deepEqual(mixRgbWithWhite([0, 0, 0], 1), [255, 255, 255]);

    const sampleA = buildSampleArcaInvoice(1);
    assert.equal(sampleA.invoiceType, 1);
    assert.ok(sampleA.ivaAmount > 0);
    assert.ok(sampleA.total > (sampleA.netoGravado ?? 0));

    const sampleC = buildSampleArcaInvoice(11);
    assert.equal(sampleC.invoiceType, 11);
    assert.equal(sampleC.ivaAmount, 0);
    assert.ok(sampleC.total > 0);

    const sampleNC = buildSampleArcaInvoice(13);
    assert.equal(sampleNC.invoiceType, 13);
    assert.ok(sampleNC.associatedVoucher);
    assert.equal(sampleNC.associatedVoucher?.tipo, 11);
  });
});
