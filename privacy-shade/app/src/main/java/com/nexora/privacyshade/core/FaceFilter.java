package com.nexora.privacyshade.core;

/**
 * Counts onlookers among the faces the front camera found. The largest face is taken to be you; any
 * other face that is clear enough and near enough is someone who can see the screen. Faces far in the
 * background (small) and weak detections are left out.
 */
public final class FaceFilter {
    /** Android's own FaceDetector.Face.CONFIDENCE_THRESHOLD. */
    public static final float MIN_CONFIDENCE = 0.4f;
    /** A face whose eyes are closer together than this share of the image width is too far to read the screen. */
    public static final float MIN_EYES_SHARE = 0.04f;

    private FaceFilter() {}

    public static int onlookers(float[] eyesDistance, float[] confidence, int count, int imageWidth) {
        float minEyes = MIN_EYES_SHARE * imageWidth;
        int valid = 0;
        for (int i = 0; i < count; i++) {
            if (confidence[i] >= MIN_CONFIDENCE && eyesDistance[i] >= minEyes) valid++;
        }
        return Math.max(0, valid - 1);
    }
}
