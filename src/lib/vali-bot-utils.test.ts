import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import type { ChatbotNode, GeneralSettings, Tour } from './types';
import {
  buildContactLinksFromSettings,
  executeValiFlowNode,
  getDefaultValiMenuOptions,
  getValiAuthReaction,
  getValiRoamingStateForSection,
  resolveValiProgrammedReply,
} from './vali-bot-utils';

const SAMPLE_TOURS: Tour[] = [
  {
    id: 'tour-cataratas',
    destination: 'Cataratas del Iguazú',
    date: new Date('2026-08-15T08:00:00Z'),
    price: 380000,
    currency: 'ARS',
    category: 'nacional',
    isPublic: true,
    isFeatured: true,
    days: 5,
    nights: 3,
    tags: ['naturaleza', 'norte'],
  },
  {
    id: 'tour-termas',
    destination: 'Termas de Federación',
    date: new Date('2026-07-10T06:00:00Z'),
    price: 165000,
    currency: 'ARS',
    category: 'miniturismo',
    isPublic: true,
    days: 2,
    nights: 1,
    tags: ['relax', 'escapada'],
  },
  {
    id: 'tour-brasil',
    destination: 'Florianópolis Playa',
    date: new Date('2026-11-20T09:00:00Z'),
    price: 790,
    currency: 'USD',
    category: 'internacional',
    isPublic: true,
    days: 9,
    nights: 7,
    tags: ['brasil', 'playa'],
  },
];

const SAMPLE_FLOWS: ChatbotNode[] = [
  {
    id: 'inicio',
    message: '¡Hola! Elegí en qué te ayudo:',
    options: [
      { text: 'Ver viajes', next: 'ver_viajes', action: 'fetchAllTours' },
      { text: 'Formas de pago', next: 'pagos' },
    ],
  },
  {
    id: 'pagos',
    message: 'Aceptamos transferencia, efectivo y cuotas con tarjeta.',
    options: [{ text: 'Volver al menú', next: 'inicio' }],
  },
];

const SAMPLE_SETTINGS: GeneralSettings = {
  mainWhatsappNumber: '+54 9 11 5555-4444',
  contact: {
    phone: '011 5555-4444',
    email: 'hola@yotelleve.com',
    address: 'Av. Siempre Viva 123',
    hours: 'Lun a Vie 9 a 18hs',
  },
};

describe('vali-bot-utils: hybrid programmed bot', () => {
  it('prioritizes admin-configured inicio flow options plus Surprise button', () => {
    const opts = getDefaultValiMenuOptions(SAMPLE_FLOWS);
    assert.equal(opts[0].label, 'Ver viajes');
    assert.equal(opts[1].nextNodeId, 'pagos');
    assert.ok(opts.some((o) => o.id === 'builtin_surprise'));
  });

  it('executes configured flow node and action fetchAllTours cleanly', () => {
    const step = executeValiFlowNode({
      nodeId: 'pagos',
      flows: SAMPLE_FLOWS,
      tours: SAMPLE_TOURS,
      settings: SAMPLE_SETTINGS,
    });
    assert.ok(step);
    assert.match(step.message, /transferencia/i);

    const tripsStep = executeValiFlowNode({
      nodeId: 'ver_viajes',
      action: 'fetchAllTours',
      flows: SAMPLE_FLOWS,
      tours: SAMPLE_TOURS,
      settings: SAMPLE_SETTINGS,
    });
    assert.ok(tripsStep);
    assert.equal(tripsStep.tours?.length, 3);
  });

  it('answers cheapest, destination search, contact, and surprise queries deterministically when AI is unavailable', () => {
    const cheap = resolveValiProgrammedReply({
      query: 'cuales son los viajes mas baratos?',
      tours: SAMPLE_TOURS,
      settings: SAMPLE_SETTINGS,
      aiFallbackNotice: true,
    });
    assert.equal(cheap.mode, 'bot');
    assert.ok(cheap.tours && cheap.tours.length > 0);
    assert.match(cheap.message, /Modo bot guiado activo/i);

    const dest = resolveValiProgrammedReply({
      query: 'quiero ir a cataratas',
      tours: SAMPLE_TOURS,
      settings: SAMPLE_SETTINGS,
    });
    assert.equal(dest.tours?.[0]?.id, 'tour-cataratas');

    const contact = resolveValiProgrammedReply({
      query: 'pasame el whatsapp de la agencia',
      tours: SAMPLE_TOURS,
      settings: SAMPLE_SETTINGS,
    });
    assert.ok(contact.links?.some((l) => l.icon === 'whatsapp'));

    const surprise = resolveValiProgrammedReply({
      query: '¡Sorprendeme con un viaje!',
      tours: SAMPLE_TOURS,
      surpriseSeed: 2,
    });
    assert.equal(surprise.mood, 'celebrating');
    assert.equal(surprise.tours?.length, 1);
  });

  it('builds WhatsApp and contact links safely even when settings are null', () => {
    const fallbackLinks = buildContactLinksFromSettings(null);
    assert.equal(fallbackLinks[0].url, '/contact');
  });
});

