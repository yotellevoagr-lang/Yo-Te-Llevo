import test from 'node:test';
import assert from 'node:assert/strict';
import type { Tour } from './types';
import {
  isClientFacingRoute,
  getMascotContextForPath,
  pickRecommendedTourForMood,
  getRouteTransitionMeta,
} from './client-experience-utils';

const sampleTours: Tour[] = [
  {
    id: 'tour-termas',
    destination: 'Escapada Termas de Federación',
    category: 'miniturismo',
    date: new Date('2026-08-15'),
    price: 95000,
    nights: 1,
    isPublic: true,
    tags: ['termas', 'relax'],
  },
  {
    id: 'tour-bariloche',
    destination: 'San Carlos de Bariloche y Circuito Chico',
    category: 'nacional',
    date: new Date('2026-09-10'),
    price: 380000,
    nights: 5,
    isPublic: true,
    isFeatured: true,
    tags: ['patagonia', 'montaña'],
  },
  {
    id: 'tour-camboriu',
    destination: 'Playas de Camboriú Brasil',
    category: 'internacional',
    date: new Date('2026-11-20'),
    price: 620,
    currency: 'USD',
    nights: 7,
    isPublic: true,
    tags: ['playa', 'brasil'],
  },
];

test('isClientFacingRoute includes public customer paths and excludes staff panels', () => {
  assert.equal(isClientFacingRoute('/'), true);
  assert.equal(isClientFacingRoute('/tours'), true);
  assert.equal(isClientFacingRoute('/flyers'), true);
  assert.equal(isClientFacingRoute('/contact'), true);
  assert.equal(isClientFacingRoute('/booking/abc'), true);
  assert.equal(isClientFacingRoute('/admin/dashboard'), false);
  assert.equal(isClientFacingRoute('/employee/dashboard'), false);
  assert.equal(isClientFacingRoute('/dev'), false);
  assert.equal(isClientFacingRoute('/coordinator/trips'), false);
});

test('getMascotContextForPath and getRouteTransitionMeta tailor copy to each customer section', () => {
  const homeCtx = getMascotContextForPath('/');
  const toursCtx = getMascotContextForPath('/tours');
  const bookingCtx = getMascotContextForPath('/booking/123');

  assert.equal(homeCtx.mood, 'waving');
  assert.equal(toursCtx.mood, 'curious');
  assert.equal(bookingCtx.mood, 'celebrating');
  assert.equal(getRouteTransitionMeta('/flyers').eyebrow, 'Galería');
});

test('pickRecommendedTourForMood matches mood keywords/categories and rotates on surprise', () => {
  const escapada = pickRecommendedTourForMood(sampleTours, 'escapada');
  assert.equal(escapada?.id, 'tour-termas');

  const montana = pickRecommendedTourForMood(sampleTours, 'montana');
  assert.equal(montana?.id, 'tour-bariloche');

  const playa = pickRecommendedTourForMood(sampleTours, 'playa');
  assert.equal(playa?.id, 'tour-camboriu');

  const surpriseNext = pickRecommendedTourForMood(sampleTours, 'surprise', 'tour-termas', 0);
  assert.notEqual(surpriseNext?.id, 'tour-termas');
});
