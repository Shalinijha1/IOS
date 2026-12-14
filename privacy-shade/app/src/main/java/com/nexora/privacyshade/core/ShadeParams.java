package com.nexora.privacyshade.core;

/** How the shade is drawn: an immutable value, made by {@link PrivacyModel#params}. */
public final class ShadeParams {
    /** No shade at all. */
    public static final ShadeParams CLEAR = new ShadeParams(0, 0, 0, 2);
    /** A black screen: what the panic gesture and the "black out" reaction show. */
    public static final ShadeParams BLACKOUT = new ShadeParams(0, 1, 0, 2);

    /** The grey veil's and the black layer's alpha, 0..1. */
    public final double veil, dim;
    /** The pattern's darkness, 0..1, and its period in pixels. */
    public final double maskAlpha;
    public final float maskPeriodPx;

    private ShadeParams(double veil, double dim, double maskAlpha, float maskPeriodPx) {
        this.veil = clamp(veil);
        this.dim = clamp(dim);
        this.maskAlpha = clamp(maskAlpha);
        this.maskPeriodPx = Math.max(2, maskPeriodPx);
    }

    public static ShadeParams of(double veil, double dim, double maskAlpha, float maskPeriodPx) {
        return new ShadeParams(veil, dim, maskAlpha, maskPeriodPx);
    }

    /**
     * The veil and the black layer folded into one colour, so the shade draws one layer instead of two:
     * black over (grey over content) is {@code (1-d)(1-v)·content + (1-d)·v·grey}, which is one layer of
     * alpha {@code 1-(1-d)(1-v)} and colour {@code (1-d)·v·grey / alpha}.
     */
    public int overlayArgb() {
        double a = 1 - (1 - dim) * (1 - veil);
        if (a <= 0) return 0;
        double grey = (1 - dim) * veil * PrivacyModel.VEIL_GRAY / a;
        int g = (int) Math.round(Math.max(0, Math.min(1, grey)) * 255);
        int alpha = (int) Math.round(a * 255);
        return (alpha << 24) | (g << 16) | (g << 8) | g;
    }

    public int maskAlpha255() {
        return (int) Math.round(maskAlpha * 255);
    }

    public boolean isClear() {
        return overlayArgb() == 0 && maskAlpha255() == 0;
    }

    private static double clamp(double v) {
        return Double.isNaN(v) ? 0 : Math.max(0, Math.min(1, v));
    }
}