describe('vali-bot-utils: section roaming & auth password privacy', () => {
  it('maps page sections to distinct Vali roaming presets and contextual bubbles', () => {
    const hero = getValiRoamingStateForSection('hero', '/');
    const categories = getValiRoamingStateForSection('categories', '/');
    const mood = getValiRoamingStateForSection('mood', '/');
    assert.notEqual(hero.railPreset, categories.railPreset);
    assert.notEqual(categories.railPreset, mood.railPreset);
    assert.ok(categories.bubble.length > 5);
  });

  it('activates Vali eye-covering privacy reaction immediately when showPassword is true', () => {
    const reaction = getValiAuthReaction({
      tab: 'login',
      activeField: 'password',
      showPassword: true,
      privacyCycle: 0,
    });
    assert.equal(reaction.mood, 'privacy');
    assert.equal(reaction.coverEyes, true);
    assert.match(reaction.message, /no miro/i);

    const relieved = getValiAuthReaction({
      tab: 'register',
      activeField: 'password',
      showPassword: false,
      justHidPassword: true,
      privacyCycle: 0,
    });
    assert.equal(relieved.mood, 'relieved');
    assert.equal(relieved.coverEyes, false);
  });

  it('tracks eyes horizontally while user types into non-password fields', () => {
    const shortInput = getValiAuthReaction({
      tab: 'login',
      activeField: 'identifier',
      showPassword: false,
      inputLength: 1,
    });
    const longInput = getValiAuthReaction({
      tab: 'login',
      activeField: 'identifier',
      showPassword: false,
      inputLength: 20,
    });
    assert.ok(longInput.eyeOffset.x > shortInput.eyeOffset.x);
  });

  it('detects direct Spanish commands for Vali outfits, animations, jokes, and travel facts', async () => {
    const { detectValiInteractiveCommand } = await import('./vali-bot-utils');

    const winterCmd = detectValiInteractiveCommand('ponete el traje de invierno');
    assert.ok(winterCmd);
    assert.equal(winterCmd.type, 'outfit');
    assert.equal(winterCmd.outfit, 'winter');
    assert.equal(winterCmd.mood, 'spin');

    const gauchoCmd = detectValiInteractiveCommand('traje gaucho');
    assert.ok(gauchoCmd);
    assert.equal(gauchoCmd.outfit, 'gaucho');

    const pilotCmd = detectValiInteractiveCommand('cambiá al look capitán');
    assert.ok(pilotCmd);
    assert.equal(pilotCmd.outfit, 'pilot');

    const danceCmd = detectValiInteractiveCommand('¡Bailá Vali!');
    assert.ok(danceCmd);
    assert.equal(danceCmd.type, 'animation');
    assert.equal(danceCmd.mood, 'dancing');

    const loveCmd = detectValiInteractiveCommand('te quiero mucho vali');
    assert.ok(loveCmd);
    assert.equal(loveCmd.mood, 'love');

    const jokeCmd = detectValiInteractiveCommand('contame un chiste', 2);
    assert.ok(jokeCmd);
    assert.equal(jokeCmd.type, 'fun');

    const factCmd = detectValiInteractiveCommand('dame un dato viajero', 1);
    assert.ok(factCmd);
    assert.equal(factCmd.type, 'fun');

    assert.equal(detectValiInteractiveCommand('cuánto sale viajar a mendoza'), null);

    // 5 new studio outfits
    assert.equal(detectValiInteractiveCommand('ponete la camiseta de la selección')?.outfit, 'argentina');
    assert.equal(detectValiInteractiveCommand('traje de termas')?.outfit, 'spa');
    assert.equal(detectValiInteractiveCommand('look de navidad')?.outfit, 'festive');
    assert.equal(detectValiInteractiveCommand('traje buzo')?.outfit, 'diver');
    assert.equal(detectValiInteractiveCommand('ponete el traje de chef')?.outfit, 'chef');
  });

  it('supports Quiz Viajero, group quotes with WhatsApp share, and budget filtering', async () => {
    const { computeGroupTripQuote } = await import('./vali-bot-utils');

    const quote = computeGroupTripQuote('somos 4 para cataratas', SAMPLE_TOURS);
    assert.ok(quote);
    assert.equal(quote.passengers, 4);
    assert.equal(quote.subtotal, 380000 * 4);
    assert.equal(quote.depositAmount, Math.round(380000 * 4 * 0.3));
    assert.match(quote.whatsappShareUrl, /^https:\/\/wa\.me\/\?text=/);

    const budgetReply = resolveValiProgrammedReply({
      query: 'tengo hasta 200000',
      tours: SAMPLE_TOURS,
    });
    assert.ok(budgetReply.tours && budgetReply.tours.length === 1);
    assert.equal(budgetReply.tours[0].id, 'tour-termas');

    const quiz1 = resolveValiProgrammedReply({ query: 'quiz viajero', tours: SAMPLE_TOURS });
    assert.equal(quiz1.quickOptions?.length, 3);
    const quiz2 = resolveValiProgrammedReply({ query: 'quiz_step2:playa', tours: SAMPLE_TOURS });
    assert.equal(quiz2.quickOptions?.length, 2);
    const quiz3 = resolveValiProgrammedReply({ query: 'quiz_result:playa:full', tours: SAMPLE_TOURS });
    assert.equal(quiz3.mood, 'dancing');
    assert.ok(quiz3.tours && quiz3.tours.length > 0);
  });
});
