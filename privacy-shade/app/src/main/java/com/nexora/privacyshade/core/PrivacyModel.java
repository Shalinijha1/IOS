package com.nexora.privacyshade.core;

/**
 * Turns one "privacy level" into how the shade is drawn, and estimates how readable the screen is for
 * you and for someone beside you. Plain Java, no Android: it is unit-tested on the JVM.
 *
 * <p>The idea (DESIGN.md has the full reasoning and the references): software cannot aim the pixels'
 * light the way the Galaxy S26 Ultra's panel does, but the two viewers differ in ways it can use.
 * <ul>
 *   <li><b>Distance.</b> Someone further away sees the same letters smaller, so at a higher spatial
 *   frequency, where the eye needs far more contrast (the contrast sensitivity function, CSF).</li>
 *   <li><b>Angle.</b> Seen from the side, an OLED is dimmer, letters are foreshortened (higher
 *   frequency again), and reflections of the room wash out more of what is left.</li>
 * </ul>
 * So the shade lowers the screen's contrast (a grey veil) and luminance (a dark layer) to the point
 * where you, close and straight in front, keep a contrast reserve you can read with, while the reserve
 * of someone at twice the distance and 40 degrees off falls to around the threshold of seeing.
 *
 * <p>Contrast reserve = the text's contrast divided by the smallest contrast the eye can detect at
 * the letters' spatial frequency. About 10 reads fluently, 3 to 4 is word-by-word reading, 1 is
 * the threshold of seeing anything at all.
 */
public final class PrivacyModel {

    /** Where a viewer is, and how much of the room's light the screen reflects towards them. */
    public static final class Viewer {
        public final double distanceMm, angleDeg, reflectance;

        public Viewer(double distanceMm, double angleDeg, double reflectance) {
            this.distanceMm = distanceMm;
            this.angleDeg = angleDeg;
            this.reflectance = reflectance;
        }
    }

    /** You: about 30 cm away, straight in front, holding the phone so that it doesn't mirror lamps at you. */
    public static final Viewer USER = new Viewer(300, 0, 0.005);
    /** Someone beside you on a bus or in a queue: about twice as far, 40 degrees to the side. */
    public static final Viewer ONLOOKER = new Viewer(600, 40, 0.02);

    /** Body text size of most apps, in sp (1 sp = 1/160 inch at the default font scale). */
    public static final double TEXT_SP = 14;
    /**
     * The eye's best contrast sensitivity (1 / threshold contrast) for letters on a phone in daily use.
     * Laboratory gratings reach 200 to 500; letter thresholds are higher, and higher still for small
     * text a few times above acuity, as phone text is. 50 is deliberately cautious: it makes the shade
     * lighter for you, and the "easy to read" label conservative.
     */
    static final double PEAK_SENSITIVITY = 50;
    /** Cap height of a typical sans-serif, as a share of the font size. */
    static final double LETTER_HEIGHT_EM = 0.7;
    /** Letters are recognised from a band around 3 cycles per letter height. */
    static final double CYCLES_PER_LETTER = 3;
    /** The full-white luminance of a phone screen indoors, in nits (cd/m2). */
    static final double SCREEN_NITS = 400;
    /** Room light when the phone has no light sensor, in lux (an office). */
    public static final double DEFAULT_LUX = 300;
    /** The veil's grey, in sRGB (0..1). */
    static final double VEIL_GRAY = 0.5;

    /** Reserve you keep at level 1: word-by-word reading. */
    static final double RESERVE_AT_1 = 4;

    private PrivacyModel() {}

    // ---- vision --------------------------------------------------------------------------------

    /**
     * Mannos and Sakrison's contrast sensitivity function (1974), normalised to a peak of about 1
     * near 8 cycles per degree.
     */
    public static double csf(double cyclesPerDegree) {
        double f = Math.max(0, cyclesPerDegree);
        return 2.6 * (0.0192 + 0.114 * f) * Math.exp(-Math.pow(0.114 * f, 1.1));
    }

    /** The smallest Michelson contrast the eye detects at this frequency. */
    public static double threshold(double cyclesPerDegree) {
        return 1 / (PEAK_SENSITIVITY * Math.max(1e-6, csf(cyclesPerDegree)));
    }

    /** The frequency at which this viewer sees letters of this size (sideways views foreshorten them). */
    public static double letterFrequency(double textSp, Viewer v) {
        double letterMm = textSp * 25.4 / 160 * LETTER_HEIGHT_EM;
        double apparentMm = letterMm * Math.cos(Math.toRadians(v.angleDeg));
        double deg = Math.toDegrees(2 * Math.atan(apparentMm / 2 / v.distanceMm));
        return CYCLES_PER_LETTER / deg;
    }

    // ---- display -------------------------------------------------------------------------------

    /** sRGB to linear light, both 0..1. Android blends windows in sRGB; the eye responds to linear light. */
    public static double srgbToLinear(double c) {
        c = Math.max(0, Math.min(1, c));
        return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }

    /** How much of its straight-on brightness an OLED keeps at this angle (a fit to typical panels). */
    public static double angularFalloff(double angleDeg) {
        return Math.pow(Math.cos(Math.toRadians(Math.max(0, Math.min(89, angleDeg)))), 0.6);
    }

