package com.nexora.privacyshade.core;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class FaceFilterTest {
    @Test public void youAloneIsNoOnlooker() {
        assertEquals(0, FaceFilter.onlookers(new float[] {40}, new float[] {0.6f}, 1, 240));
    }

    @Test public void secondClearFaceIsAnOnlooker() {
        assertEquals(1, FaceFilter.onlookers(new float[] {40, 20}, new float[] {0.6f, 0.5f}, 2, 240));
    }

    @Test public void weakOrTinyFacesDontCount() {
        // 240 px wide: faces with eyes under 9.6 px apart are far in the background
        assertEquals(0, FaceFilter.onlookers(new float[] {40, 5, 30}, new float[] {0.6f, 0.9f, 0.2f}, 3, 240));
    }

    @Test public void onlyCountedFacesAreRead() {
        assertEquals(0, FaceFilter.onlookers(new float[] {40, 40}, new float[] {0.6f, 0.6f}, 1, 240));
    }
}
