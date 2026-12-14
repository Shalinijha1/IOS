package com.nexora.privacyshade;

import android.content.Context;
import android.content.SharedPreferences;

import java.util.HashSet;
import java.util.Set;

/** The settings, in one place. Every part of the app reads and writes them here. */
final class Prefs {
    static final String ON = "on";                       // the shade is on (by hand or from the tile)
    static final String LEVEL = "level";                 // privacy level, LEVEL_MIN..100
    static final String ADAPTIVE = "adaptive";           // follow the room's light
    static final String PATTERN = "pattern";             // PATTERN_NONE, PATTERN_LINES or PATTERN_GRAIN
    static final String WINDOW = "window";               // reading window: only a strip stays clear
    static final String WINDOW_HEIGHT = "window_height"; // the strip's height, HEIGHT_MIN..HEIGHT_MAX (% of the screen)
    static final String WINDOW_CENTER = "window_center"; // where the strip is, 0.0 (top) to 1.0 (bottom)
    static final String AUTO_APPS = "auto_apps";         // apps that turn the shade on by themselves
    static final String PASSWORD_AUTO = "password_auto"; // on while a password field has the focus
    static final String GUARD = "guard";                 // the shoulder-surfer alert (front camera)
    static final String GUARD_BLACKOUT = "guard_blackout"; // react with a black screen instead of a full shade

    static final int PATTERN_NONE = 0, PATTERN_LINES = 1, PATTERN_GRAIN = 2;
    static final int LEVEL_MIN = 5, LEVEL_DEFAULT = 60;
    static final int HEIGHT_MIN = 10, HEIGHT_MAX = 50, HEIGHT_DEFAULT = 22;

    private Prefs() {}

    static SharedPreferences get(Context c) {
        return c.getApplicationContext().getSharedPreferences("shade", Context.MODE_PRIVATE);
    }

    static boolean on(Context c) { return get(c).getBoolean(ON, false); }

    static void setOn(Context c, boolean on) { get(c).edit().putBoolean(ON, on).apply(); }

    /** 0..1 */
    static double level(SharedPreferences p) {
        return clamp(p.getInt(LEVEL, LEVEL_DEFAULT), LEVEL_MIN, 100) / 100.0;
    }

    static boolean adaptive(SharedPreferences p) { return p.getBoolean(ADAPTIVE, true); }

    static int pattern(SharedPreferences p) {
        return clamp(p.getInt(PATTERN, PATTERN_LINES), PATTERN_NONE, PATTERN_GRAIN);
    }

    static boolean window(SharedPreferences p) { return p.getBoolean(WINDOW, false); }

    static int windowHeight(SharedPreferences p) {
        return clamp(p.getInt(WINDOW_HEIGHT, HEIGHT_DEFAULT), HEIGHT_MIN, HEIGHT_MAX);
    }

    static float windowCenter(SharedPreferences p) {
        return Math.max(0f, Math.min(1f, p.getFloat(WINDOW_CENTER, 0.45f)));
    }

    static boolean passwordAuto(SharedPreferences p) { return p.getBoolean(PASSWORD_AUTO, true); }

    static boolean guard(SharedPreferences p) { return p.getBoolean(GUARD, false); }

    static boolean guardBlackout(SharedPreferences p) { return p.getBoolean(GUARD_BLACKOUT, false); }

    /** A copy: the set SharedPreferences returns must not be changed. */
    static Set<String> autoApps(SharedPreferences p) {
        return new HashSet<>(p.getStringSet(AUTO_APPS, new HashSet<>()));
    }

    static int clamp(int v, int lo, int hi) { return Math.max(lo, Math.min(hi, v)); }
}