    /** Reflected room light as a share of the screen's full white. */
    public static double reflection(double lux, Viewer v) {
        return Math.max(0, lux) * v.reflectance / Math.PI / SCREEN_NITS;
    }

    /**
     * Michelson contrast of black text on white that this viewer gets through the shade: a grey veil
     * (sRGB alpha {@code veil}) under a black layer (alpha {@code dim}), plus the room's reflection.
     */
    public static double contrast(double veil, double dim, double lux, Viewer v) {
        double hiSrgb = ((1 - veil) + veil * VEIL_GRAY) * (1 - dim);
        double loSrgb = veil * VEIL_GRAY * (1 - dim);
        double k = angularFalloff(v.angleDeg);
        double hi = srgbToLinear(hiSrgb) * k, lo = srgbToLinear(loSrgb) * k;
        double r = reflection(lux, v);
        double sum = hi + lo + 2 * r;
        return sum <= 0 ? 0 : (hi - lo) / sum;
    }

    public static double reserve(double veil, double dim, double lux, Viewer v) {
        return contrast(veil, dim, lux, v) / threshold(letterFrequency(TEXT_SP, v));
    }

    // ---- the shade -----------------------------------------------------------------------------

    /**
     * The reserve you keep at this level: from what the unshaded screen gives you in this light (level 0)
     * down to word-by-word reading (level 1), evenly in log, so the first steps of the slider are gentle.
     */
    public static double targetReserve(double level, double lux) {
        double l = clamp01(level);
        double r0 = Math.max(RESERVE_AT_1, reserve(0, 0, validLux(lux), USER));
        return Math.exp(Math.log(r0) + (Math.log(RESERVE_AT_1) - Math.log(r0)) * l);
    }

    /**
     * How dark the black layer is. In a dark room your eyes adapt and the screen is the brightest
     * thing around, so it can be darker; in bright light you need the brightness.
     */
    public static double dim(double level, double lux, boolean adaptive) {
        double d = 0.55 * clamp01(level);
        if (adaptive) {
            double l = Math.max(1, lux);
            // 10 lux and below: x1.3; 2000 lux and above: x0.5; in between evenly in log(lux)
            double t = (Math.log10(l) - 1) / (Math.log10(2000) - 1);
            d *= 1.3 + (0.5 - 1.3) * Math.max(0, Math.min(1, t));
        }
        return Math.min(0.8, d);
    }

    /**
     * The grey veil that leaves you exactly the target reserve, found by bisection (the reserve falls
     * as the veil grows). 0 when the room is already so bright that you are at or under the target.
     */
    public static double veil(double target, double dim, double lux) {
        if (reserve(0, dim, lux, USER) <= target) return 0;
        double lo = 0, hi = 0.985;
        if (reserve(hi, dim, lux, USER) >= target) return hi;
        for (int i = 0; i < 40; i++) {
            double mid = (lo + hi) / 2;
            if (reserve(mid, dim, lux, USER) > target) lo = mid; else hi = mid;
        }
        return (lo + hi) / 2;
    }

    /**
     * The pattern's period in pixels: its lines sit about 1.3 octaves above the letters as you see
     * them, so for you they blur into an even tint; someone twice as far sees the letters an octave
     * higher, right next to the pattern, where it masks them most.
     */
    public static float maskPeriodPx(double xdpi) {
        double fMask = 2.5 * letterFrequency(TEXT_SP, USER);
        double mm = 2 * USER.distanceMm * Math.tan(Math.toRadians(1 / fMask) / 2);
        double px = mm / 25.4 * xdpi;
        return (float) Math.max(2, Math.min(24, px));
    }

    /** Everything the shade needs to draw itself at this level. */
    public static ShadeParams params(double level, double lux, boolean adaptive, double xdpi) {
        double l = clamp01(level);
        if (l == 0) return ShadeParams.CLEAR;
        double luxUsed = validLux(lux);
        double d = dim(l, luxUsed, adaptive);
        double v = veil(targetReserve(l, luxUsed), d, luxUsed);
        return ShadeParams.of(v, d, 0.30 * l, maskPeriodPx(xdpi));
    }

    /** Readability for you and for someone beside you through these params (the pattern is left out). */
    public static Estimate estimate(ShadeParams p, double lux) {
        double luxUsed = validLux(lux);
        return new Estimate(reserve(p.veil, p.dim, luxUsed, USER), reserve(p.veil, p.dim, luxUsed, ONLOOKER));
    }

    public static final class Estimate {
        public final double user, onlooker;

        Estimate(double user, double onlooker) {
            this.user = user;
            this.onlooker = onlooker;
        }
    }

    public enum Legibility { EASY, EFFORT, BARELY, UNREADABLE }

    public static Legibility legibility(double reserve) {
        if (reserve >= 10) return Legibility.EASY;
        if (reserve >= 3) return Legibility.EFFORT;
        if (reserve >= 1) return Legibility.BARELY;
        return Legibility.UNREADABLE;
    }

    static double validLux(double lux) {
        return Double.isNaN(lux) || lux < 0 ? DEFAULT_LUX : lux;
    }

    static double clamp01(double v) {
        return Double.isNaN(v) ? 0 : Math.max(0, Math.min(1, v));
    }
}
