package com.nexora.privacyshade;

import android.os.Looper;

import java.util.ArrayList;
import java.util.List;

/**
 * What the app's parts tell each other while it runs, none of it saved: the shoulder-surfer alert,
 * the panic black-out, the room's light. Main thread only. The settings themselves are in {@link Prefs}.
 */
final class ShadeBus {
    interface Listener {
        void onBusChanged();
    }

    private static final List<Listener> listeners = new ArrayList<>();

    private static boolean guardRunning, guardAlert, simulatedAlert, panic;
    private static int facesSeen = -1;
    private static float lux = Float.NaN;
    private static String guardProblem;

    private ShadeBus() {}

    static void add(Listener l) {
        check();
        if (!listeners.contains(l)) listeners.add(l);
    }

    static void remove(Listener l) {
        check();
        listeners.remove(l);
    }

    private static void post() {
        for (Listener l : new ArrayList<>(listeners)) l.onBusChanged();
    }

    static boolean guardRunning() { return guardRunning; }

    static boolean guardAlert() { return guardAlert || simulatedAlert; }

    static boolean panic() { return panic; }

    /** Faces in the last camera frame, -1 when none was analysed yet. */
    static int facesSeen() { return facesSeen; }

    static float lux() { return lux; }

    /** Why the guard could not run, or null. */
    static String guardProblem() { return guardProblem; }

    static void setGuardRunning(boolean running) {
        check();
        if (guardRunning == running) return;
        guardRunning = running;
        if (!running) {
            guardAlert = false;
            facesSeen = -1;
        }
        post();
    }

    static void setGuardFrame(int faces, boolean alert) {
        check();
        boolean changed = faces != facesSeen || alert != guardAlert;
        facesSeen = faces;
        guardAlert = alert;
        if (changed) post();
    }

    /** For the end-to-end tests: an onlooker without a camera. */
    static void setSimulatedAlert(boolean alert) {
        check();
        if (simulatedAlert == alert) return;
        simulatedAlert = alert;
        post();
    }

    static void setPanic(boolean on) {
        check();
        if (panic == on) return;
        panic = on;
        post();
    }

    static void setGuardProblem(String problem) {
        check();
        guardProblem = problem;
        post();
    }

    /** Light changes arrive several times a second: listeners are told only of real changes (see ShadeService). */
    static void setLux(float value) {
        check();
        lux = value;
    }

    private static void check() {
        if (Looper.myLooper() != Looper.getMainLooper()) {
            throw new IllegalStateException("ShadeBus is main-thread only");
        }
    }
}
