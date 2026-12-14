package com.nexora.privacyshade;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.ImageFormat;
import android.hardware.camera2.CameraAccessException;
import android.hardware.camera2.CameraCaptureSession;
import android.hardware.camera2.CameraCharacteristics;
import android.hardware.camera2.CameraDevice;
import android.hardware.camera2.CameraManager;
import android.hardware.camera2.CaptureRequest;
import android.hardware.camera2.params.OutputConfiguration;
import android.hardware.camera2.params.SessionConfiguration;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.hardware.display.DisplayManager;
import android.media.FaceDetector;
import android.media.Image;
import android.media.ImageReader;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;
import android.util.Range;
import android.util.Size;
import android.view.Display;
import android.view.Surface;

import com.nexora.privacyshade.core.FaceFilter;
import com.nexora.privacyshade.core.GrayImage;

import java.nio.ByteBuffer;
import java.nio.ShortBuffer;
import java.util.Collections;
import java.util.concurrent.Executor;

/**
 * Looks for faces with the front camera, on the phone only: Android's own FaceDetector, no library and
 * no internet. Frames are small (about 320 x 240), greyscale, analysed about 2.5 times a second in
 * memory and dropped at once; nothing is saved. The camera runs at its lowest frame rate.
 *
 * <p>Threads: the camera and the analysis run on one background thread; results go to the main thread.
 */
final class FaceScanner {
    interface Callback {
        /** Main thread. {@code faces} found, of which {@code onlookers} are someone other than you. */
        void onFrame(int faces, int onlookers);

        /** Main thread. The camera can't be used now (another app has it, or it failed): null when it works again. */
        void onProblem(String problem);
    }

    private static final String TAG = ShadeService.TAG;
    private static final long FRAME_INTERVAL_MS = 400;
    private static final long RETRY_MS = 5000;
    private static final int MAX_FACES = 4;
    private static final int WANT_W = 320, WANT_H = 240;

    private final Context context;
    private final Callback callback;
    private final Handler main = new Handler(Looper.getMainLooper());

    private HandlerThread thread;
    private Handler bg;
    private CameraDevice camera;
    private CameraCaptureSession session;
    private ImageReader reader;
    private int sensorOrientation;
    private boolean wanted;

    // analysis buffers, reused frame after frame (background thread only)
    private byte[] gray, rotated;
    private short[] rgb565;
    private Bitmap bitmap;
    private FaceDetector detector;
    private final FaceDetector.Face[] faces = new FaceDetector.Face[MAX_FACES];
    private final float[] eyes = new float[MAX_FACES], confidence = new float[MAX_FACES];
    private long lastFrameMs;
    private int analysed;

    FaceScanner(Context context, Callback callback) {
        this.context = context.getApplicationContext();
        this.callback = callback;
    }

    /** Single use: start once, stop once (the guard makes a new scanner each time it starts). */
    void start() {
        if (thread != null) return;
        thread = new HandlerThread("PrivacyShade-camera");
        thread.start();
        bg = new Handler(thread.getLooper());
        bg.post(() -> {
            wanted = true;
            open();
        });
    }

    void stop() {
        if (thread == null) return;
        HandlerThread t = thread;
        bg.removeCallbacksAndMessages(null); // a pending retry must not reopen the camera
        bg.post(() -> {
            wanted = false;
            close();
            t.quitSafely();
        });
    }

    // ---- background thread ---------------------------------------------------------------------

