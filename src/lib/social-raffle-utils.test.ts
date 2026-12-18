import test from "node:test";
import assert from "node:assert/strict";
import {
  applySocialRaffleFilters,
  buildSocialWinnerAnnouncementText,
  DEFAULT_SOCIAL_FILTER_CONFIG,
  parseSocialComments,
  parseSocialPostUrl,
  runSocialRaffleDraw,
  SAMPLE_INSTAGRAM_COMMENTS_TEXT,
} from "./social-raffle-utils";

test("parseSocialPostUrl parses Instagram post/reel, YouTube, TikTok, and Facebook URLs", () => {
  const igPost = parseSocialPostUrl("https://www.instagram.com/p/C8xYz12AbCd/?igsh=123");
  assert.equal(igPost?.platform, "instagram");
  assert.equal(igPost?.postId, "C8xYz12AbCd");
  assert.equal(igPost?.embedUrl, "https://www.instagram.com/p/C8xYz12AbCd/embed/captioned/");

  const igReel = parseSocialPostUrl("https://instagram.com/miagencia/reel/D1Reel99/");
  assert.equal(igReel?.platform, "instagram");
  assert.equal(igReel?.postKind, "reel");
  assert.equal(igReel?.canonicalUrl, "https://www.instagram.com/reel/D1Reel99/");

  const yt = parseSocialPostUrl("https://youtu.be/dQw4w9WgXcQ");
  assert.equal(yt?.platform, "youtube");
  assert.equal(yt?.embedUrl, "https://www.youtube.com/embed/dQw4w9WgXcQ");

  const tt = parseSocialPostUrl("https://www.tiktok.com/@agencia/video/7345678901234567890");
  assert.equal(tt?.platform, "tiktok");
  assert.equal(tt?.postId, "7345678901234567890");

  const fb = parseSocialPostUrl("https://www.facebook.com/yotelleveo/posts/123456789");
  assert.equal(fb?.platform, "facebook");
  assert.ok(fb?.embedUrl?.includes("facebook.com/plugins/post.php"));

  assert.equal(parseSocialPostUrl("https://example.com/not-social"), null);
});

test("parseSocialComments strips Instagram UI noise and extracts mentions and hashtags", () => {
  const comments = parseSocialComments(SAMPLE_INSTAGRAM_COMMENTS_TEXT);
  assert.equal(comments.length, 7);
  assert.equal(comments[0].username, "camila.viajes");
  assert.deepEqual(comments[0].mentions, ["lucas_ok", "sofia.m"]);
  assert.deepEqual(comments[0].hashtags, ["yotelleveo"]);
  assert.equal(comments[4].username, "santiago.perez");
  assert.deepEqual(comments[4].mentions, ["carla_ok"]);
});

test("parseSocialComments supports inline @user: text, TSV, and plain handle lists", () => {
  const inline = parseSocialComments(
    `@ana_ok: Quiero ganar! @pedro @luis #verano\nlucas.g - Participo con @mili\n@sofia_99`
  );
  assert.equal(inline.length, 3);
  assert.equal(inline[0].username, "ana_ok");
  assert.deepEqual(inline[0].mentions, ["pedro", "luis"]);
  assert.equal(inline[1].username, "lucas.g");
  assert.deepEqual(inline[1].mentions, ["mili"]);
  assert.equal(inline[2].username, "sofia_99");
});

test("applySocialRaffleFilters enforces deduplication, minMentions, keyword, and excluded accounts", () => {
  const comments = parseSocialComments(SAMPLE_INSTAGRAM_COMMENTS_TEXT);
  const res = applySocialRaffleFilters(comments, {
    ...DEFAULT_SOCIAL_FILTER_CONFIG,
    deduplicateUsers: true,
    minMentions: 2,
    requiredKeyword: "#yotelleveo",
    excludedUsernames: ["@federico_ruiz"],
  });

  // 7 raw:
  // camila.viajes #1 -> eligible
  // martin_sf -> eligible
  // lucia_gomez -> eligible
  // camila.viajes #2 -> duplicate_user
  // santiago.perez -> missing_keyword (and only 1 mention)
  // valentina.diaz -> eligible
  // federico_ruiz -> excluded_user
  assert.equal(res.eligible.length, 4);
  assert.equal(res.stats.excludedDuplicate, 1);
  assert.equal(res.stats.excludedKeyword, 1);
  assert.equal(res.stats.excludedAccounts, 1);
  assert.equal(res.stats.eligibleUniqueUsers, 4);
});

test("runSocialRaffleDraw selects unique winners and alternates and builds clean announcement text", () => {
  const comments = parseSocialComments(SAMPLE_INSTAGRAM_COMMENTS_TEXT);
  const filtered = applySocialRaffleFilters(comments, {
    ...DEFAULT_SOCIAL_FILTER_CONFIG,
    deduplicateUsers: false,
    minMentions: 2,
    winnersCount: 2,
    alternatesCount: 2,
  });

  const draw = runSocialRaffleDraw({
    eligibleComments: filtered.eligible,
    totalComments: comments.length,
    config: {
      ...DEFAULT_SOCIAL_FILTER_CONFIG,
      deduplicateUsers: false,
      minMentions: 2,
      winnersCount: 2,
      alternatesCount: 2,
    },
    postId: "C8xYz12AbCd",
    postTitle: "Sorteo Cataratas",
    postUrl: "https://www.instagram.com/p/C8xYz12AbCd/",
    platform: "instagram",
    prizeTitle: "Viaje para 2 a Cataratas",
    now: new Date("2026-12-18T12:00:00Z"),
  });

  assert.equal(draw.winners.length, 2);
  assert.equal(draw.alternates.length, 2);
  const allHandles = [...draw.winners, ...draw.alternates].map((x) => x.username);
  assert.equal(new Set(allHandles).size, 4, "Winners and alternates must be unique accounts");
  assert.match(draw.verificationCode, /^SR-[A-F0-9]{4}-[A-F0-9]{4}$/);

  const announcement = buildSocialWinnerAnnouncementText(draw);
  assert.ok(announcement.includes(draw.verificationCode));
  assert.ok(announcement.includes(draw.winners[0].displayHandle));
});
