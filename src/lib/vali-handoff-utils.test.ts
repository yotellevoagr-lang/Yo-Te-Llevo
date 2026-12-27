import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAdvisorWhatsappUrl,
  detectHumanAdvisorIntent,
  generateValiStaffReplySuggestions,
  isWithinBusinessHoursArgentina,
} from './vali-handoff-utils';

describe('detectHumanAdvisorIntent', () => {
  it('detects diverse Spanish/AR requests to talk to a real person or advisor', () => {
    const positives = [
      'Quiero hablar con un asesor',
      'necesito hablar con alguien de la agencia',
      'pasame con una persona real por favor',
      'no quiero un bot',
      'hay alguien conectado?',
      'comunicame con un vendedor',
      'quiero que me atienda alguien',
      'necesito atención personalizada',
      'asesor',
      'humano',
      'derivame con soporte',
      'puedo hablar con la encargada?',
      'basta del robot quiero un asesor',
    ];
    for (const phrase of positives) {
      assert.equal(
        detectHumanAdvisorIntent(phrase),
        true,
        `Expected true for: "${phrase}"`
      );
    }
  });

  it('does not trigger false positives on regular travel queries', () => {
    const negatives = [
      'somos 4 personas para Bariloche',
      'cuánto sale por persona a Mendoza?',
      'qué viajes salen este mes?',
      'armame la valija para Cataratas',
      'qué clima hace en Salta?',
      'como reservo un viaje?',
      'quiz viajero',
    ];
    for (const phrase of negatives) {
      assert.equal(
        detectHumanAdvisorIntent(phrase),
        false,
        `Expected false for: "${phrase}"`
      );
    }
  });
});

describe('isWithinBusinessHoursArgentina', () => {
  // Argentina is UTC-3 (no DST)
  it('respects default Mon-Fri 9:00-18:00 and Sat 9:00-13:00 AR fallback', () => {
    // Wednesday 2026-07-08 14:00 AR -> 17:00 UTC
    const wedOpen = new Date('2026-07-08T17:00:00Z');
    assert.equal(isWithinBusinessHoursArgentina('', wedOpen).isOpen, true);

    // Wednesday 2026-07-08 21:00 AR -> 00:00 UTC next day
    const wedClosed = new Date('2026-07-09T00:00:00Z');
    assert.equal(isWithinBusinessHoursArgentina('', wedClosed).isOpen, false);

    // Saturday 2026-07-11 10:30 AR -> 13:30 UTC
    const satOpen = new Date('2026-07-11T13:30:00Z');
    assert.equal(isWithinBusinessHoursArgentina('', satOpen).isOpen, true);

    // Saturday 2026-07-11 15:00 AR -> 18:00 UTC
    const satClosed = new Date('2026-07-11T18:00:00Z');
    assert.equal(isWithinBusinessHoursArgentina('', satClosed).isOpen, false);

    // Sunday 2026-07-12 11:00 AR -> 14:00 UTC
    const sunClosed = new Date('2026-07-12T14:00:00Z');
    assert.equal(isWithinBusinessHoursArgentina('', sunClosed).isOpen, false);
  });

  it('parses custom schedules including split shifts and 24hs', () => {
    const schedule = 'Lun a Vie 9:00 a 13:00 / 16:00 a 20:00';
    // Tue 2026-07-07 14:30 AR (midday break) -> 17:30 UTC
    assert.equal(
      isWithinBusinessHoursArgentina(schedule, new Date('2026-07-07T17:30:00Z')).isOpen,
      false
    );
    // Tue 2026-07-07 18:00 AR (afternoon open) -> 21:00 UTC
    assert.equal(
      isWithinBusinessHoursArgentina(schedule, new Date('2026-07-07T21:00:00Z')).isOpen,
      true
    );

    const satSchedule = 'Lunes a Viernes de 9 a 18hs y Sábados de 9 a 13hs';
    // Sat 11:00 AR -> 14:00 UTC
    assert.equal(
      isWithinBusinessHoursArgentina(satSchedule, new Date('2026-07-11T14:00:00Z')).isOpen,
      true
    );
    // Sat 14:00 AR -> 17:00 UTC
    assert.equal(
      isWithinBusinessHoursArgentina(satSchedule, new Date('2026-07-11T17:00:00Z')).isOpen,
      false
    );

    assert.equal(
      isWithinBusinessHoursArgentina('Atención 24hs', new Date('2026-07-12T06:00:00Z')).isOpen,
      true
    );
  });
});

describe('generateValiStaffReplySuggestions', () => {
  const sampleTours = [
    {
      id: 'tour-bari',
      destination: 'Bariloche',
      date: '2026-08-15T12:00:00.000Z',
      price: 350000,
      currency: 'ARS',
      days: 5,
      nights: 4,
    },
  ];

  it('includes tour details when client mentions a matching public destination', () => {
    const replies = generateValiStaffReplySuggestions({
      clientName: 'Lucía Pérez',
      messages: [{ sender: 'client', text: 'Hola quiero consultar por Bariloche' }],
      publicTours: sampleTours,
      agencyWhatsapp: '5491122334455',
    });

    assert.equal(replies.length, 3);
    assert.ok(replies[0].includes('Lucía'));
    assert.ok(replies[0].includes('Bariloche'));
    assert.ok(replies[0].includes('350.000'));
  });

  it('includes payment guidance when client asks about deposit or cuotas', () => {
    const replies = generateValiStaffReplySuggestions({
      clientName: 'Martín',
      messages: [{ sender: 'client', text: 'Se puede pagar con seña o cuotas?' }],
      publicTours: sampleTours,
    });

    assert.equal(replies.length, 3);
    assert.ok(replies.some((r) => r.toLowerCase().includes('seña')));
  });

  it('always returns 3 suggestions for generic inquiries', () => {
    const replies = generateValiStaffReplySuggestions({
      messages: [{ sender: 'client', text: 'Hola buen día' }],
      publicTours: [],
    });
    assert.equal(replies.length, 3);
  });
});

describe('buildAdvisorWhatsappUrl', () => {
  it('builds encoded wa.me link and returns null for invalid phones', () => {
    const url = buildAdvisorWhatsappUrl('+54 9 11 5555-1234', 'Consulta por Bariloche');
    assert.ok(url);
    assert.ok(url.startsWith('https://wa.me/5491155551234?text='));
    assert.ok(url.includes('Bariloche'));

    assert.equal(buildAdvisorWhatsappUrl('123', 'hola'), null);
    assert.equal(buildAdvisorWhatsappUrl(undefined, 'hola'), null);
  });
});
