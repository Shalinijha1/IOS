package com.nexora.privacyshade.core;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

public class ForegroundTrackerTest {
    @Test public void keyboardAndSystemUiDontChangeTheApp() {
        ForegroundTracker t = new ForegroundTracker();
        t.ignore("com.android.systemui");
        t.ignore("com.example.keyboard");
        assertTrue(t.onWindowChanged("com.bank"));
        assertFalse(t.onWindowChanged("com.example.keyboard"));
        assertFalse(t.onWindowChanged("com.android.systemui"));
        assertEquals("com.bank", t.current());
        assertFalse(t.onWindowChanged("com.bank"));
        assertTrue(t.onWindowChanged("com.launcher"));
        assertFalse(t.onWindowChanged(null));
        assertFalse(t.onWindowChanged(""));
        assertEquals("com.launcher", t.current());
    }
}
