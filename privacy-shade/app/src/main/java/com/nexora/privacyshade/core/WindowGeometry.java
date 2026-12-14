package com.nexora.privacyshade.core;

/** Where the reading window's clear strip is, kept on the screen whatever its centre and height. */
public final class WindowGeometry {
    private WindowGeometry() {}

    /** @return {top, bottom} in pixels */
    public static int[] strip(int screenHeight, float center, int heightPercent) {
        int h = Math.max(0, screenHeight);
        int size = Math.round(h * Math.max(1, Math.min(100, heightPercent)) / 100f);
        float c = Float.isNaN(center) ? 0.5f : Math.max(0f, Math.min(1f, center));
        int top = Math.round(c * h - size / 2f);
        top = Math.max(0, Math.min(h - size, top));
        return new int[] {top, top + size};
    }
}
