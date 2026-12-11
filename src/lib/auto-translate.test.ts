import test from 'node:test';
import assert from 'node:assert/strict';
import { translateSpanishToEnglish } from './auto-translate-dict';

test('translates exact Spanish navigation, catalog, and booking UI strings', () => {
  assert.equal(translateSpanishToEnglish('Miniturismo'), 'Mini-Trips');
  assert.equal(translateSpanishToEnglish('Todos Nuestros Viajes'), 'All Our Trips');
  assert.equal(translateSpanishToEnglish('Precio por persona'), 'Price per person');
  assert.equal(translateSpanishToEnglish('  Reservar  '), '  Book Now  ');
  assert.equal(translateSpanishToEnglish('CATÁLOGO DE SALIDAS GRUPALES'), 'GROUP DEPARTURES CATALOG');
});

test('translates dynamic Spanish travel patterns accurately', () => {
  assert.equal(translateSpanishToEnglish('Ver catálogo completo (14)'), 'View full catalog (14)');
  assert.equal(translateSpanishToEnglish('Ver todas las salidas disponibles (8)'), 'View all available departures (8)');
  assert.equal(translateSpanishToEnglish('3 salidas'), '3 departures');
  assert.equal(translateSpanishToEnglish('1 salida'), '1 departure');
  assert.equal(translateSpanishToEnglish('Ver viajes de Nacional'), 'View Domestic trips');
  assert.equal(translateSpanishToEnglish('5 Días / 3 Noches'), '5 Days / 3 Nights');
  assert.equal(translateSpanishToEnglish('Salida: Córdoba'), 'Departure: Córdoba');
  assert.equal(translateSpanishToEnglish('Salida 12 abr'), 'Departs Apr 12');
  assert.equal(translateSpanishToEnglish('15 de marzo de 2026'), 'March 15, 2026');
  assert.equal(translateSpanishToEnglish('Paso 2 de 3'), 'Step 2 of 3');
  assert.equal(
    translateSpanishToEnglish('© 2026 YO TE LLEVO. Todos los derechos reservados.'),
    '© 2026 YO TE LLEVO. All rights reserved.'
  );
});

test('preserves brand name, numbers, prices, ISO language codes, and emails unchanged', () => {
  assert.equal(translateSpanishToEnglish('YO TE LLEVO'), 'YO TE LLEVO');
  assert.equal(translateSpanishToEnglish('EN'), 'EN');
  assert.equal(translateSpanishToEnglish('ES'), 'ES');
  assert.equal(translateSpanishToEnglish('$125.000'), '$125.000');
  assert.equal(translateSpanishToEnglish('soporte@yotellevo.cc'), 'soporte@yotellevo.cc');
  assert.equal(translateSpanishToEnglish('2026'), '2026');
});
