import { NextResponse } from "next/server";

export const runtime = "nodejs";

/**
 * Serves /.well-known/assetlinks.json for Android Trusted Web Activity (TWA).
 * When ANDROID_TWA_SHA256_FINGERPRINTS contains the SHA-256 fingerprint of the APK
 * signing key (or Google Play App Signing key), Chrome verifies domain ownership and
 * launches the app 100% fullscreen with ZERO Chrome address bar or browser UI.
 */
export async function GET() {
  const packageName = (
    process.env.ANDROID_TWA_PACKAGE_NAME || "cc.yotellevo.app"
  ).trim();

  const rawFingerprints = process.env.ANDROID_TWA_SHA256_FINGERPRINTS || "";
  const fingerprints = rawFingerprints
    .split(",")
    .map((fp) => fp.trim().toUpperCase())
    .filter((fp) => /^[0-9A-F]{2}(:[0-9A-F]{2}){31}$/.test(fp));

  const body =
    fingerprints.length > 0
      ? [
          {
            relation: ["delegate_permission/common.handle_all_urls"],
            target: {
              namespace: "android_app",
              package_name: packageName,
              sha256_cert_fingerprints: fingerprints,
            },
          },
        ]
      : [];

  return NextResponse.json(body, {
    status: 200,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=300, stale-while-revalidate=3600",
    },
  });
}
