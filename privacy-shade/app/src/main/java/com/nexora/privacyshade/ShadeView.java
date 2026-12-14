package com.nexora.privacyshade;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapShader;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.RectF;
import android.graphics.Shader;
import android.text.Layout;
import android.text.StaticLayout;
import android.text.TextPaint;
import android.view.View;

import com.nexora.privacyshade.core.ShadeParams;
import com.nexora.privacyshade.core.WindowGeometry;

import java.util.Random;

/**
 * Draws the shade: one layer that lowers both contrast and brightness (see PrivacyModel), a fine
 * pattern tuned to the screen's pixel density, and, when the reading window is on, one clear strip.
 * Used as the overlay over every app and as the live preview in the settings. It never takes a touch.
 */
final class ShadeView extends View {
    private final Paint layer = new Paint();
    private final Paint mask = new Paint();
    private final Paint fade = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Paint bubble = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final TextPaint messagePaint = new TextPaint(Paint.ANTI_ALIAS_FLAG);
    private final RectF bubbleRect = new RectF();
    private final float density;

    private ShadeParams params = ShadeParams.CLEAR;
    private int patternKind = Prefs.PATTERN_LINES;
    private boolean window;
    private int windowHeightPercent = Prefs.HEIGHT_DEFAULT;
    private float windowCenter = 0.45f;
    private CharSequence message;

    private int shaderKind = -1;
    private float shaderPeriod = -1;
    private StaticLayout messageLayout;
    private int messageWidth = -1;

    ShadeView(Context c) {
        super(c);
        density = c.getResources().getDisplayMetrics().density;
        messagePaint.setColor(Color.WHITE);
        messagePaint.setTextSize(17 * density);
        bubble.setColor(0xE6202633);
        setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO);
    }

    void configure(ShadeParams params, int patternKind, boolean window, int windowHeightPercent,
                   float windowCenter, CharSequence message) {
        this.params = params;
        this.patternKind = patternKind;
        this.window = window;
        this.windowHeightPercent = windowHeightPercent;
        this.windowCenter = windowCenter;
        if (message == null ? this.message != null : !message.equals(this.message)) messageWidth = -1;
        this.message = message;
        updateShader();
        invalidate();
    }

    void setWindowCenter(float center) {
        windowCenter = Math.max(0f, Math.min(1f, center));
        invalidate();
    }

    float windowCenter() { return windowCenter; }

    int[] windowBounds() {
        return WindowGeometry.strip(getHeight(), windowCenter, windowHeightPercent);
    }

    /** The pattern's tile, rebuilt only when its kind or period changes. */
    private void updateShader() {
        int kind = params.maskAlpha255() == 0 ? Prefs.PATTERN_NONE : patternKind;
        float period = params.maskPeriodPx;
        if (kind == shaderKind && period == shaderPeriod) return;
        shaderKind = kind;
        shaderPeriod = period;
        Bitmap tile = null;
        if (kind == Prefs.PATTERN_LINES) {
            // horizontal lines: dark for half the period, clear for the other half
            int p = Math.max(2, Math.round(period));
            tile = Bitmap.createBitmap(1, p, Bitmap.Config.ARGB_8888);
            for (int y = 0; y < p; y++) tile.setPixel(0, y, y < p / 2 ? Color.BLACK : Color.TRANSPARENT);
        } else if (kind == Prefs.PATTERN_GRAIN) {
            // random dark cells half a period wide: the same spatial band as the lines, in every direction
            int cell = Math.max(1, Math.round(period / 2));
            int cells = 48, n = cells * cell;
            tile = Bitmap.createBitmap(n, n, Bitmap.Config.ARGB_8888);
            Random r = new Random(7);
            int[] row = new int[n];
            for (int cy = 0; cy < cells; cy++) {
                for (int cx = 0; cx < cells; cx++) {
                    int c = r.nextInt(100) < 45 ? Color.BLACK : Color.TRANSPARENT;
                    for (int i = 0; i < cell; i++) row[cx * cell + i] = c;
                }
                for (int i = 0; i < cell; i++) tile.setPixels(row, 0, n, 0, cy * cell + i, n, 1);
            }
        }
        mask.setShader(tile == null ? null : new BitmapShader(tile, Shader.TileMode.REPEAT, Shader.TileMode.REPEAT));
    }

    @Override
    protected void onDraw(Canvas canvas) {
        int w = getWidth(), h = getHeight();
        layer.setColor(params.overlayArgb());
        mask.setAlpha(params.maskAlpha255());
        if (!window) {
            paint(canvas, 0, 0, w, h);
        } else {
            int[] b = windowBounds();
            paint(canvas, 0, 0, w, b[0]);
            paint(canvas, 0, b[1], w, h);
            // soft edges, so the strip doesn't look cut out with scissors
            float edge = 14 * density;
            int c = params.overlayArgb();
            int none = c & 0x00FFFFFF;
            fade.setShader(new LinearGradient(0, b[0], 0, b[0] + edge, c, none, Shader.TileMode.CLAMP));
            canvas.drawRect(0, b[0], w, b[0] + edge, fade);
            fade.setShader(new LinearGradient(0, b[1] - edge, 0, b[1], none, c, Shader.TileMode.CLAMP));
            canvas.drawRect(0, b[1] - edge, w, b[1], fade);
        }
        if (message != null) drawMessage(canvas, w, h);
    }

    private void paint(Canvas canvas, float l, float t, float r, float b) {
        if (b <= t) return;
        if (Color.alpha(layer.getColor()) > 0) canvas.drawRect(l, t, r, b, layer);
        if (mask.getShader() != null && mask.getAlpha() > 0) canvas.drawRect(l, t, r, b, mask);
    }

    private void drawMessage(Canvas canvas, int w, int h) {
        int textWidth = (int) Math.min(w - 64 * density, 320 * density);
        if (textWidth <= 0) return;
        if (messageLayout == null || messageWidth != textWidth) {
            messageLayout = StaticLayout.Builder.obtain(message, 0, message.length(), messagePaint, textWidth)
                    .setAlignment(Layout.Alignment.ALIGN_CENTER).build();
            messageWidth = textWidth;
        }
        float pad = 18 * density;
        float bw = messageLayout.getWidth() + 2 * pad, bh = messageLayout.getHeight() + 2 * pad;
        float left = (w - bw) / 2, top = (h - bh) / 2;
        bubbleRect.set(left, top, left + bw, top + bh);
        canvas.drawRoundRect(bubbleRect, 20 * density, 20 * density, bubble);
        canvas.save();
        canvas.translate(left + pad, top + pad);
        messageLayout.draw(canvas);
        canvas.restore();
    }
}
