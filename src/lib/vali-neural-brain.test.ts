import { describe, it, beforeEach } from "node:test";
import assert from "node:assert/strict";
import {
  detectGibberishOrNoise,
  normalizeArgentineSlang,
  resetValiNeuralMemory,
  resolveValiNeuralBrainReply,
  tryEvaluateMathExpression,
} from "./vali-neural-brain";
import type { Tour } from "./types";

const SAMPLE_TOURS: Tour[] = [
  {
    id: "t-brc",
    destination: "Bariloche Nieve",
    date: new Date("2027-07-15"),
    price: 450000,
    currency: "ARS",
    isPublic: true,
    category: "nacional",
    description: "Viaje a la nieve y patagonia",
  } as Tour,
  {
    id: "t-mdq",
    destination: "Mar del Plata",
    date: new Date("2027-01-20"),
    price: 220000,
    currency: "ARS",
    isPublic: true,
    category: "miniturismo",
    description: "Playa y sol en verano",
  } as Tour,
];

describe("vali-neural-brain", () => {
  beforeEach(() => {
    resetValiNeuralMemory();
  });

  it("normalizes stretched letters, Argentine slang, and common typos", () => {
    assert.equal(normalizeArgentineSlang("holiwiiiiiis"), "hola");
    assert.equal(normalizeArgentineSlang("q ondaaa"), "que onda");
    assert.equal(
      normalizeArgentineSlang("cunto sale barilcohe en cuotitas"),
      "cuanto sale bariloche en cuotas"
    );
  });

  it("catches keyboard smashes, repeated chars, punctuation, and pure emojis", () => {
    const smash = detectGibberishOrNoise("lansddflknalksnd", 1);
    assert.ok(smash);
    assert.equal(smash?.topicId, "gibberish");

    const asdf = detectGibberishOrNoise("asdfghjkl", 2);
    assert.ok(asdf);
    assert.equal(asdf?.topicId, "gibberish");

    const rep = detectGibberishOrNoise("jjjjjj", 1);
    assert.ok(rep);
    assert.equal(rep?.topicId, "repeat_char");

    const qmarks = detectGibberishOrNoise("???");
    assert.ok(qmarks);
    assert.equal(qmarks?.topicId, "punct_question");

    const laughEmoji = detectGibberishOrNoise("😂😂");
    assert.ok(laughEmoji);
    assert.equal(laughEmoji?.mood, "rofl");

    const beachEmoji = detectGibberishOrNoise("🏖️");
    assert.ok(beachEmoji);
    assert.equal(beachEmoji?.mood, "surfing");
  });

  it("evaluates safe math expressions without eval", () => {
    const div = tryEvaluateMathExpression("450000 / 6");
    assert.ok(div);
    assert.match(div!.message, /75\.000/);

    const pct = tryEvaluateMathExpression("30% de 280000");
    assert.ok(pct);
    assert.match(pct!.message, /84\.000/);

    const mult = tryEvaluateMathExpression("25 * 4");
    assert.ok(mult);
    assert.match(mult!.message, /100/);
  });

  it("fires multi-intent spreading activation and recommends matching tours", () => {
    const reply = resolveValiNeuralBrainReply({
      query: "estoy re estresado del laburo y quiero ir a la nieve barato",
      tours: SAMPLE_TOURS,
      seed: 1,
    });
    assert.ok(reply.confidence >= 0.3);
    assert.ok(reply.tours && reply.tours.length > 0);
    assert.equal(reply.tours?.[0].id, "t-brc");
    assert.ok(reply.activatedNeurons && reply.activatedNeurons.length >= 2);
  });

  it("supports interactive mini-games with short-term memory", () => {
    const rps = resolveValiNeuralBrainReply({ query: "piedra", seed: 1 });
    assert.equal(rps.topicId, "game_rps");

    const dice = resolveValiNeuralBrainReply({ query: "tira un dado", seed: 2 });
    assert.equal(dice.topicId, "game_dice");

    const coin = resolveValiNeuralBrainReply({ query: "cara o cruz", seed: 2 });
    assert.equal(coin.topicId, "game_coin");

    resetValiNeuralMemory();
    const riddle = resolveValiNeuralBrainReply({ query: "adivinanza", seed: 0 });
    assert.equal(riddle.topicId, "game_riddle");
    const win = resolveValiNeuralBrainReply({
      query: riddle.message.toLowerCase().includes("cataratas")
        ? "cataratas del iguazu"
        : riddle.message.toLowerCase().includes("chocolate")
          ? "bariloche"
          : "mendoza",
      seed: 0,
    });
    assert.equal(win.topicId, "game_win");
    assert.equal(win.mood, "applause");
  });

  it("triggers new Vali animations from natural chat phrases", () => {
    assert.equal(
      resolveValiNeuralBrainReply({ query: "tengo mucho sueño", seed: 1 }).mood,
      "yawn"
    );
    assert.equal(
      resolveValiNeuralBrainReply({ query: "esta lloviendo mucho", seed: 1 }).mood,
      "umbrella_rain"
    );
    assert.equal(
      resolveValiNeuralBrainReply({ query: "quiero escuchar musica", seed: 1 }).mood,
      "dj_beat"
    );
    assert.equal(
      resolveValiNeuralBrainReply({ query: "quiero surfear en la playa", seed: 1 }).mood,
      "surfing"
    );
  });
});
