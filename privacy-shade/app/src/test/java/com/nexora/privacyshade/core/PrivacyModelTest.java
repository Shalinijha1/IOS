package com.nexora.privacyshade.core;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class PrivacyModelTest {
    private static final double XDPI = 450;

    @Test public void csfPeaksNearEightCyclesPerDegree() {
        double peak = 0, at = 0;
        for (double f = 0.5; f < 60; f += 0.1) {
            double s = PrivacyModel.csf(f);
            if (s > peak) { peak = s; at = f; }
        }
        assertEquals(1.0, peak, 0.05);
        assertTrue("peak at " + at, at > 6 && at < 10);
        assertTrue(PrivacyModel.csf(30) < PrivacyModel.csf(10));
    }

    @Test public void srgbEndpoints() {
        assertEquals(0, PrivacyModel.srgbToLinear(0), 1e-12);
        assertEquals(1, PrivacyModel.srgbToLinear(1), 1e-12);
        assertEquals(0.214, PrivacyModel.srgbToLinear(0.5), 0.001);
    }

    @Test public void onlookerSeesLettersAtMoreThanTwiceTheFrequency() {
        double you = PrivacyModel.letterFrequency(PrivacyModel.TEXT_SP, PrivacyModel.USER);
        double them = PrivacyModel.letterFrequency(PrivacyModel.TEXT_SP, PrivacyModel.ONLOOKER);
        assertEquals(10, you, 1.5);
        assertTrue(them > 2 * you);
    }

    @Test public void noShadeInTheDarkIsFullContrastHeadOn() {
        assertEquals(1, PrivacyModel.contrast(0, 0, 0, PrivacyModel.USER), 1e-9);
    }

    @Test public void levelZeroDrawsNothing() {
        assertTrue(PrivacyModel.params(0, 300, true, XDPI).isClear());
    }

    @Test public void userKeepsTheTargetReserve() {
        for (double level : new double[] {0.25, 0.5, 0.75, 1}) {
            ShadeParams p = PrivacyModel.params(level, 300, false, XDPI);
            PrivacyModel.Estimate e = PrivacyModel.estimate(p, 300);
            assertEquals("level " + level, PrivacyModel.targetReserve(level, 300), e.user, 0.05 * e.user);
        }
    }

    @Test public void higherLevelHidesMoreFromTheOnlooker() {
        double last = Double.MAX_VALUE;
        for (int i = 0; i <= 10; i++) {
            double o = PrivacyModel.estimate(PrivacyModel.params(i / 10.0, 300, true, XDPI), 300).onlooker;
            assertTrue("level " + i, o < last);
            last = o;
        }
    }

    @Test public void onlookerAlwaysSeesLessThanYou() {
        for (double lux : new double[] {0, 5, 300, 5000}) {
            for (double level = 0; level <= 1; level += 0.1) {
                PrivacyModel.Estimate e = PrivacyModel.estimate(PrivacyModel.params(level, lux, true, XDPI), lux);
                assertTrue(e.onlooker < e.user);
            }
        }
    }

    @Test public void fullLevelLeavesOnlookerNearThreshold() {
        PrivacyModel.Estimate e = PrivacyModel.estimate(PrivacyModel.params(1, 300, true, XDPI), 300);
        assertTrue("you: " + e.user, e.user >= 3);
        assertTrue("onlooker: " + e.onlooker, e.onlooker < 3);
        assertEquals(PrivacyModel.Legibility.EASY,
                PrivacyModel.legibility(PrivacyModel.estimate(ShadeParams.CLEAR, 300).onlooker));
    }

    @Test public void slightLevelIsGentle() {
        PrivacyModel.Estimate clear = PrivacyModel.estimate(ShadeParams.CLEAR, 300);
        PrivacyModel.Estimate slight = PrivacyModel.estimate(PrivacyModel.params(0.05, 300, true, XDPI), 300);
        assertTrue(slight.user > 0.85 * clear.user);
        assertEquals(4, PrivacyModel.targetReserve(1, 300), 1e-9);
    }

    @Test public void brightRoomDimsLessThanDarkRoom() {
        assertTrue(PrivacyModel.dim(0.8, 5000, true) < PrivacyModel.dim(0.8, 5, true));
        assertEquals(PrivacyModel.dim(0.8, 5000, false), PrivacyModel.dim(0.8, 5, false), 1e-12);
    }

    @Test public void maskPeriodIsSensibleAcrossScreens() {
        for (double dpi : new double[] {120, 300, 450, 600, 900}) {
            float p = PrivacyModel.maskPeriodPx(dpi);
            assertTrue(p >= 2 && p <= 24);
        }
        assertTrue(PrivacyModel.maskPeriodPx(600) > PrivacyModel.maskPeriodPx(300));
    }

    @Test public void missingLuxFallsBackToDefault() {
        ShadeParams a = PrivacyModel.params(0.6, Double.NaN, true, XDPI);
        ShadeParams b = PrivacyModel.params(0.6, PrivacyModel.DEFAULT_LUX, true, XDPI);
        assertEquals(b.overlayArgb(), a.overlayArgb());
    }
}
