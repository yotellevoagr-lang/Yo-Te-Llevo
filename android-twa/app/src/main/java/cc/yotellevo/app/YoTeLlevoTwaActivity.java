package cc.yotellevo.app;

import android.net.Uri;
import com.google.androidbrowserhelper.trusted.LauncherActivity;

/**
 * Fullscreen Trusted Web Activity launcher for YO TE LLEVO.
 * Once /.well-known/assetlinks.json is published with this APK's SHA-256 fingerprint,
 * Chrome hides 100% of its address bar, tabs, and browser UI.
 */
public class YoTeLlevoTwaActivity extends LauncherActivity {
    private static final String ALLOWED_HOST = "yotellevo.cc";
    private static final String DEFAULT_LAUNCH_URL = "https://yotellevo.cc/?source=twa";

    @Override
    protected Uri getLaunchingUrl() {
        Uri data = getIntent() != null ? getIntent().getData() : null;
        if (data != null
                && "https".equalsIgnoreCase(data.getScheme())
                && ALLOWED_HOST.equalsIgnoreCase(data.getHost())) {
            return data;
        }
        return Uri.parse(DEFAULT_LAUNCH_URL);
    }
}
