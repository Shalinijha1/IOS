package com.nexora.privacyshade.core;

import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class TriggersTest {
    private static Triggers.Mode decide(boolean manual, boolean app, boolean pwAuto, boolean pwFocused,
                                        boolean alert, boolean blackout, boolean panic) {
        Triggers.Inputs in = new Triggers.Inputs();
        in.manualOn = manual;
        in.inAutoApp = app;
        in.passwordAuto = pwAuto;
        in.passwordFocused = pwFocused;
        in.onlookerAlert = alert;
        in.blackoutOnAlert = blackout;
        in.panic = panic;
        return Triggers.decide(in);
    }

    @Test public void nothingOnIsHidden() {
        assertEquals(Triggers.Mode.HIDDEN, decide(false, false, true, false, false, false, false));
    }

    @Test public void eachTriggerShowsTheShade() {
        assertEquals(Triggers.Mode.SHADE, decide(true, false, false, false, false, false, false));
        assertEquals(Triggers.Mode.SHADE, decide(false, true, false, false, false, false, false));
        assertEquals(Triggers.Mode.SHADE, decide(false, false, true, true, false, false, false));
    }

    @Test public void passwordOnlyWhenItsOptionIsOn() {
        assertEquals(Triggers.Mode.HIDDEN, decide(false, false, false, true, false, false, false));
    }

    @Test public void onlookerOverridesEvenWhenOff() {
        assertEquals(Triggers.Mode.BOOST, decide(false, false, false, false, true, false, false));
        assertEquals(Triggers.Mode.BLACKOUT, decide(false, false, false, false, true, true, false));
    }

    @Test public void panicWinsOverEverything() {
        assertEquals(Triggers.Mode.BLACKOUT, decide(true, true, true, true, true, false, true));
    }
}
