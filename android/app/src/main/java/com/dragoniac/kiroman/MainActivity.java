package com.dragoniac.kiroman;

import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.view.Display;
import android.view.OrientationEventListener;
import android.view.Surface;
import android.view.WindowManager;
import android.webkit.WebView;

import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.BridgeActivity;

/**
 * Kiroman Android shell (Requirement 20).
 *
 * The screen is locked to the device's natural orientation in the manifest,
 * so the maze stays fixed to the screen. This activity reports how the
 * device is physically turned, and the web layer turns the characters and
 * UI upright. It also runs full screen and keeps the screen on.
 */
public class MainActivity extends BridgeActivity {

    /** Readings are rounded to this many degrees before being sent. */
    private static final int STEP_DEGREES = 5;
    /**
     * The last reading is re-sent this often. OrientationEventListener only
     * reports changes, so without this a phone held still (or lying flat)
     * would never tell a freshly loaded page how it is turned.
     */
    private static final long RESEND_MS = 1000;

    private OrientationEventListener orientationListener;
    private final Handler handler = new Handler(Looper.getMainLooper());
    /** Last reading; starts as "flat" (-1), which the web layer ignores. */
    private int lastValue = -1;
    private final Runnable resend = new Runnable() {
        @Override
        public void run() {
            dispatchRotation(lastValue);
            handler.postDelayed(this, RESEND_MS);
        }
    };

    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        hideSystemBars();
        orientationListener = new OrientationEventListener(this) {
            @Override
            public void onOrientationChanged(int degrees) {
                sendRotation(degrees);
            }
        };
    }

    @Override
    public void onResume() {
        super.onResume();
        hideSystemBars();
        if (orientationListener != null && orientationListener.canDetectOrientation()) {
            orientationListener.enable();
        }
        handler.removeCallbacks(resend);
        handler.postDelayed(resend, RESEND_MS);
    }

    @Override
    public void onPause() {
        if (orientationListener != null) orientationListener.disable();
        handler.removeCallbacks(resend);
        super.onPause();
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) hideSystemBars();
    }

    /** Hides the status and navigation bars; an edge swipe shows them briefly. */
    private void hideSystemBars() {
        WindowInsetsControllerCompat controller =
                WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        controller.setSystemBarsBehavior(
                WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE);
        controller.hide(WindowInsetsCompat.Type.systemBars());
    }

    /**
     * Sends the device rotation to the web layer as the window event
     * `kiroman-device-rotation` (detail: degrees clockwise from natural, or
     * -1 while the device lies flat). The web layer snaps it to 0/90/180/270
     * with hysteresis.
     *
     * The display rotation is added so that, where Android ignores the
     * orientation lock (large screens on Android 16+), content the system has
     * already rotated is not turned a second time.
     */
    private void sendRotation(int degrees) {
        int value;
        if (degrees == OrientationEventListener.ORIENTATION_UNKNOWN) {
            value = -1;
        } else {
            value = ((degrees + displayRotationDegrees()) % 360) / STEP_DEGREES * STEP_DEGREES;
        }
        if (value == lastValue) return;
        lastValue = value;
        dispatchRotation(value);
    }

    /** Fires the `kiroman-device-rotation` window event in the WebView. */
    private void dispatchRotation(int value) {
        if (getBridge() == null) return;
        final WebView webView = getBridge().getWebView();
        if (webView == null) return;
        final String js = "window.dispatchEvent(new CustomEvent('kiroman-device-rotation', { detail: "
                + value + " }))";
        webView.post(() -> webView.evaluateJavascript(js, null));
    }

    /** Current display rotation in degrees (0 when the orientation lock holds). */
    private int displayRotationDegrees() {
        Display display = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                ? getDisplay()
                : getWindowManager().getDefaultDisplay();
        if (display == null) return 0;
        switch (display.getRotation()) {
            case Surface.ROTATION_90:
                return 90;
            case Surface.ROTATION_180:
                return 180;
            case Surface.ROTATION_270:
                return 270;
            default:
                return 0;
        }
    }
}
