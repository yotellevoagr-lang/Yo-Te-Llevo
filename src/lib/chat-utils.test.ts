import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  sanitizeChatHistoryForGemini,
  isTourUpcomingArgentina,
  parseGeminiChatJson,
  sanitizeAssistantOutput,
  wmoCodeToSpanish,
} from './chat-utils';

describe('chat-utils', () => {
  it('strips leading assistant welcome messages and merges consecutive turns for Gemini', () => {
    const history = sanitizeChatHistoryForGemini([
      { role: 'model', content: '¡Hola! Soy el asistente.' },
      { role: 'user', content: 'Hola' },
      { role: 'user', content: 'Quiero ir a Bariloche' },
      { role: 'model', content: 'Tenemos salida confirmada.' },
      { role: 'user', content: '¿Cuánto cuesta?' },
    ]);

    assert.equal(history.length, 3);
    assert.equal(history[0].role, 'user');
    assert.equal(history[0].parts[0].text, 'Hola\nQuiero ir a Bariloche');
    assert.equal(history[1].role, 'model');
    assert.equal(history[2].role, 'user');
  });

  it('parses both clean JSON and markdown-wrapped JSON from Gemini responses', () => {
    const raw = '```json\n{"message":"Tenemos viaje a Mendoza","action":"showTours","tourIds":["t1"]}\n```';
    const parsed = parseGeminiChatJson(raw);
    assert.equal(parsed.message, 'Tenemos viaje a Mendoza');
    assert.equal(parsed.action, 'showTours');
    assert.deepEqual(parsed.tourIds, ['t1']);

    const plain = parseGeminiChatJson('Respuesta simple sin JSON');
    assert.equal(plain.message, 'Respuesta simple sin JSON');
    assert.equal(plain.action, 'none');
  });

  it('includes tours departing today and future in Argentina time while excluding past days', () => {
    const now = new Date('2026-06-15T15:00:00Z'); // 12:00 Argentina (UTC-3)
    assert.equal(isTourUpcomingArgentina('2026-06-15T18:00:00Z', now), true);
    assert.equal(isTourUpcomingArgentina('2026-06-20T12:00:00Z', now), true);
    assert.equal(isTourUpcomingArgentina('2026-06-14T15:00:00Z', now), false);
  });

  it('blocks accidental PII or internal financial leaks while allowing normal responses', () => {
    assert.ok(sanitizeAssistantOutput('El DNI: 38111222 pertenece a Juan').includes('confidencial'));
    assert.equal(
      sanitizeAssistantOutput('La tarifa oficial para Bariloche es $250.000 ARS.'),
      'La tarifa oficial para Bariloche es $250.000 ARS.'
    );
    assert.equal(wmoCodeToSpanish(0), 'Despejado');
    assert.equal(wmoCodeToSpanish(95), 'Tormenta eléctrica');
  });
});
