package com.vibelive.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Bundle;
import android.webkit.JavascriptInterface;

import androidx.core.content.ContextCompat;

import com.getcapacitor.BridgeActivity;

import org.json.JSONObject;

public class MainActivity extends BridgeActivity {
    public static final String EXTRA_ROUTE = "vibelive_route";
    public static volatile boolean isActivityResumed = false;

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
            getBridge().getWebView().addJavascriptInterface(new Object() {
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

    private String extractRoute(Intent intent) {
        if (intent == null) return null;
        String route = intent.getStringExtra(EXTRA_ROUTE);
        if (route != null && route.trim().startsWith("/")) {
            intent.removeExtra(EXTRA_ROUTE);
            return route.trim();
        }
        return null;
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
