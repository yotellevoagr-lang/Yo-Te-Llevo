import test from "node:test";
import assert from "node:assert/strict";
import {
  buildFfmpegRtmpArgs,
  scrubStreamSecrets,
  validateStreamTarget,
} from "./rtmp-relay-utils";

test("validateStreamTarget allows official Instagram, Facebook, YouTube, and TikTok RTMPS hosts", () => {
  const yt = validateStreamTarget({
    platform: "youtube",
    streamKey: "abcd-1234-efgh-5678",
  });
  assert.equal(yt.ok, true);
  if (yt.ok) {
    assert.equal(
      yt.target.fullRtmpUrl,
      "rtmps://a.rtmp.youtube.com/live2/abcd-1234-efgh-5678"
    );
  }

  const ig = validateStreamTarget({
    platform: "instagram",
    streamKey: "1801234567890?s_bl=1&s_sw=0",
  });
  assert.equal(ig.ok, true);

  const tt = validateStreamTarget({
    platform: "tiktok",
    serverUrl: "rtmps://push-rtmp-f5-tt.tiktokcdn.com/stage/",
    streamKey: "stream-987654321",
  });
  assert.equal(tt.ok, true);
});

test("validateStreamTarget blocks SSRF, localhost, private IPs, invalid schemes, and injection chars", () => {
  const badLocal = validateStreamTarget({
    platform: "tiktok",
    serverUrl: "rtmps://127.0.0.1/live/",
    streamKey: "secret-key-123",
  });
  assert.equal(badLocal.ok, false);

  const badHost = validateStreamTarget({
    platform: "youtube",
    serverUrl: "rtmps://evil.example.com/live/",
    streamKey: "secret-key-123",
  });
  assert.equal(badHost.ok, false);

  const badScheme = validateStreamTarget({
    platform: "instagram",
    serverUrl: "https://live-upload.instagram.com/rtmp/",
    streamKey: "secret-key-123",
  });
  assert.equal(badScheme.ok, false);

  const badKey = validateStreamTarget({
    platform: "facebook",
    streamKey: "key123|rm -rf /",
  });
  assert.equal(badKey.ok, false);
});

test("buildFfmpegRtmpArgs configures single FLV and multi-target tee simulcast cleanly", () => {
  const single = buildFfmpegRtmpArgs(
    [
      {
        platform: "instagram",
        fullRtmpUrl: "rtmps://live-upload.instagram.com:443/rtmp/KEY1",
        safeHost: "live-upload.instagram.com",
      },
    ],
    "9:16"
  );
  assert.ok(single.includes("scale=720:1280"));
  assert.ok(single.includes("flv"));

  const multi = buildFfmpegRtmpArgs(
    [
      {
        platform: "youtube",
        fullRtmpUrl: "rtmps://a.rtmp.youtube.com/live2/KEY1",
        safeHost: "a.rtmp.youtube.com",
      },
      {
        platform: "facebook",
        fullRtmpUrl: "rtmps://live-api-s.facebook.com:443/rtmp/KEY2",
        safeHost: "live-api-s.facebook.com",
      },
    ],
    "16:9"
  );
  assert.ok(multi.includes("scale=1280:720"));
  assert.ok(multi.includes("tee"));
});

test("scrubStreamSecrets removes raw stream keys from ffmpeg diagnostics", () => {
  const msg =
    "Input/output error writing to rtmps://a.rtmp.youtube.com/live2/my-super-secret-key-999";
  const scrubbed = scrubStreamSecrets(msg, ["my-super-secret-key-999"]);
  assert.ok(!scrubbed.includes("my-super-secret-key-999"));
  assert.ok(scrubbed.includes("***"));
});
