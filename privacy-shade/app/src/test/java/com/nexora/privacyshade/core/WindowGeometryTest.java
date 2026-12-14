package com.nexora.privacyshade.core;

import static org.junit.Assert.assertArrayEquals;

import org.junit.Test;

public class WindowGeometryTest {
    @Test public void centredStrip() {
        assertArrayEquals(new int[] {400, 600}, WindowGeometry.strip(1000, 0.5f, 20));
    }

    @Test public void stripStaysOnScreen() {
        assertArrayEquals(new int[] {0, 200}, WindowGeometry.strip(1000, 0f, 20));
        assertArrayEquals(new int[] {800, 1000}, WindowGeometry.strip(1000, 1f, 20));
        assertArrayEquals(new int[] {400, 600}, WindowGeometry.strip(1000, Float.NaN, 20));
        assertArrayEquals(new int[] {0, 0}, WindowGeometry.strip(0, 0.5f, 20));
    }
}
