import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildMapLocation,
  extractCoordinatesFromMapLink,
  parseSocialProfile,
} from './contact-utils';

describe('contact-utils: social profile badges & interactive map builders', () => {
  it('parses Facebook and Instagram links (with query params or @handles) into clean profiles and official embed URLs', () => {
    const fb = parseSocialProfile('facebook', 'https://www.facebook.com/yotellevo.viajes/?locale=es_LA');
    assert.ok(fb);
    assert.equal(fb.handle, '@yotellevo.viajes');
    assert.equal(fb.displayName, 'Yotellevo Viajes');
    assert.ok(fb.embedUrl?.includes('facebook.com/plugins/page.php'));

    const ig = parseSocialProfile('instagram', 'https://instagram.com/yotellevo_ok/?igsh=abc123');
    assert.ok(ig);
    assert.equal(ig.username, 'yotellevo_ok');
    assert.equal(ig.handle, '@yotellevo_ok');
    assert.equal(ig.embedUrl, 'https://www.instagram.com/yotellevo_ok/embed');

    const igHandle = parseSocialProfile('instagram', '@turismo.ar');
    assert.ok(igHandle);
    assert.equal(igHandle.href, 'https://www.instagram.com/turismo.ar');
    assert.equal(igHandle.handle, '@turismo.ar');

    const fbShare = parseSocialProfile('facebook', 'https://www.facebook.com/share/1AbCdEfG/');
    assert.ok(fbShare);
    assert.equal(fbShare.handle, 'Página oficial en Facebook');
    assert.equal(fbShare.embedUrl, null);
  });

  it('extracts coordinates from Google Maps URLs and builds map/satellite embeds, Google Directions, and Waze links', () => {
    const coords = extractCoordinatesFromMapLink(
      'https://www.google.com/maps/place/Obelisco/@-34.6037389,-58.3815704,17z'
    );
    assert.deepEqual(coords, { lat: -34.6037389, lng: -58.3815704 });

    const loc = buildMapLocation({
      address: 'Av. Corrientes 1234, Buenos Aires',
      addressLink: 'https://www.google.com/maps/place/Obelisco/@-34.6037389,-58.3815704,17z',
    });
    assert.ok(loc);
    assert.equal(loc.address, 'Av. Corrientes 1234, Buenos Aires');
    assert.ok(loc.embedMapUrl.includes('-34.6037389%2C-58.3815704'));
    assert.ok(loc.embedSatelliteUrl.includes('t=k'));
    assert.ok(loc.directionsUrl.includes('google.com/maps/dir/'));
    assert.ok(loc.wazeUrl.includes('waze.com/ul?ll=-34.6037389,-58.3815704'));
  });

  it('falls back cleanly to address text when no coordinates exist in map link and returns null when empty', () => {
    const loc = buildMapLocation({ address: 'San Martín 450, Córdoba' });
    assert.ok(loc);
    assert.equal(loc.coordinates, null);
    assert.ok(loc.embedMapUrl.includes('San%20Mart%C3%ADn'));
    assert.ok(loc.wazeUrl.includes('waze.com/ul?q='));

    assert.equal(buildMapLocation({ address: '', addressLink: '' }), null);
    assert.equal(parseSocialProfile('facebook', '   '), null);
  });
});