    private void open() {
        if (!wanted || camera != null) return;
        if (context.checkSelfPermission(Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            problem(context.getString(R.string.guard_problem_permission));
            return;
        }
        CameraManager cm = context.getSystemService(CameraManager.class);
        try {
            String id = null;
            CameraCharacteristics chars = null;
            for (String c : cm.getCameraIdList()) {
                CameraCharacteristics cc = cm.getCameraCharacteristics(c);
                Integer facing = cc.get(CameraCharacteristics.LENS_FACING);
                if (facing != null && facing == CameraCharacteristics.LENS_FACING_FRONT) {
                    id = c;
                    chars = cc;
                    break;
                }
            }
            if (id == null) {
                problem(context.getString(R.string.guard_problem_no_camera));
                return;
            }
            Integer so = chars.get(CameraCharacteristics.SENSOR_ORIENTATION);
            sensorOrientation = so == null ? 270 : so;
            Size size = pickSize(chars.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP));
            Range<Integer> fps = pickFps(chars.get(CameraCharacteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES));
            reader = ImageReader.newInstance(size.getWidth(), size.getHeight(), ImageFormat.YUV_420_888, 2);
            reader.setOnImageAvailableListener(this::onImage, bg);
            cm.openCamera(id, new CameraDevice.StateCallback() {
                @Override
                public void onOpened(CameraDevice cd) {
                    if (!wanted) {
                        cd.close();
                        return;
                    }
                    camera = cd;
                    startSession(fps);
                }

                @Override
                public void onDisconnected(CameraDevice cd) {
                    // another app (the camera app, a video call) took the camera: try again later
                    Log.i(TAG, "camera taken by another app");
                    problem(context.getString(R.string.guard_problem_busy));
                    close();
                    retry();
                }

                @Override
                public void onError(CameraDevice cd, int error) {
                    Log.w(TAG, "camera error " + error);
                    problem(context.getString(R.string.guard_problem_busy));
                    close();
                    retry();
                }
            }, bg);
            Log.i(TAG, "camera " + id + " opening at " + size + ", " + fps + " fps, sensor " + sensorOrientation);
        } catch (CameraAccessException | SecurityException | IllegalArgumentException e) {
            Log.w(TAG, "camera open failed", e);
            problem(context.getString(R.string.guard_problem_busy));
            close();
            retry();
        }
    }

