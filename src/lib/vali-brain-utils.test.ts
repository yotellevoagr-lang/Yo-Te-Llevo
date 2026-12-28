import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  VALI_BAD_JOKES,
  VALI_GOOD_JOKES,
  normalizeArgentineTravelQuery,
  pickValiJoke,
  resolveValiMegaBrainReply,
} from './vali-brain-utils';
import { detectValiInteractiveCommand, resolveValiProgrammedReply } from './vali-bot-utils';
import type { Tour } from './types';

describe('vali-brain-utils', () => {
  it('normalizes Argentine typos, slang, and abbreviations', () => {
    assert.equal(normalizeArgentineTravelQuery('kiero biaje a variloche!!!'), 'quiero viaje a bariloche');
    assert.equal(normalizeArgentineTravelQuery('tengo 150 lucas'), 'tengo 150 mil');
    assert.equal(normalizeArgentineTravelQuery('q sale mendosa x wsp?'), 'que sale mendoza por whatsapp');
    assert.equal(normalizeArgentineTravelQuery('me regitro con mp'), 'me registro con mercado pago');
    assert.equal(normalizeArgentineTravelQuery('catarata iguasu en vrasil'), 'cataratas iguazu cataratas iguazu en brasil');
  });

  it('has 100 jokes (50 good + 50 bad) and rotates without immediate repetition', () => {
    assert.ok(VALI_GOOD_JOKES.length >= 50, `Expected >=50 good jokes, got ${VALI_GOOD_JOKES.length}`);
    assert.ok(VALI_BAD_JOKES.length >= 50, `Expected >=50 bad jokes, got ${VALI_BAD_JOKES.length}`);

    const g1 = pickValiJoke(1, 'good');
    const g2 = pickValiJoke(2, 'good');
    assert.notEqual(g1.joke, g2.joke);

    const b1 = pickValiJoke(1, 'bad');
    const b2 = pickValiJoke(2, 'bad');
    assert.notEqual(b1.joke, b2.joke);
    assert.ok(b1.label.toLowerCase().includes('malo'));

    const cmdBad = detectValiInteractiveCommand('contame un chiste malo', 3);
    assert.ok(cmdBad);
    assert.equal(cmdBad.type, 'fun');
    assert.ok(cmdBad.reply.includes(pickValiJoke(3, 'bad').joke));
  });

  it('answers all major account, travel, safety, docs, payment, expanded guide, and fun intents', () => {
    const cases: Array<[string, RegExp]> = [
      ['como me registro en la pagina?', /100% gratis|google/i],
      ['no me llego el correo de verificacion', /spam|verify-email/i],
      ['me olvide la contraseña', /olvidaste tu contraseña/i],
      ['que es el 2fa?', /dos pasos|autenticador/i],
      ['el micro tiene baño y enchufe usb?', /baño a bordo|usb/i],
      ['tienen comida para celiacos?', /sin tacc|celíaco/i],
      ['puedo llevar mi perro?', /mascotas/i],
      ['sirve el dni digital de mi argentina?', /dni físico/i],
      ['viajo con mi hijo menor sin el papa', /permiso|autorización/i],
      ['son estafadores o una agencia real?', /agencia de viajes real/i],
      ['tienen viajes a la luna?', /ruedita|argentina/i],
      ['boca o river?', /selección|viaje/i],
      ['mate dulce o amargo?', /mate/i],
      ['asdfghjkl', /gato|teclado/i],
      ['que hacer en bariloche', /circuito chico|chocolate/i],
      ['soy leo que destino me recomendas', /leo|florianópolis/i],
      ['300 mil en 6 cuotas', /seña \(30%\)|90\.000/i],
      ['contame una adivinanza', /adivinanza/i],
      ['tirame una trivia de argentina', /trivia|argentina/i],
      ['esta muy caro el viaje', /seña|cuotas/i],
      ['como funciona la aduana y franquicia', /migraciones|dni físico/i],
      ['dame una excusa para no ir a trabajar', /excusa/i],
    ];

    for (const [query, expected] of cases) {
      const normalizedQuery = normalizeArgentineTravelQuery(query);
      const match = resolveValiMegaBrainReply({
        query,
        normalizedQuery,
        seed: 2,
      });
      assert.ok(match, `Expected brain reply for "${query}"`);
      assert.match(match.message, expected, `Unexpected reply for "${query}": ${match.message}`);
    }
  });

  it('detects hide, hero letter heist, tornado, and new outfit interactive commands', () => {
    const hideCmd = detectValiInteractiveCommand('escondete vali', 1);
    assert.ok(hideCmd);
    assert.equal(hideCmd.type, 'hide');
    assert.equal(hideCmd.mood, 'hiding');

    const heistCmd = detectValiInteractiveCommand('roba las letras del titulo', 1);
    assert.ok(heistCmd);
    assert.equal(heistCmd.type, 'heist');
    assert.equal(heistCmd.mood, 'sneaking');

    const tornadoCmd = detectValiInteractiveCommand('haceme un tornado de ropa', 1);
    assert.ok(tornadoCmd);
    assert.equal(tornadoCmd.type, 'tornado');
    assert.equal(tornadoCmd.outfit, 'mashup');

    const astronautCmd = detectValiInteractiveCommand('ponete el traje de astronauta', 1);
    assert.ok(astronautCmd);
    assert.equal(astronautCmd.type, 'outfit');
    assert.equal(astronautCmd.outfit, 'astronaut');

    const animCases: Array<[string, string]> = [
      ['hace un mortal para atras', 'backflip'],
      ['hace moonwalk', 'moonwalk'],
      ['tira confeti', 'confetti'],
      ['vola como superman', 'superhero_fly'],
      ['hace malabares', 'juggling'],
      ['hace karate', 'karate'],
      ['toca la guitarra', 'guitar_solo'],
      ['cebame un matecito', 'mate_sip'],
      ['sacate una selfie', 'selfie'],
      ['abri el paracaidas', 'parachute'],
      ['activa el cohete', 'rocket_boost'],
      ['medita un rato', 'meditate'],
      ['achis salud', 'sneeze'],
    ];

    for (const [phrase, expectedMood] of animCases) {
      const cmd = detectValiInteractiveCommand(phrase, 1);
      assert.ok(cmd, `Expected command for "${phrase}"`);
      assert.equal(cmd.type, 'animation', `Expected animation type for "${phrase}"`);
      assert.equal(cmd.mood, expectedMood, `Expected mood "${expectedMood}" for "${phrase}"`);
    }
  });

  it('integrates typo-tolerant matching and budget slang into resolveValiProgrammedReply', () => {
    const tours: Tour[] = [
      {
        id: 't-bari',
        destination: 'Bariloche',
        date: new Date('2027-07-15T12:00:00Z'),
        price: 180000,
        currency: 'ARS',
        isPublic: true,
      } as Tour,
      {
        id: 't-priv',
        destination: 'Bariloche Privado',
        date: new Date('2027-07-20T12:00:00Z'),
        price: 100000,
        currency: 'ARS',
        isPublic: false,
      } as Tour,
    ];

    const typoMatch = resolveValiProgrammedReply({
      query: 'kiero biaje a variloche',
      tours,
    });
    assert.ok(typoMatch.tours && typoMatch.tours.length === 1);
    assert.equal(typoMatch.tours[0].id, 't-bari');

    const budgetMatch = resolveValiProgrammedReply({
      query: 'tengo hasta 200 lucas',
      tours,
    });
    assert.ok(budgetMatch.tours && budgetMatch.tours.length === 1);
    assert.equal(budgetMatch.tours[0].id, 't-bari');

    const signupReply = resolveValiProgrammedReply({
      query: 'no me deja regitrarme',
      tours,
    });
    assert.match(signupReply.message, /100% gratis|google/i);
  });
});
