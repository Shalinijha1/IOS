package com.nexora.privacyshade.core;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class ShadeParamsTest {
    /** One folded layer must give the same pixels as the veil then the black layer, drawn separately. */
    @Test public void foldedLayerMatchesTwoLayers() {
        double[] values = {0, 0.2, 0.5, 0.9};
        for (double v : values) {
            for (double d : values) {
                int argb = ShadeParams.of(v, d, 0, 4).overlayArgb();
                double a = (argb >>> 24) / 255.0, g = (argb & 0xFF) / 255.0;
                for (double content : new double[] {0, 0.3, 1}) {
                    double twoLayers = (1 - d) * ((1 - v) * content + v * PrivacyModel.VEIL_GRAY);
                    double oneLayer = (1 - a) * content + a * g;
                    assertEquals("v=" + v + " d=" + d + " c=" + content, twoLayers, oneLayer, 0.006);
                }
            }
        }
    }

    @Test public void clearAndBlackout() {
        assertTrue(ShadeParams.CLEAR.isClear());
        assertEquals(0xFF000000, ShadeParams.BLACKOUT.overlayArgb());
    }

    @Test public void valuesAreClamped() {
        ShadeParams p = ShadeParams.of(-1, 2, Double.NaN, 0);
        assertEquals(0, p.veil, 0);
        assertEquals(1, p.dim, 0);
        assertEquals(0, p.maskAlpha, 0);
        assertEquals(2, p.maskPeriodPx, 0);
    }
}
