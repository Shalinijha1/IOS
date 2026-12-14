package com.nexora.privacyshade;

import android.content.Context;
import android.content.SharedPreferences;

import java.util.HashSet;
import java.util.Set;

/** The settings, in one place. Every part of the app reads and writes them here. */
final class Prefs {
    static final String ON = "on";                       // the shade is on (by hand or from the tile)
    static final String STRENGTH = "strength";           // how dark, 10 to 95 (percent)
    static final String PATTERN = "pattern";             // PATTERN_PLAIN, PATTERN_LINES or PATTERN_NOISE
    static final String WINDOW = "window";               // reading window: only a strip stays clear
    static final String WINDOW_HEIGHT = "window_height"; // the strip's height, 10 to 50 (% of the screen)
    static final String WINDOW_CENTER = "window_center"; // where the strip is, 0.0 (top) to 1.0 (bottom)
    static final String AUTO_APPS = "auto_apps";         // apps that turn the shade on by themselves

    static final int PATTERN_PLAIN = 0;
    static final int PATTERN_LINES = 1;
    static final int PATTERN_NOISE = 2;

    static final int STRENGTH_MIN = 10, STRENGTH_MAX = 95, STRENGTH_DEFAULT = 65;
    static final int HEIGHT_MIN = 10, HEIGHT_MAX = 50, HEIGHT_DEFAULT = 22;

    private Prefs() {}

    static SharedPreferences get(Context c) {
        return c.getApplicationContext().getSharedPreferences("shade", Context.MODE_PRIVATE);
    }

    static boolean on(Context c) { return get(c).getBoolean(ON, false); }

    static void setOn(Context c, boolean on) { get(c).edit().putBoolean(ON, on).apply(); }

    static int strength(SharedPreferences p) {
        return clamp(p.getInt(STRENGTH, STRENGTH_DEFAULT), STRENGTH_MIN, STRENGTH_MAX);
    }

    static int pattern(SharedPreferences p) {
        return clamp(p.getInt(PATTERN, PATTERN_LINES), PATTERN_PLAIN, PATTERN_NOISE);
    }

    static int windowHeight(SharedPreferences p) {
        return clamp(p.getInt(WINDOW_HEIGHT, HEIGHT_DEFAULT), HEIGHT_MIN, HEIGHT_MAX);
    }

    static float windowCenter(SharedPreferences p) {
        return Math.max(0f, Math.min(1f, p.getFloat(WINDOW_CENTER, 0.45f)));
    }

    /** A copy: the set SharedPreferences returns must not be changed. */
    static Set<String> autoApps(SharedPreferences p) {
        return new HashSet<>(p.getStringSet(AUTO_APPS, new HashSet<>()));
    }

    static int clamp(int v, int lo, int hi) { return Math.max(lo, Math.min(hi, v)); }
}
