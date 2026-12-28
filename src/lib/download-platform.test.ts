import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { detectDevicePlatformFromUA } from "./download-platform";

describe("detectDevicePlatformFromUA", () => {
  it("detects Android Chrome as android mobile", () => {
    const info = detectDevicePlatformFromUA(
      "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Mobile Safari/537.36",
      "Linux armv8l",
      5
    );
    assert.equal(info.platform, "android");
    assert.equal(info.isAndroid, true);
    assert.equal(info.isIOS, false);
    assert.equal(info.isWindows, false);
    assert.equal(info.isMobile, true);
    assert.equal(info.isDesktop, false);
    assert.equal(info.label, "Android");
  });

  it("detects iPhone Safari as ios mobile", () => {
    const info = detectDevicePlatformFromUA(
      "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
      "iPhone",
      5
    );
    assert.equal(info.platform, "ios");
    assert.equal(info.isIOS, true);
    assert.equal(info.isAndroid, false);
    assert.equal(info.isMobile, true);
    assert.equal(info.isDesktop, false);
    assert.equal(info.label, "iPhone / iPad");
  });

  it("detects iPadOS desktop-mode UA (MacIntel + touch points) as ios mobile", () => {
    const info = detectDevicePlatformFromUA(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15",
      "MacIntel",
      5
    );
    assert.equal(info.platform, "ios");
    assert.equal(info.isIOS, true);
    assert.equal(info.isMobile, true);
    assert.equal(info.isDesktop, false);
    assert.equal(info.label, "iPhone / iPad");
  });

  it("detects Windows Chrome as windows desktop", () => {
    const info = detectDevicePlatformFromUA(
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
      "Win32",
      0
    );
    assert.equal(info.platform, "windows");
    assert.equal(info.isWindows, true);
    assert.equal(info.isDesktop, true);
    assert.equal(info.isMobile, false);
    assert.equal(info.label, "Windows PC");
  });

  it("detects macOS Safari as macos desktop", () => {
    const info = detectDevicePlatformFromUA(
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_6) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Safari/605.1.15",
      "MacIntel",
      0
    );
    assert.equal(info.platform, "macos");
    assert.equal(info.isWindows, false);
    assert.equal(info.isIOS, false);
    assert.equal(info.isDesktop, true);
    assert.equal(info.isMobile, false);
    assert.equal(info.label, "Mac");
  });

  it("detects Linux Firefox as linux desktop", () => {
    const info = detectDevicePlatformFromUA(
      "Mozilla/5.0 (X11; Linux x86_64; rv:130.0) Gecko/20100101 Firefox/130.0",
      "Linux x86_64",
      0
    );
    assert.equal(info.platform, "linux");
    assert.equal(info.isWindows, false);
    assert.equal(info.isAndroid, false);
    assert.equal(info.isDesktop, true);
    assert.equal(info.isMobile, false);
    assert.equal(info.label, "PC Linux");
  });
});
