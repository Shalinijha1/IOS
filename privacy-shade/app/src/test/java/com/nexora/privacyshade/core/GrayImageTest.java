package com.nexora.privacyshade.core;

import static org.junit.Assert.assertArrayEquals;
import static org.junit.Assert.assertEquals;

import org.junit.Test;

public class GrayImageTest {
    // 3 x 2:   1 2 3
    //          4 5 6
    private static final byte[] SRC = {1, 2, 3, 4, 5, 6};

    @Test public void rotations() {
        byte[] out = new byte[6];
        assertEquals(3, GrayImage.rotate(SRC, 3, 2, 0, out));
        assertArrayEquals(SRC, out);
        // clockwise 90: 4 1 / 5 2 / 6 3
        assertEquals(2, GrayImage.rotate(SRC, 3, 2, 90, out));
        assertArrayEquals(new byte[] {4, 1, 5, 2, 6, 3}, out);
        assertEquals(3, GrayImage.rotate(SRC, 3, 2, 180, out));
        assertArrayEquals(new byte[] {6, 5, 4, 3, 2, 1}, out);
        // clockwise 270: 3 6 / 2 5 / 1 4
        assertEquals(2, GrayImage.rotate(SRC, 3, 2, 270, out));
        assertArrayEquals(new byte[] {3, 6, 2, 5, 1, 4}, out);
        assertEquals(2, GrayImage.rotate(SRC, 3, 2, -90, out));
    }

    @Test public void fourQuarterTurnsAreIdentity() {
        byte[] a = SRC.clone(), b = new byte[6];
        int w = 3, h = 2;
        for (int i = 0; i < 4; i++) {
            int nw = GrayImage.rotate(a, w, h, 90, b);
            h = w;
            w = nw;
            byte[] t = a; a = b; b = t;
        }
        assertArrayEquals(SRC, a);
    }

    @Test(expected = IllegalArgumentException.class)
    public void oddAnglesAreRejected() {
        GrayImage.rotate(SRC, 3, 2, 45, new byte[6]);
    }

    @Test public void rgb565CropsToEvenWidth() {
        byte[] src = {0, (byte) 255, 7, 0, (byte) 255, 7};
        short[] out = new short[4];
        GrayImage.toRgb565(src, 3, 2, 2, out);
        assertArrayEquals(new short[] {0, (short) 0xFFFF, 0, (short) 0xFFFF}, out);
    }
}
