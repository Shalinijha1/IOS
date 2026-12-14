package com.nexora.privacyshade.core;

import java.util.HashSet;
import java.util.Set;

/**
 * Follows which app is on screen. The notification shade, the keyboard and this app itself open
 * windows too, but they must not change the answer: a keyboard popping up over your banking app is
 * still your banking app.
 */
public final class ForegroundTracker {
    private final Set<String> ignored = new HashSet<>();
    private String current = "";

    public void ignore(String pkg) {
        if (pkg != null) ignored.add(pkg);
    }

    /** @return true when the app on screen changed */
    public boolean onWindowChanged(CharSequence pkg) {
        if (pkg == null) return false;
        String p = pkg.toString();
        if (p.isEmpty() || ignored.contains(p) || p.equals(current)) return false;
        current = p;
        return true;
    }

    public String current() {
        return current;
    }

    public boolean isIgnored(CharSequence pkg) {
        return pkg == null || ignored.contains(pkg.toString());
    }
}
