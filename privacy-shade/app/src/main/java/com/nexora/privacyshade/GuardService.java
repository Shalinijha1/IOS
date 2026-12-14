package com.nexora.privacyshade;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.ServiceInfo;
import android.os.IBinder;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;

import com.nexora.privacyshade.core.GuardLogic;

/**
 * The shoulder-surfer alert: while it runs, the front camera looks for a second face, and the shade
 * reacts at once (see ShadeService). A foreground service, so Android shows its notification and the
 * camera-in-use dot: you always know it is on. The camera stops while the screen is off.
 *
 * <p>Android only lets an app start using the camera while the app is open, so it is started from
 * the settings screen, never from the background.
 */
public final class GuardService extends Service implements FaceScanner.Callback {
    private static final String TAG = ShadeService.TAG;
    private static final String CHANNEL = "guard";
    private static final int NOTIFICATION_ID = 1;
    private static final String ACTION_STOP = "com.nexora.privacyshade.action.STOP_GUARD";

    private FaceScanner scanner;
    private final GuardLogic logic = GuardLogic.standard();
    private boolean foreground;

    private final BroadcastReceiver screen = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) {
            if (Intent.ACTION_SCREEN_OFF.equals(i.getAction())) stopScanner();
            else startScanner();
        }
    };

    /** Starts the guard. Call it only while the app is on screen. @return false if Android refused. */
    static boolean start(Context c) {
        try {
            c.startForegroundService(new Intent(c, GuardService.class));
            return true;
        } catch (RuntimeException e) {
            Log.w(TAG, "guard not started", e);
            return false;
        }
    }

    static void stop(Context c) {
        c.stopService(new Intent(c, GuardService.class));
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && ACTION_STOP.equals(intent.getAction())) {
            Prefs.get(this).edit().putBoolean(Prefs.GUARD, false).apply();
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!foreground) {
            try {
                startForeground(NOTIFICATION_ID, notification(), ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA);
            } catch (RuntimeException e) {
                // started from the background, or without the camera permission: Android says no
                Log.w(TAG, "guard can't run in the foreground", e);
                ShadeBus.setGuardProblem(getString(R.string.guard_problem_start));
                stopSelf();
                return START_NOT_STICKY;
            }
            foreground = true;
            IntentFilter f = new IntentFilter(Intent.ACTION_SCREEN_OFF);
            f.addAction(Intent.ACTION_SCREEN_ON);
            if (android.os.Build.VERSION.SDK_INT >= 33) registerReceiver(screen, f, Context.RECEIVER_NOT_EXPORTED);
            else registerReceiver(screen, f);
            ShadeBus.setGuardProblem(null);
            ShadeBus.setGuardRunning(true);
            PowerManager pm = getSystemService(PowerManager.class);
            if (pm == null || pm.isInteractive()) startScanner();
            Log.i(TAG, "guard started");
        }
        // not restarted by Android if killed: it could not use the camera from the background anyway
        return START_NOT_STICKY;
    }

    private void startScanner() {
        if (scanner != null) return;
        logic.reset();
        scanner = new FaceScanner(this, this);
        scanner.start();
    }

    private void stopScanner() {
        if (scanner == null) return;
        scanner.stop();
        scanner = null;
        logic.reset();
        ShadeBus.setGuardFrame(-1, false);
    }

    @Override
    public void onFrame(int faces, int onlookers) {
        if (scanner == null) return; // a late frame after the screen went off
        boolean alert = logic.onFrame(onlookers > 0, SystemClock.elapsedRealtime());
        ShadeBus.setGuardFrame(faces, alert);
    }

    @Override
    public void onProblem(String problem) {
        ShadeBus.setGuardProblem(problem);
    }

    @Override
    public void onDestroy() {
        stopScanner();
        if (foreground) {
            unregisterReceiver(screen);
            foreground = false;
        }
        ShadeBus.setGuardRunning(false);
        Log.i(TAG, "guard stopped");
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private Notification notification() {
        NotificationManager nm = getSystemService(NotificationManager.class);
        NotificationChannel ch = new NotificationChannel(CHANNEL, getString(R.string.guard_channel),
                NotificationManager.IMPORTANCE_LOW);
        ch.setDescription(getString(R.string.guard_channel_description));
        ch.setShowBadge(false);
        nm.createNotificationChannel(ch);

        PendingIntent open = PendingIntent.getActivity(this, 0,
                new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        PendingIntent stop = PendingIntent.getService(this, 1,
                new Intent(this, GuardService.class).setAction(ACTION_STOP),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_shade)
                .setContentTitle(getString(R.string.guard_notification_title))
                .setContentText(getString(R.string.guard_notification_text))
                .setStyle(new Notification.BigTextStyle().bigText(getString(R.string.guard_notification_text)))
                .setContentIntent(open)
                .setOngoing(true)
                .setCategory(Notification.CATEGORY_SERVICE)
                .addAction(new Notification.Action.Builder(null, getString(R.string.guard_stop), stop).build())
                .build();
    }
}
