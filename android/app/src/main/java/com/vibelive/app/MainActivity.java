package com.vibelive.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebChromeClient;

import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    public static final String EXTRA_ROUTE = "vibelive_route";
    public static volatile boolean isActivityResumed = false;

    private static final String[] ALLOWED_ROUTE_PREFIXES = new String[] {
            "/home", "/messages", "/profile", "/party/", "/u/", "/create-party"
    };

    private volatile String pendingRoute = null;

    private final BroadcastReceiver fgPushReceiver = new BroadcastReceiver() {
        @Override
        public void onReceive(Context context, Intent intent) {
            String payload = intent.getStringExtra("payload");
            if (payload == null || payload.isEmpty()) return;
            runOnUiThread(() -> {
                if (getBridge() != null && getBridge().getWebView() != null) {
                    String js = "window.dispatchEvent(new CustomEvent('vibelive:fg-push', { detail: "
                            + JSONObject.quote(payload) + " }));";
                    getBridge().getWebView().evaluateJavascript(js, null);
                }
            });
        }
    };

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        captureRouteFromIntent(getIntent());

        if (getBridge() != null && getBridge().getWebView() != null) {
            WebView webView = getBridge().getWebView();

            // Unlock MP4/MP3 gift autoplay with audio without requiring user gesture
            webView.getSettings().setMediaPlaybackRequiresUserGesture(false);

            // Replace Android WebView's default grey play-button poster with 1x1 transparent bitmap
            webView.setWebChromeClient(new BridgeWebChromeClient(getBridge()) {
                @Override
                public Bitmap getDefaultVideoPoster() {
                    return Bitmap.createBitmap(1, 1, Bitmap.Config.ARGB_8888);
                }
            });

            webView.addJavascriptInterface(new Object() {
                @JavascriptInterface
                public String consumePendingRoute() {
                    String route = pendingRoute;
                    pendingRoute = null;
                    return route == null ? "" : route;
                }
            }, "VibeLiveNative");
        }
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String route = extractRoute(intent);
        if (route != null) {
            pendingRoute = null;
            dispatchRouteToWebView(route);
        }
    }

    @Override
    public void onResume() {
        super.onResume();
        isActivityResumed = true;
        IntentFilter filter = new IntentFilter(getPackageName() + ".FG_PUSH");
        ContextCompat.registerReceiver(this, fgPushReceiver, filter, ContextCompat.RECEIVER_NOT_EXPORTED);
    }

    @Override
    public void onPause() {
        isActivityResumed = false;
        try {
            unregisterReceiver(fgPushReceiver);
        } catch (IllegalArgumentException ignored) {
        }
        super.onPause();
    }

    private void captureRouteFromIntent(Intent intent) {
        String route = extractRoute(intent);
        if (route != null) {
            pendingRoute = route;
        }
    }

    public static String sanitizeInternalRoute(String raw) {
        if (raw == null) return null;
        String cleaned = raw.trim();
        if (cleaned.isEmpty()
                || cleaned.length() > 256
                || !cleaned.startsWith("/")
                || cleaned.startsWith("//")
                || cleaned.contains("\\")
                || cleaned.contains("..")
                || cleaned.contains("\r")
                || cleaned.contains("\n")
                || cleaned.contains("\0")) {
            return null;
        }
        try {
            Uri parsed = Uri.parse("https://vibelive.local" + cleaned);
            if (!"vibelive.local".equals(parsed.getHost()) || parsed.getUserInfo() != null) {
                return null;
            }
            String path = parsed.getPath();
            if (path == null) return null;
            for (String prefix : ALLOWED_ROUTE_PREFIXES) {
                String slashPrefix = prefix.endsWith("/") ? prefix : prefix + "/";
                if (path.equals(prefix) || path.startsWith(slashPrefix)) {
                    return cleaned;
                }
            }
        } catch (Exception ignored) {
        }
        return null;
    }

    private String extractRoute(Intent intent) {
        if (intent == null) return null;
        String raw = intent.getStringExtra(EXTRA_ROUTE);
        intent.removeExtra(EXTRA_ROUTE);
        return sanitizeInternalRoute(raw);
    }

    private void dispatchRouteToWebView(String route) {
        runOnUiThread(() -> {
            if (getBridge() != null && getBridge().getWebView() != null) {
                String js = "window.dispatchEvent(new CustomEvent('vibelive:open-route', { detail: "
                        + JSONObject.quote(route) + " }));";
                getBridge().getWebView().evaluateJavascript(js, null);
            } else {
                pendingRoute = route;
            }
        });
    }
}
