package com.atlashaul.trucksim;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Context;
import android.content.res.AssetManager;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.view.Surface;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.IOException;
import java.io.InputStream;
import java.util.HashMap;
import java.util.Map;

/**
 * Pure Android SDK Activity (zero external AndroidX dependencies).
 * Hosts the offline WebGL2 truck simulator over https://appassets.androidplatform.net/assets/www/
 * with hardware acceleration, immersive landscape edge-to-edge mode, native haptic feedback,
 * and smoothed accelerometer/gravity tilt steering.
 */
public class MainActivity extends Activity implements SensorEventListener {

    private static final String VIRTUAL_HOST = "appassets.androidplatform.net";
    private WebView webView;
    private SensorManager sensorManager;
    private Sensor accelSensor;
    private boolean tiltEnabled = false;
    private float smoothRoll = 0f;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode =
                    WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
            getWindow().setAttributes(lp);
        }

        sensorManager = (SensorManager) getSystemService(Context.SENSOR_SERVICE);
        if (sensorManager != null) {
            accelSensor = sensorManager.getDefaultSensor(Sensor.TYPE_GRAVITY);
            if (accelSensor == null) {
                accelSensor = sensorManager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
            }
        }

        final AssetManager assets = getAssets();
        webView = new WebView(this);
        webView.setLayerType(View.LAYER_TYPE_HARDWARE, null);
        webView.setVerticalScrollBarEnabled(false);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setOverScrollMode(View.OVER_SCROLL_NEVER);
        webView.setBackgroundColor(0xFF0B111A);

        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportZoom(false);

        webView.addJavascriptInterface(new TruckBridge(this), "AndroidBridge");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (VIRTUAL_HOST.equals(uri.getHost())) {
                    String path = uri.getPath();
                    if (path == null || path.equals("/") || path.equals("/assets/www/")) {
                        path = "/assets/www/index.html";
                    }
                    if (path.startsWith("/assets/")) {
                        String assetPath = path.substring("/assets/".length());
                        try {
                            InputStream stream = assets.open(assetPath);
                            String mime = guessMime(assetPath);
                            Map<String, String> headers = new HashMap<>();
                            headers.put("Access-Control-Allow-Origin", "*");
                            return new WebResourceResponse(mime, "UTF-8", 200, "OK", headers, stream);
                        } catch (IOException ignored) {
                            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", null, null);
                        }
                    }
                }
                // Block any accidental external network calls — 100% offline simulator!
                return new WebResourceResponse("text/plain", "UTF-8", 403, "Offline", null, null);
            }
        });

        setContentView(webView);
        hideSystemBars();
        webView.loadUrl("https://" + VIRTUAL_HOST + "/assets/www/index.html");
    }

    private static String guessMime(String path) {
        String lower = path.toLowerCase();
        if (lower.endsWith(".html")) return "text/html";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".wasm")) return "application/wasm";
        return "application/octet-stream";
    }

    private void hideSystemBars() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsetsController ctrl = getWindow().getInsetsController();
            if (ctrl != null) {
                ctrl.hide(WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars());
                ctrl.setSystemBarsBehavior(
                        WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
            }
        } else {
            //noinspection deprecation
            getWindow().getDecorView().setSystemUiVisibility(
                    View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                            | View.SYSTEM_UI_FLAG_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                            | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                            | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                            | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION
            );
        }
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) webView.onResume();
        if (tiltEnabled) registerTilt();
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (sensorManager != null) sensorManager.unregisterListener(this);
        if (webView != null) webView.onPause();
    }

    @Override
    protected void onDestroy() {
        if (sensorManager != null) sensorManager.unregisterListener(this);
        if (webView != null) webView.destroy();
        super.onDestroy();
    }

    private void registerTilt() {
        if (sensorManager != null && accelSensor != null) {
            sensorManager.registerListener(this, accelSensor, SensorManager.SENSOR_DELAY_GAME);
        }
    }

    @Override
    public void onSensorChanged(SensorEvent event) {
        if (!tiltEnabled) return;
        float gx = event.values[0];
        float gy = event.values[1];
        int rot = Surface.ROTATION_90;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && getDisplay() != null) {
            rot = getDisplay().getRotation();
        } else {
            //noinspection deprecation
            rot = getWindowManager().getDefaultDisplay().getRotation();
        }
        double rawDeg = (rot == Surface.ROTATION_270)
                ? Math.toDegrees(Math.atan2(-gy, -gx))
                : Math.toDegrees(Math.atan2(gy, gx));
        smoothRoll = smoothRoll * 0.8f + (float) rawDeg * 0.2f;
        final float safeRoll = Math.max(-45f, Math.min(45f, smoothRoll));
        runOnUiThread(() -> webView.evaluateJavascript(
                "window.__onNativeTilt && window.__onNativeTilt(" + safeRoll + ");", null));
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {
    }

    private class TruckBridge {
        private final Vibrator vibrator;

        TruckBridge(Context ctx) {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                VibratorManager vm = (VibratorManager) ctx.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                vibrator = (vm != null) ? vm.getDefaultVibrator() : null;
            } else {
                //noinspection deprecation
                vibrator = (Vibrator) ctx.getSystemService(Context.VIBRATOR_SERVICE);
            }
        }

        @JavascriptInterface
        public void hapticEvent(String type) {
            if (vibrator == null || !vibrator.hasVibrator()) return;
            long ms = 14;
            int amp = 90;
            if ("shift".equals(type)) { ms = 28; amp = 160; }
            else if ("bump".equals(type)) { ms = 42; amp = 210; }
            else if ("hitch".equals(type)) { ms = 85; amp = 255; }
            else if ("brake".equals(type)) { ms = 20; amp = 130; }
            else if ("door".equals(type)) { ms = 30; amp = 140; }
            else if ("warn".equals(type)) { ms = 60; amp = 220; }

            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                vibrator.vibrate(VibrationEffect.createOneShot(ms, amp));
            } else {
                //noinspection deprecation
                vibrator.vibrate(ms);
            }
        }

        @JavascriptInterface
        public void setTiltEnabled(final boolean enabled) {
            runOnUiThread(() -> {
                tiltEnabled = enabled;
                if (enabled) registerTilt();
                else if (sensorManager != null) sensorManager.unregisterListener(MainActivity.this);
            });
        }

        @JavascriptInterface
        public void exitApp() {
            runOnUiThread(MainActivity.this::finish);
        }
    }
}
