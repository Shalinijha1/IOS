package com.nexora.privacyshade.core;

/**
 * Turns noisy per-frame face counts into a steady alert. It goes on when an onlooker is seen in
 * {@code needed} of the last {@code window} frames (one stray frame is not enough), and goes off only
 * after {@code releaseMs} with no onlooker (a head turning away for a moment doesn't flash the screen).
 */
public final class GuardLogic {
    private final boolean[] recent;
    private final int needed;
    private final long releaseMs;
    private int next, filled;
    private boolean alert;
    private long lastSeenMs;

    public GuardLogic(int window, int needed, long releaseMs) {
        if (window < 1 || needed < 1 || needed > window) throw new IllegalArgumentException();
        this.recent = new boolean[window];
        this.needed = needed;
        this.releaseMs = releaseMs;
    }

    /** The defaults: 2 of the last 3 frames on, 3 seconds off. */
    public static GuardLogic standard() {
        return new GuardLogic(3, 2, 3000);
    }

    /** @return whether the alert is on after this frame */
    public boolean onFrame(boolean onlookerSeen, long nowMs) {
        recent[next] = onlookerSeen;
        next = (next + 1) % recent.length;
        filled = Math.min(filled + 1, recent.length);
        if (onlookerSeen) lastSeenMs = nowMs;
        int positives = 0;
        for (int i = 0; i < filled; i++) if (recent[i]) positives++;
        if (positives >= needed) alert = true;
        else if (alert && nowMs - lastSeenMs >= releaseMs) alert = false;
        return alert;
    }

    public boolean alert() {
        return alert;
    }

    public void reset() {
        java.util.Arrays.fill(recent, false);
        next = filled = 0;
        alert = false;
    }
}
