package com.nexora.privacyshade.core;

/** Decides what the shade shows from everything that can turn it on. */
public final class Triggers {
    public enum Mode {
        /** no shade */
        HIDDEN,
        /** the shade at the chosen level, with the reading window if it is on */
        SHADE,
        /** someone is looking: the shade at full strength, no reading window */
        BOOST,
        /** a black screen */
        BLACKOUT
    }

    /** What the shade knows at one moment. */
    public static final class Inputs {
        public boolean manualOn;
        public boolean inAutoApp;
        public boolean passwordAuto;
        public boolean passwordFocused;
        public boolean onlookerAlert;
        public boolean blackoutOnAlert;
        public boolean panic;
    }

    private Triggers() {}

    public static Mode decide(Inputs in) {
        if (in.panic) return Mode.BLACKOUT;
        // someone looking protects the screen even when the shade is off: that is the point of it
        if (in.onlookerAlert) return in.blackoutOnAlert ? Mode.BLACKOUT : Mode.BOOST;
        if (in.manualOn || in.inAutoApp || (in.passwordAuto && in.passwordFocused)) return Mode.SHADE;
        return Mode.HIDDEN;
    }
}
