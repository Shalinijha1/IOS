package com.nexora.privacyshade;

import android.accessibilityservice.AccessibilityService;
import android.content.ComponentName;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.drawable.GradientDrawable;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.service.quicksettings.TileService;
import android.util.DisplayMetrics;
import android.util.Log;
import android.view.GestureDetector;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.inputmethod.InputMethodInfo;
import android.view.inputmethod.InputMethodManager;

import com.nexora.privacyshade.core.ForegroundTracker;
import com.nexora.privacyshade.core.PrivacyModel;
import com.nexora.privacyshade.core.ShadeParams;
import com.nexora.privacyshade.core.Triggers;

/**
 * Keeps the shade over every app. It is an accessibility service because its windows sit above other
 * apps (the keyboard included) and Android lets taps pass through them, where a dark normal
 * "draw over apps" window would block them on Android 12 and newer. It also learns which app is open
 * and whether a password field has the focus, so the shade can turn on by itself. It reads no text
 * and no screen content (canRetrieveWindowContent is false).
 */
public final class ShadeService extends AccessibilityService
        implements SharedPreferences.OnSharedPreferenceChangeListener, ShadeBus.Listener, SensorEventListener {

    static final String TAG = "PrivacyShade";
    private static final String SHADE_TITLE = "Privacy Shade";

    private static volatile boolean running;

    /** True while Android has the service turned on. */
    static boolean isRunning() { return running; }

    private WindowManager wm;
    private SharedPreferences prefs;
    private SensorManager sensors;
    private Sensor lightSensor;
    private boolean lightListening;
    private float smoothedLux = Float.NaN, appliedLux = Float.NaN;

    private ShadeView shade;
    private WindowManager.LayoutParams shadeLp;
    private View handle;
    private WindowManager.LayoutParams handleLp;

    private final ForegroundTracker tracker = new ForegroundTracker();
    private boolean passwordFocused;
    private Triggers.Mode mode = Triggers.Mode.HIDDEN;

    @Override
    protected void onServiceConnected() {
        running = true;
        wm = getSystemService(WindowManager.class);
        prefs = Prefs.get(this);
        sensors = getSystemService(SensorManager.class);
        lightSensor = sensors == null ? null : sensors.getDefaultSensor(Sensor.TYPE_LIGHT);
        prefs.registerOnSharedPreferenceChangeListener(this);
        ShadeBus.add(this);
        // The notification shade, the keyboard and this app open windows too: they don't change the app on screen.
        tracker.ignore(getPackageName());
        tracker.ignore("com.android.systemui");
        InputMethodManager imm = getSystemService(InputMethodManager.class);
        if (imm != null) {
            for (InputMethodInfo info : imm.getInputMethodList()) tracker.ignore(info.getPackageName());
        }
        Log.i(TAG, "service connected");
        update();
        refreshTile();
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        switch (event.getEventType()) {
            case AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED:
                if (tracker.onWindowChanged(event.getPackageName())) {
                    passwordFocused = false; // a new app or screen: whatever had the focus is gone
                    update();
                }
                break;
            case AccessibilityEvent.TYPE_VIEW_FOCUSED:
                if (tracker.isIgnored(event.getPackageName())) break;
                boolean pw = event.isPassword();
                if (pw != passwordFocused) {
                    passwordFocused = pw;
                    update();
                }
                break;
            default:
                break;
        }
    }

    @Override
    public void onInterrupt() {}

    @Override
    public void onSharedPreferenceChanged(SharedPreferences p, String key) {
        update();
        if (Prefs.ON.equals(key)) refreshTile();
    }

    @Override
    public void onBusChanged() {
        update();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        // turned sideways or back, or a foldable opened: the shade takes the new screen size
        if (shade != null) {
            sizeToScreen(shadeLp);
            wm.updateViewLayout(shade, shadeLp);
            shade.post(this::placeHandle);
        }
    }

    @Override
    public void onDestroy() {
        running = false;
        if (prefs != null) prefs.unregisterOnSharedPreferenceChangeListener(this);
        ShadeBus.remove(this);
        listenToLight(false);
        removeHandle();
        removeShade();
        refreshTile();
        Log.i(TAG, "service destroyed");
        super.onDestroy();
    }

    // ---- the state -----------------------------------------------------------------------------

    /** Shows, hides or restyles the shade to match the settings, the app on screen and the guard. */
    private void update() {
        Triggers.Inputs in = new Triggers.Inputs();
        in.manualOn = prefs.getBoolean(Prefs.ON, false);
        in.inAutoApp = Prefs.autoApps(prefs).contains(tracker.current());
        in.passwordAuto = Prefs.passwordAuto(prefs);
        in.passwordFocused = passwordFocused;
        in.onlookerAlert = ShadeBus.guardAlert();
        in.blackoutOnAlert = Prefs.guardBlackout(prefs);
        in.panic = ShadeBus.panic();
        Triggers.Mode next = Triggers.decide(in);
        if (next != mode) {
            Log.i(TAG, "mode " + mode + " -> " + next);
            if (in.onlookerAlert && !in.panic && (mode == Triggers.Mode.HIDDEN || mode == Triggers.Mode.SHADE)) {
                buzz();
            }
            mode = next;
        }

        if (mode == Triggers.Mode.HIDDEN) {
            listenToLight(false);
            removeHandle();
            removeShade();
            return;
        }
        boolean adaptive = Prefs.adaptive(prefs);
        listenToLight(adaptive && mode != Triggers.Mode.BLACKOUT);
        if (shade == null) addShade();

        ShadeParams params;
        boolean window = false;
        CharSequence message = null;
        double xdpi = xdpi();
        switch (mode) {
            case BLACKOUT:
                params = ShadeParams.BLACKOUT;
                message = getText(in.panic ? R.string.message_panic : R.string.message_onlooker);
                break;
            case BOOST:
                params = PrivacyModel.params(1, lux(), adaptive, xdpi);
                message = getText(R.string.message_onlooker);
                break;
            default:
                params = PrivacyModel.params(Prefs.level(prefs), lux(), adaptive, xdpi);
                window = Prefs.window(prefs);
                break;
        }
        shade.configure(params, Prefs.pattern(prefs), window, Prefs.windowHeight(prefs),
                Prefs.windowCenter(prefs), message);
        appliedLux = smoothedLux;

        // the handle moves the reading window, and is the way out of the panic black-out
        if (window || in.panic) {
            if (handle == null) addHandle();
            shade.post(this::placeHandle);
        } else {
            removeHandle();
        }
    }

    private double lux() {
        return Float.isNaN(smoothedLux) ? Double.NaN : smoothedLux;
    }

    /** The screen's real pixel density: some phones report a wrong xdpi, so it is checked against densityDpi. */
    private double xdpi() {
        DisplayMetrics m = getResources().getDisplayMetrics();
        return m.xdpi >= 0.6f * m.densityDpi && m.xdpi <= 1.6f * m.densityDpi ? m.xdpi : m.densityDpi;
    }

    private void buzz() {
        Vibrator v = getSystemService(Vibrator.class);
        if (v != null && v.hasVibrator()) v.vibrate(VibrationEffect.createOneShot(60, VibrationEffect.DEFAULT_AMPLITUDE));
    }

    // ---- room light ----------------------------------------------------------------------------

    private void listenToLight(boolean on) {
        if (sensors == null || lightSensor == null || on == lightListening) return;
        lightListening = on;
        if (on) sensors.registerListener(this, lightSensor, SensorManager.SENSOR_DELAY_NORMAL);
        else sensors.unregisterListener(this);
    }

    @Override
    public void onSensorChanged(SensorEvent e) {
        float lux = Math.max(0, e.values[0]);
        // smoothed, so a passing shadow doesn't pump the shade
        smoothedLux = Float.isNaN(smoothedLux) ? lux : smoothedLux + 0.2f * (lux - smoothedLux);
        ShadeBus.setLux(smoothedLux);
        // redrawn only when the light changed by more than about a quarter (in log terms), so it never flickers
        if (Float.isNaN(appliedLux)
                || Math.abs(Math.log((smoothedLux + 1) / (appliedLux + 1))) > 0.25) {
            update();
        }
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {}

    // ---- windows -------------------------------------------------------------------------------

    private void addShade() {
        shade = new ShadeView(this);
        shadeLp = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                        | WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                        | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS
                        | WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,
                PixelFormat.TRANSLUCENT);
        shadeLp.gravity = Gravity.TOP | Gravity.START;
        shadeLp.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) shadeLp.setFitInsetsTypes(0);
        shadeLp.setTitle(SHADE_TITLE);
        sizeToScreen(shadeLp);
        wm.addView(shade, shadeLp);
        Log.i(TAG, "shade shown " + shadeLp.width + "x" + shadeLp.height);
    }

    /** The whole screen, status bar and navigation bar included. */
    @SuppressWarnings("deprecation")
    private void sizeToScreen(WindowManager.LayoutParams lp) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            Rect b = wm.getMaximumWindowMetrics().getBounds();
            lp.width = b.width();
            lp.height = b.height();
        } else {
            DisplayMetrics m = new DisplayMetrics();
            wm.getDefaultDisplay().getRealMetrics(m);
            lp.width = m.widthPixels;
            lp.height = m.heightPixels;
        }
        lp.x = 0;
        lp.y = 0;
    }

    private void removeShade() {
        if (shade == null) return;
        try {
            wm.removeView(shade);
        } catch (RuntimeException ignored) {
            // already gone with the service's window token
        }
        shade = null;
        Log.i(TAG, "shade hidden");
    }

    /**
     * The handle: a small tab on the right edge. Drag it to move the reading window; double-tap it to
     * black the screen out at once, and again to bring it back.
     */
    private void addHandle() {
        float d = getResources().getDisplayMetrics().density;
        handle = new View(this);
        GradientDrawable pill = new GradientDrawable();
        pill.setColor(0xCC6EA8FF);
        pill.setStroke(Math.round(1.5f * d), 0xFFFFFFFF);
        pill.setCornerRadius(12 * d);
        handle.setBackground(pill);
        handle.setContentDescription(getText(R.string.handle_description));
        // 48 dp of touch height (Android's minimum touch target), drawn 64 dp tall
        handleLp = new WindowManager.LayoutParams(
                Math.round(24 * d), Math.round(64 * d),
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                        | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT);
        handleLp.gravity = Gravity.TOP | Gravity.END;
        handleLp.x = Math.round(2 * d);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) handleLp.setFitInsetsTypes(0);
        handleLp.setTitle(SHADE_TITLE + " handle");

        GestureDetector gestures = new GestureDetector(this, new GestureDetector.SimpleOnGestureListener() {
            float startCenter;

            @Override
            public boolean onDown(MotionEvent e) {
                if (shade != null) startCenter = shade.windowCenter();
                return true;
            }

            @Override
            public boolean onScroll(MotionEvent down, MotionEvent e, float dx, float dy) {
                if (shade == null || shade.getHeight() == 0 || down == null) return false;
                shade.setWindowCenter(startCenter + (e.getRawY() - down.getRawY()) / shade.getHeight());
                placeHandle();
                return true;
            }

            @Override
            public boolean onDoubleTap(MotionEvent e) {
                handle.performHapticFeedback(HapticFeedbackConstants.LONG_PRESS);
                ShadeBus.setPanic(!ShadeBus.panic());
                return true;
            }
        });
        handle.setOnTouchListener((v, e) -> {
            boolean used = gestures.onTouchEvent(e);
            int action = e.getActionMasked();
            if ((action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) && shade != null) {
                // remembered for next time (this also calls update(), which changes nothing)
                prefs.edit().putFloat(Prefs.WINDOW_CENTER, shade.windowCenter()).apply();
                if (action == MotionEvent.ACTION_UP) v.performClick();
            }
            return used;
        });
        wm.addView(handle, handleLp);
    }

    /** Puts the handle beside the middle of the clear strip, or the middle of the screen when blacked out. */
    private void placeHandle() {
        if (handle == null || shade == null || shade.getHeight() == 0) return;
        int[] b = shade.windowBounds();
        int middle = Prefs.window(prefs) && mode == Triggers.Mode.SHADE ? (b[0] + b[1]) / 2 : shade.getHeight() / 2;
        handleLp.y = middle - handleLp.height / 2;
        try {
            wm.updateViewLayout(handle, handleLp);
        } catch (RuntimeException ignored) {
            // the handle was removed in between
        }
    }

    private void removeHandle() {
        if (handle == null) return;
        try {
            wm.removeView(handle);
        } catch (RuntimeException ignored) {
            // already gone
        }
        handle = null;
    }

    private void refreshTile() {
        try {
            TileService.requestListeningState(this, new ComponentName(this, ShadeTileService.class));
        } catch (RuntimeException ignored) {
            // the tile isn't in Quick Settings
        }
    }
}
