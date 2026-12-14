package com.nexora.privacyshade.core;

import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class GuardLogicTest {
    @Test public void oneStrayFrameIsIgnored() {
        GuardLogic g = GuardLogic.standard();
        assertFalse(g.onFrame(true, 0));
        assertFalse(g.onFrame(false, 400));
        assertFalse(g.onFrame(false, 800));
        assertFalse(g.onFrame(false, 1200));
    }

    @Test public void twoOfThreeTriggersThenHoldsThenReleases() {
        GuardLogic g = GuardLogic.standard();
        g.onFrame(true, 0);
        assertTrue(g.onFrame(true, 400));
        assertTrue(g.onFrame(false, 800));
        assertTrue(g.onFrame(false, 1200));
        assertTrue(g.onFrame(false, 3000));
        assertFalse(g.onFrame(false, 3400));
    }

    @Test public void seenAgainKeepsItOn() {
        GuardLogic g = GuardLogic.standard();
        g.onFrame(true, 0);
        g.onFrame(true, 400);
        g.onFrame(false, 2000);
        g.onFrame(true, 2900);
        assertTrue(g.onFrame(false, 5000));
        assertFalse(g.onFrame(false, 6000));
    }

    @Test public void resetClears() {
        GuardLogic g = GuardLogic.standard();
        g.onFrame(true, 0);
        g.onFrame(true, 1);
        g.reset();
        assertFalse(g.alert());
        assertFalse(g.onFrame(true, 2));
    }

    @Test(expected = IllegalArgumentException.class)
    public void neededCannotExceedWindow() {
        new GuardLogic(2, 3, 0);
    }
}
