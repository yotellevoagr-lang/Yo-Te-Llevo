import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DARK_VARIANTS,
  LIGHT_VARIANTS,
  THEME_VARIANTS,
  getDataThemeAttributeValue,
  getThemeVariantById,
  isValidThemeVariant,
  resolveFallbackVariantForMode,
} from './theme-variants';

test('theme variants include 5 light and 5 dark pink/purple themes', () => {
  assert.equal(LIGHT_VARIANTS.length, 5);
  assert.equal(DARK_VARIANTS.length, 5);
  assert.equal(THEME_VARIANTS.length, 10);
});

test('classic variants clear data-theme-variant attribute so default/dynamic theme applies', () => {
  assert.equal(getDataThemeAttributeValue('light-classic'), null);
  assert.equal(getDataThemeAttributeValue('dark-classic'), null);
});

test('custom pink and purple variants return their exact data-theme-variant attribute ID', () => {
  assert.equal(getDataThemeAttributeValue('light-blush'), 'light-blush');
  assert.equal(getDataThemeAttributeValue('light-lavender'), 'light-lavender');
  assert.equal(getDataThemeAttributeValue('dark-rose'), 'dark-rose');
  assert.equal(getDataThemeAttributeValue('dark-amethyst'), 'dark-amethyst');
  assert.equal(getDataThemeAttributeValue('dark-plum'), 'dark-plum');
});

test('validation and fallback resolution work deterministically', () => {
  assert.equal(isValidThemeVariant('light-fuchsia'), true);
  assert.equal(isValidThemeVariant('dark-magenta'), true);
  assert.equal(isValidThemeVariant('light-ocean'), false);
  assert.equal(getThemeVariantById('dark-amethyst')?.mode, 'dark');
  assert.equal(resolveFallbackVariantForMode('dark'), 'dark-classic');
  assert.equal(resolveFallbackVariantForMode('light'), 'light-classic');
});
