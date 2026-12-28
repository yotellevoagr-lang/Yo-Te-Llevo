package cc.yotellevo.app;

import android.content.SharedPreferences;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;
import com.google.androidbrowserhelper.trusted.LauncherActivity;

/**
 * Fullscreen Trusted Web Activity launcher for YO TE LLEVO.
 * Once /.well-known/assetlinks.json is published with this APK's SHA-256 fingerprint,
 * Chrome hides 100% of its address bar, tabs, and browser UI.
 *
 * Appends first_launch=1 once per install (comparing PackageInfo.firstInstallTime
 * against SharedPreferences), so uninstalling and reinstalling replays the intro
 * video exactly once while subsequent launches show the logo splash only.
 */
public class YoTeLlevoTwaActivity extends LauncherActivity {
    private static final String ALLOWED_HOST = "yotellevo.cc";
    private static final String DEFAULT_LAUNCH_URL = "https://yotellevo.cc/?source=twa";
    private static final String PREFS_NAME = "ytl_twa_prefs";
    private static final String KEY_SEEN_INSTALL_TIME = "seen_install_time";

    private boolean isFirstLaunchForThisInstall() {
        try {
            PackageInfo info = getPackageManager().getPackageInfo(getPackageName(), 0);
            long firstInstallTime = info.firstInstallTime;
            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, MODE_PRIVATE);
            long seenInstallTime = prefs.getLong(KEY_SEEN_INSTALL_TIME, -1L);
            if (seenInstallTime != firstInstallTime) {
                prefs.edit().putLong(KEY_SEEN_INSTALL_TIME, firstInstallTime).apply();
                return true;
            }
            return false;
        } catch (PackageManager.NameNotFoundException ignored) {
            return false;
        }
    }

    @Override
    protected Uri getLaunchingUrl() {
        Uri data = getIntent() != null ? getIntent().getData() : null;
        Uri baseUri = (data != null
                && "https".equalsIgnoreCase(data.getScheme())
                && ALLOWED_HOST.equalsIgnoreCase(data.getHost()))
                ? data
                : Uri.parse(DEFAULT_LAUNCH_URL);

        if (isFirstLaunchForThisInstall()) {
            Uri.Builder builder = baseUri.buildUpon();
            if (baseUri.getQueryParameter("source") == null) {
                builder.appendQueryParameter("source", "twa");
            }
            if (baseUri.getQueryParameter("first_launch") == null) {
                builder.appendQueryParameter("first_launch", "1");
            }
            return builder.build();
        }
        return baseUri;
    }
}
