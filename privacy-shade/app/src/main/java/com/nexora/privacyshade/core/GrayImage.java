package com.nexora.privacyshade.core;

/** Small, allocation-aware operations on 8-bit greyscale images (the camera's Y plane). */
public final class GrayImage {
    private GrayImage() {}

    /**
     * Rotates clockwise by 0, 90, 180 or 270 degrees into {@code out} (same length as {@code src}).
     * @return the new width (the height is {@code src.length / width})
     */
    public static int rotate(byte[] src, int w, int h, int degrees, byte[] out) {
        int d = ((degrees % 360) + 360) % 360;
        switch (d) {
            case 0:
                System.arraycopy(src, 0, out, 0, w * h);
                return w;
            case 90:
                // (x, y) -> (h-1-y, x), new size h x w
                for (int y = 0; y < h; y++) {
                    for (int x = 0; x < w; x++) out[x * h + (h - 1 - y)] = src[y * w + x];
                }
                return h;
            case 180:
                for (int i = 0, n = w * h; i < n; i++) out[n - 1 - i] = src[i];
                return w;
            case 270:
                // (x, y) -> (y, w-1-x), new size h x w
                for (int y = 0; y < h; y++) {
                    for (int x = 0; x < w; x++) out[(w - 1 - x) * h + y] = src[y * w + x];
                }
                return h;
            default:
                throw new IllegalArgumentException("rotation must be a multiple of 90: " + degrees);
        }
    }

    /**
     * Greyscale to RGB 565 (what Android's FaceDetector reads), keeping only the first {@code outW}
     * columns (FaceDetector needs an even width).
     */
    public static void toRgb565(byte[] src, int w, int h, int outW, short[] out) {
        for (int y = 0; y < h; y++) {
            int s = y * w, o = y * outW;
            for (int x = 0; x < outW; x++) {
                int g = src[s + x] & 0xFF;
                out[o + x] = (short) (((g >> 3) << 11) | ((g >> 2) << 5) | (g >> 3));
            }
        }
    }
}
