import test from "node:test";
import assert from "node:assert/strict";
import {
  consumeSocialOAuthState,
  createSocialOAuthState,
  disconnectSocialProvider,
  getSocialSession,
  saveProviderConnection,
  stripTokensForClient,
} from "./social-oauth";

test("createSocialOAuthState and consumeSocialOAuthState enforce single-use and browser-bound nonce", () => {
  const { state, nonce } = createSocialOAuthState("meta");

  // Wrong nonce must fail AND consume state so replay is impossible
  assert.deepEqual(consumeSocialOAuthState(state, "wrong-nonce"), { valid: false });
  assert.deepEqual(consumeSocialOAuthState(state, nonce), { valid: false });

  // Valid pair succeeds once, then fails on replay
  const pair2 = createSocialOAuthState("youtube");
  assert.deepEqual(consumeSocialOAuthState(pair2.state, pair2.nonce), {
    valid: true,
    provider: "youtube",
  });
  assert.deepEqual(consumeSocialOAuthState(pair2.state, pair2.nonce), { valid: false });
});

test("session store isolates provider tokens server-side and stripTokensForClient removes pageAccessToken", () => {
  const sid = "test-session-123";
  saveProviderConnection(sid, "meta", {
    accessToken: "super-secret-user-token",
    expiresAt: Date.now() + 60_000,
    accounts: [
      {
        id: "ig-1",
        platform: "instagram",
        provider: "meta",
        name: "Yo Te Llevo",
        username: "yotelleveo",
        pageAccessToken: "super-secret-page-token",
      },
      {
        id: "fb-1",
        platform: "facebook",
        provider: "meta",
        name: "Yo Te Llevo Viajes",
        username: "Yo Te Llevo Viajes",
        pageAccessToken: "super-secret-page-token",
      },
    ],
  });

  const sess = getSocialSession(sid);
  assert.ok(sess?.providers.meta);
  const safe = stripTokensForClient(sess!.providers.meta!.accounts);
  assert.equal(safe.length, 2);
  assert.equal("pageAccessToken" in safe[0], false);

  disconnectSocialProvider(sid, "meta");
  assert.equal(getSocialSession(sid), null);
});