    private void startSession(Range<Integer> fps) {
        try {
            Executor executor = bg::post;
            OutputConfiguration out = new OutputConfiguration(reader.getSurface());
            camera.createCaptureSession(new SessionConfiguration(SessionConfiguration.SESSION_REGULAR,
                    Collections.singletonList(out), executor, new CameraCaptureSession.StateCallback() {
                        @Override
                        public void onConfigured(CameraCaptureSession s) {
                            if (camera == null) {
                                s.close();
                                return;
                            }
                            session = s;
                            try {
                                CaptureRequest.Builder b = camera.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
                                b.addTarget(reader.getSurface());
                                if (fps != null) b.set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE, fps);
                                s.setRepeatingRequest(b.build(), null, bg);
                                problem(null);
                                Log.i(TAG, "camera running");
                            } catch (CameraAccessException | IllegalStateException e) {
                                Log.w(TAG, "capture failed", e);
                                close();
                                retry();
                            }
                        }

                        @Override
                        public void onConfigureFailed(CameraCaptureSession s) {
                            Log.w(TAG, "capture session failed");
                            close();
                            retry();
                        }
                    }));
        } catch (CameraAccessException | IllegalStateException e) {
            Log.w(TAG, "session failed", e);
            close();
            retry();
        }
    }

    /** The smallest YUV size at least 320 x 240: enough for faces at arm's length, cheap to analyse. */
    private static Size pickSize(StreamConfigurationMap map) {
        Size best = null, smallest = null;
        Size[] sizes = map == null ? null : map.getOutputSizes(ImageFormat.YUV_420_888);
        if (sizes != null) {
            for (Size s : sizes) {
                long area = (long) s.getWidth() * s.getHeight();
                if (smallest == null || area < (long) smallest.getWidth() * smallest.getHeight()) smallest = s;
                boolean bigEnough = Math.max(s.getWidth(), s.getHeight()) >= WANT_W
                        && Math.min(s.getWidth(), s.getHeight()) >= WANT_H;
                if (bigEnough && (best == null || area < (long) best.getWidth() * best.getHeight())) best = s;
            }
        }
        if (best != null) return best;
        return smallest != null ? smallest : new Size(WANT_W, WANT_H);
    }

    /** The range with the lowest top speed: the camera sips power instead of streaming 30 fps. */
    private static Range<Integer> pickFps(Range<Integer>[] ranges) {
        Range<Integer> best = null;
        if (ranges != null) {
            for (Range<Integer> r : ranges) {
                if (best == null || r.getUpper() < best.getUpper()
                        || (r.getUpper().equals(best.getUpper()) && r.getLower() < best.getLower())) best = r;
            }
        }
        return best;
    }

    private void onImage(ImageReader r) {
        Image img;
        try {
            img = r.acquireLatestImage();
        } catch (IllegalStateException e) {
            return;
        }
        if (img == null) return;
        try {
            long now = SystemClock.elapsedRealtime();
            if (now - lastFrameMs < FRAME_INTERVAL_MS) return;
            lastFrameMs = now;
            analyse(img);
        } catch (RuntimeException e) {
            Log.w(TAG, "frame analysis failed", e);
        } finally {
            img.close();
        }
    }

    private void analyse(Image img) {
        int w = img.getWidth(), h = img.getHeight();
        Image.Plane plane = img.getPlanes()[0]; // Y: the greyscale picture
        ByteBuffer buf = plane.getBuffer();
        int rowStride = plane.getRowStride(), pixelStride = plane.getPixelStride();
        int n = w * h;
        if (gray == null || gray.length != n) {
            gray = new byte[n];
            rotated = new byte[n];
        }
        for (int y = 0; y < h; y++) {
            int base = y * rowStride;
            if (pixelStride == 1) {
                buf.position(base);
                buf.get(gray, y * w, w);
            } else {
                for (int x = 0; x < w; x++) gray[y * w + x] = buf.get(base + x * pixelStride);
            }
        }

        // upright, as the face detector only finds faces that are roughly upright
        int rot = (sensorOrientation + displayRotationDegrees()) % 360;
        int rw = GrayImage.rotate(gray, w, h, rot, rotated);
        int rh = n / rw;
        int ew = rw & ~1; // FaceDetector needs an even width
        if (rgb565 == null || rgb565.length != ew * rh) rgb565 = new short[ew * rh];
        GrayImage.toRgb565(rotated, rw, rh, ew, rgb565);
        if (bitmap == null || bitmap.getWidth() != ew || bitmap.getHeight() != rh) {
            bitmap = Bitmap.createBitmap(ew, rh, Bitmap.Config.RGB_565);
            detector = new FaceDetector(ew, rh, MAX_FACES);
        }
        bitmap.copyPixelsFromBuffer(ShortBuffer.wrap(rgb565));

        int found = detector.findFaces(bitmap, faces);
        for (int i = 0; i < found; i++) {
            eyes[i] = faces[i].eyesDistance();
            confidence[i] = faces[i].confidence();
        }
        int onlookers = FaceFilter.onlookers(eyes, confidence, found, ew);
        if (++analysed % 25 == 1) Log.i(TAG, "analysed " + analysed + " frames " + ew + "x" + rh + ", faces " + found);
        main.post(() -> callback.onFrame(found, onlookers));
    }

    private int displayRotationDegrees() {
        DisplayManager dm = context.getSystemService(DisplayManager.class);
        Display d = dm == null ? null : dm.getDisplay(Display.DEFAULT_DISPLAY);
        int r = d == null ? Surface.ROTATION_0 : d.getRotation();
        switch (r) {
            case Surface.ROTATION_90: return 90;
            case Surface.ROTATION_180: return 180;
            case Surface.ROTATION_270: return 270;
            default: return 0;
        }
    }

    private void retry() {
        if (wanted && bg != null) bg.postDelayed(this::open, RETRY_MS);
    }

    private void problem(String p) {
        main.post(() -> callback.onProblem(p));
    }

    private void close() {
        if (session != null) {
            try {
                session.close();
            } catch (RuntimeException ignored) {
                // already closed
            }
            session = null;
        }
        if (camera != null) {
            camera.close();
            camera = null;
        }
        if (reader != null) {
            reader.close();
            reader = null;
        }
    }
}
