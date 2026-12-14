package com.nexora.privacyshade;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Shader;
import android.view.View;

import java.util.Random;

/**
 * The shade itself: a dark layer over the whole screen with a fine pattern on top, and, when the
 * reading window is on, one clear strip where you read. It never takes a touch: every tap goes to
 * the app below.
 */
final class ShadeView extends View {
    private final Paint dim = new Paint();
    private final Paint pattern = new Paint();
    private final Paint fade = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Bitmap lines, noise;
    private final float fadePx;

    private int strength = Prefs.STRENGTH_DEFAULT;
    private int patternKind = Prefs.PATTERN_LINES;
    private boolean window;
    private int windowHeightPercent = Prefs.HEIGHT_DEFAULT;
    private float windowCenter = 0.45f;

    ShadeView(Context c) {
        super(c);
        float density = c.getResources().getDisplayMetrics().density;
        fadePx = 14 * density;

        // Fine lines: one dark row of pixels in every two. Straight on and close up your eyes blend
        // them; from further away and at an angle they break the letters up.
        lines = Bitmap.createBitmap(1, 2, Bitmap.Config.ARGB_8888);
        lines.setPixel(0, 0, Color.BLACK);
        lines.setPixel(0, 1, Color.TRANSPARENT);

        // Noise: random dark specks, which make text from a distance look like grain.
        int n = 96;
        noise = Bitmap.createBitmap(n, n, Bitmap.Config.ARGB_8888);
        Random r = new Random(7);
        for (int y = 0; y < n; y++) {
            for (int x = 0; x < n; x++) {
                noise.setPixel(x, y, r.nextInt(100) < 45 ? Color.BLACK : Color.TRANSPARENT);
            }
        }
        dim.setColor(Color.BLACK);
    }

    void configure(int strength, int patternKind, boolean window, int windowHeightPercent, float windowCenter) {
        this.strength = strength;
        this.patternKind = patternKind;
        this.window = window;
        this.windowHeightPercent = windowHeightPercent;
        this.windowCenter = windowCenter;
        Bitmap tile = patternKind == Prefs.PATTERN_LINES ? lines
                : patternKind == Prefs.PATTERN_NOISE ? noise : null;
        pattern.setShader(tile == null ? null
                : new BitmapShader(tile, Shader.TileMode.REPEAT, Shader.TileMode.REPEAT));
        invalidate();
    }

    void setWindowCenter(float center) {
        windowCenter = Math.max(0f, Math.min(1f, center));
        invalidate();
    }

    float windowCenter() { return windowCenter; }

    /** The clear strip's top and bottom, in pixels, kept on the screen. */
    int[] windowBounds() {
        int h = getHeight();
        int size = Math.round(h * windowHeightPercent / 100f);
        int top = Math.round(windowCenter * h - size / 2f);
        top = Math.max(0, Math.min(h - size, top));
        return new int[] {top, top + size};
    }

    @Override
    protected void onDraw(Canvas canvas) {
        int w = getWidth(), h = getHeight();
        // the dark layer never goes fully black: at most about 85 % dark
        dim.setAlpha(Math.round(strength / 100f * 0.85f * 255));
        // the pattern grows with the strength too
        pattern.setAlpha(Math.round(60 + strength / 100f * 120));
        if (!window) {
            paint(canvas, 0, 0, w, h);
            return;
        }
        int[] b = windowBounds();
        paint(canvas, 0, 0, w, b[0]);
        paint(canvas, 0, b[1], w, h);
        // soft edges, so the strip doesn't look cut out with scissors
        int edge = dim.getAlpha();
        fade.setShader(new LinearGradient(0, b[0], 0, b[0] + fadePx,
                Color.argb(edge, 0, 0, 0), Color.TRANSPARENT, Shader.TileMode.CLAMP));
        canvas.drawRect(0, b[0], w, b[0] + fadePx, fade);
        fade.setShader(new LinearGradient(0, b[1] - fadePx, 0, b[1],
                Color.TRANSPARENT, Color.argb(edge, 0, 0, 0), Shader.TileMode.CLAMP));
        canvas.drawRect(0, b[1] - fadePx, w, b[1], fade);
    }

    private void paint(Canvas canvas, float l, float t, float r, float b) {
        if (b <= t) return;
        canvas.drawRect(l, t, r, b, dim);
        if (pattern.getShader() != null) canvas.drawRect(l, t, r, b, pattern);
    }
}
