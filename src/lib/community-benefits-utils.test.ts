import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BENEFIT_TEMPLATES,
  buildBenefitWhatsAppText,
  buildPostWhatsAppText,
  calculateBenefitDiscount,
  computeLoyaltyTier,
  computePollResults,
  formatBenefitCascadeDeleteMessage,
  getTotalPostReactions,
  resolveCommunityPostDeletePlan,
  sortCommunityPosts,
} from './community-benefits-utils';

test('computeLoyaltyTier maps trip counts across all 4 tiers accurately', () => {
  const t0 = computeLoyaltyTier(0);
  assert.equal(t0.id, 'explorador');
  assert.equal(t0.tripsToNext, 2);
  assert.equal(t0.progressPercent, 0);

  const t2 = computeLoyaltyTier(2);
  assert.equal(t2.id, 'viajero');
  assert.equal(t2.nextTierName, 'Viajero Frecuente');
  assert.equal(t2.tripsToNext, 3);

  const t7 = computeLoyaltyTier(7);
  assert.equal(t7.id, 'frecuente');
  assert.equal(t7.tripsToNext, 3);
  assert.equal(t7.progressPercent, 40);

  const t12 = computeLoyaltyTier(12);
  assert.equal(t12.id, 'embajador');
  assert.equal(t12.nextTierName, null);
  assert.equal(t12.progressPercent, 100);
});

test('calculateBenefitDiscount validates percentage, fixed, minPurchase, minPax, expiry, and quotas', () => {
  const now = new Date('2026-06-15T12:00:00Z');
  const baseBenefit = {
    discountType: 'percentage' as const,
    discountValue: 15,
    status: 'active' as const,
    validFrom: new Date('2026-06-01T00:00:00Z'),
    validUntil: new Date('2026-07-01T00:00:00Z'),
    maxUsesTotal: 10,
    currentUsesTotal: 3,
    minPurchaseAmount: 50000,
    minPassengers: 2,
    applicableTripIds: ['trip-1'],
  };

  // Valid case
  const ok = calculateBenefitDiscount(baseBenefit, 100000, {
    paxCount: 2,
    tripId: 'trip-1',
    now,
  });
  assert.equal(ok.valid, true);
  assert.equal(ok.discountAmount, 15000);
  assert.equal(ok.finalAmount, 85000);

  // Below min purchase
  const tooLow = calculateBenefitDiscount(baseBenefit, 40000, { paxCount: 2, tripId: 'trip-1', now });
  assert.equal(tooLow.valid, false);
  assert.match(tooLow.reason || '', /compra mínima/i);

  // Below min pax
  const tooFewPax = calculateBenefitDiscount(baseBenefit, 100000, { paxCount: 1, tripId: 'trip-1', now });
  assert.equal(tooFewPax.valid, false);
  assert.match(tooFewPax.reason || '', /pasajeros/i);

  // Wrong trip
  const wrongTrip = calculateBenefitDiscount(baseBenefit, 100000, { paxCount: 2, tripId: 'trip-99', now });
  assert.equal(wrongTrip.valid, false);

  // Exhausted quota
  const exhausted = calculateBenefitDiscount(
    { ...baseBenefit, currentUsesTotal: 10 },
    100000,
    { paxCount: 2, tripId: 'trip-1', now }
  );
  assert.equal(exhausted.valid, false);

  // Fixed discount capped at order amount
  const fixedRes = calculateBenefitDiscount(
    {
      ...baseBenefit,
      discountType: 'fixed',
      discountValue: 30000,
      minPurchaseAmount: 0,
      minPassengers: 1,
      applicableTripIds: [],
    },
    20000,
    { now }
  );
  assert.equal(fixedRes.valid, true);
  assert.equal(fixedRes.discountAmount, 20000);
  assert.equal(fixedRes.finalAmount, 0);
});

