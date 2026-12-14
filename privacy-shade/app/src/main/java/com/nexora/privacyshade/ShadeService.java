package com.nexora.privacyshade;

import android.accessibilityservice.AccessibilityService;
import android.content.ComponentName;
import android.content.SharedPreferences;
import android.content.res.Configuration;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.drawable.GradientDrawable;
import android.os.Build;
import android.service.quicksettings.TileService;
import android.util.DisplayMetrics;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.WindowManager;
import android.view.accessibility.AccessibilityEvent;
import android.view.inputmethod.InputMethodInfo;
import android.view.inputmethod.InputMethodManager;

import java.util.HashSet;
import java.util.Set;

/**
 * Keeps the shade over every app. It is an accessibility service for two reasons: its windows sit
 * above other apps and Android lets taps pass through them (a normal "draw over apps" window that
 * dark would block them on Android 12 and newer), and it learns which app is open, so the shade can
 * turn on by itself in the apps chosen in the settings. It reads no screen content.
 */
public final class ShadeService extends AccessibilityService
        implements SharedPreferences.OnSharedPreferenceChangeListener {

    private static volatile boolean running;

    /** True while Android has the service turned on. */
    static boolean isRunning() { return running; }

    private WindowManager wm;
    private SharedPreferences prefs;
    private ShadeView shade;
    private WindowManager.LayoutParams shadeLp;
    private View handle;
    private WindowManager.LayoutParams handleLp;
    private String foregroundApp = "";
    private final Set<String> ignoredApps = new HashSet<>();

    @Override
    protected void onServiceConnected() {
        running = true;
        wm = getSystemService(WindowManager.class);
        prefs = Prefs.get(this);
        prefs.registerOnSharedPreferenceChangeListener(this);
        // Opening the notification shade, the keyboard or this app must not change the shade's state.
        ignoredApps.add(getPackageName());
        ignoredApps.add("com.android.systemui");
        InputMethodManager imm = getSystemService(InputMethodManager.class);
        if (imm != null) {
            for (InputMethodInfo info : imm.getInputMethodList()) ignoredApps.add(info.getPackageName());
        }
        update();
        refreshTile();
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return;
        CharSequence pkg = event.getPackageName();
        if (pkg == null || ignoredApps.contains(pkg.toString())) return;
        if (pkg.toString().equals(foregroundApp)) return;
        foregroundApp = pkg.toString();
        update();
    }

    @Override
    public void onInterrupt() {}

    @Override
    public void onSharedPreferenceChanged(SharedPreferences p, String key) {
        update();
        if (Prefs.ON.equals(key)) refreshTile();
    }

    @Override
    public void onConfigurationChanged(Configuration newConfig) {
        super.onConfigurationChanged(newConfig);
        // turned sideways or back: the shade takes the new screen size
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
        removeHandle();
        removeShade();
        refreshTile();
        super.onDestroy();
    }

    /** Shows, hides or restyles the shade to match the settings and the app on screen. */
    private void update() {
        boolean show = prefs.getBoolean(Prefs.ON, false)
                || Prefs.autoApps(prefs).contains(foregroundApp);
        if (!show) {
            removeHandle();
            removeShade();
            return;
        }
        if (shade == null) addShade();
        boolean window = prefs.getBoolean(Prefs.WINDOW, false);
        shade.configure(Prefs.strength(prefs), Prefs.pattern(prefs), window,
                Prefs.windowHeight(prefs), Prefs.windowCenter(prefs));
        if (window) {
            if (handle == null) addHandle();
            shade.post(this::placeHandle);
        } else {
            removeHandle();
        }
    }

    private void addShade() {
        shade = new ShadeView(this);
        shadeLp = new WindowManager.LayoutParams(
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                        | WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                        | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT);
        shadeLp.gravity = Gravity.TOP | Gravity.START;
        shadeLp.layoutInDisplayCutoutMode = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                ? WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS
                : WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) shadeLp.setFitInsetsTypes(0);
        shadeLp.setTitle("Privacy Shade");
        sizeToScreen(shadeLp);
        wm.addView(shade, shadeLp);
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
    }

    /** The reading window's handle: a small tab on the right edge you drag up and down. */
    private void addHandle() {
        float d = getResources().getDisplayMetrics().density;
        handle = new View(this);
        GradientDrawable pill = new GradientDrawable();
        pill.setColor(0xCC6EA8FF);
        pill.setStroke(Math.round(1.5f * d), 0xFFFFFFFF);
        pill.setCornerRadius(12 * d);
        handle.setBackground(pill);
        handle.setContentDescription("Move the reading window");
        handleLp = new WindowManager.LayoutParams(
                Math.round(22 * d), Math.round(64 * d),
                WindowManager.LayoutParams.TYPE_ACCESSIBILITY_OVERLAY,
                WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                        | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN
                        | WindowManager.LayoutParams.FLAG_LAYOUT_NO_LIMITS,
                PixelFormat.TRANSLUCENT);
        handleLp.gravity = Gravity.TOP | Gravity.END;
        handleLp.x = Math.round(2 * d);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) handleLp.setFitInsetsTypes(0);
        handleLp.setTitle("Privacy Shade handle");
        handle.setOnTouchListener(new View.OnTouchListener() {
            float startRawY, startCenter;

            @Override
            public boolean onTouch(View v, MotionEvent e) {
                if (shade == null || shade.getHeight() == 0) return false;
                switch (e.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        startRawY = e.getRawY();
                        startCenter = shade.windowCenter();
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        shade.setWindowCenter(startCenter + (e.getRawY() - startRawY) / shade.getHeight());
                        placeHandle();
                        return true;
                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        // remembered for next time (this also calls update(), which changes nothing)
                        prefs.edit().putFloat(Prefs.WINDOW_CENTER, shade.windowCenter()).apply();
                        v.performClick();
                        return true;
                    default:
                        return false;
                }
            }
        });
        wm.addView(handle, handleLp);
    }

    /** Puts the handle beside the middle of the clear strip. */
    private void placeHandle() {
        if (handle == null || shade == null || shade.getHeight() == 0) return;
        int[] b = shade.windowBounds();
        handleLp.y = (b[0] + b[1]) / 2 - handleLp.height / 2;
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