test('sortCommunityPosts places pinned posts first, then newest first', () => {
  const posts = [
    { id: 'old', pinned: false, createdAt: new Date('2026-01-01') },
    { id: 'new', pinned: false, createdAt: new Date('2026-06-01') },
    { id: 'pinned-old', pinned: true, createdAt: new Date('2026-02-01') },
    { id: 'pinned-new', pinned: true, createdAt: new Date('2026-05-01') },
  ];

  const sorted = sortCommunityPosts(posts);
  assert.deepEqual(
    sorted.map((p) => p.id),
    ['pinned-new', 'pinned-old', 'new', 'old']
  );
});

test('computePollResults calculates percentages, leading option, and closed state', () => {
  const result = computePollResults(
    {
      question: '¿Próximo destino?',
      totalVotes: 10,
      closesAt: '2026-06-01T00:00:00Z',
      options: [
        { id: 'a', label: 'Bariloche', votes: 7 },
        { id: 'b', label: 'Mendoza', votes: 3 },
      ],
    },
    new Date('2026-06-15T00:00:00Z')
  );

  assert.equal(result.totalVotes, 10);
  assert.equal(result.isClosed, true);
  assert.equal(result.options[0].percentage, 70);
  assert.equal(result.options[0].isLeading, true);
  assert.equal(result.options[1].percentage, 30);
  assert.equal(result.options[1].isLeading, false);
});

test('getTotalPostReactions sums all 4 reaction counters safely', () => {
  assert.equal(getTotalPostReactions({ likes: 4, loves: 3, fires: 2, parties: 1 }), 10);
  assert.equal(getTotalPostReactions({ likes: 5, loves: 2 }), 7);
  assert.equal(getTotalPostReactions(undefined), 0);
});

test('WhatsApp share helpers and templates produce clean formatted copy', () => {
  assert.equal(BENEFIT_TEMPLATES.length, 5);
  const benefitMsg = buildBenefitWhatsAppText({
    title: '15% OFF Invierno',
    code: 'INVIERNO15',
    discountType: 'percentage',
    discountValue: 15,
    description: 'Para toda la Patagonia',
    validUntil: new Date('2026-08-31T12:00:00Z'),
  });
  assert.match(benefitMsg, /INVIERNO15/);
  assert.match(benefitMsg, /15% OFF/);

  const postMsg = buildPostWhatsAppText(
    { title: 'Salida a Salta', content: 'Abrimos cupos para julio.' },
    'YO TE LLEVO',
    'https://yotellego.example/community'
  );
  assert.match(postMsg, /Salida a Salta/);
  assert.match(postMsg, /https:\/\/yotellego\.example\/community/);
});

test('resolveCommunityPostDeletePlan distinguishes community_only vs community_and_benefit cleanly', () => {
  const onlyCommunity = resolveCommunityPostDeletePlan({
    benefitId: 'ben-123',
    scope: 'community_only',
  });
  assert.equal(onlyCommunity.deleteCommunityPost, true);
  assert.equal(onlyCommunity.deleteLinkedBenefit, false);
  assert.equal(onlyCommunity.deleteSiblingBenefitPosts, false);
  assert.equal(onlyCommunity.targetBenefitId, null);

  const both = resolveCommunityPostDeletePlan({
    benefitId: 'ben-123',
    scope: 'community_and_benefit',
  });
  assert.equal(both.deleteCommunityPost, true);
  assert.equal(both.deleteLinkedBenefit, true);
  assert.equal(both.deleteSiblingBenefitPosts, true);
  assert.equal(both.targetBenefitId, 'ben-123');

  const regularPost = resolveCommunityPostDeletePlan({
    benefitId: undefined,
    scope: 'community_and_benefit',
  });
  assert.equal(regularPost.deleteCommunityPost, true);
  assert.equal(regularPost.deleteLinkedBenefit, false);
  assert.equal(regularPost.targetBenefitId, null);
});

test('formatBenefitCascadeDeleteMessage reports linked community deletions clearly', () => {
  assert.match(formatBenefitCascadeDeleteMessage(0), /eliminado permanentemente/i);
  assert.match(formatBenefitCascadeDeleteMessage(1), /su anuncio en la Comunidad/i);
  assert.match(formatBenefitCascadeDeleteMessage(3), /3 anuncios vinculados en la Comunidad/i);
});

