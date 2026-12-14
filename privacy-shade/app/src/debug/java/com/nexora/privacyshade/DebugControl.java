package com.nexora.privacyshade;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Bundle;
import android.util.Log;

import java.util.Arrays;
import java.util.HashSet;

/**
 * Debug builds only (src/debug): the end-to-end test drives the app with adb broadcasts.
 * <pre>
 * am broadcast -n com.nexora.privacyshade/.DebugControl -a com.nexora.privacyshade.debug.SET --ez on true --ei level 80
 * am broadcast ... -a ...debug.SET --es auto_apps com.android.settings,com.example
 * am broadcast ... -a ...debug.ONLOOKER --ez value true     (an onlooker, without a camera)
 * am broadcast ... -a ...debug.PANIC --ez value true
 * am broadcast ... -a ...debug.GUARD --ez value true        (the real camera guard; the app must be open)
 * </pre>
 */
public final class DebugControl extends BroadcastReceiver {
    @Override
    @SuppressWarnings("deprecation") // Bundle.get: the test sends booleans, ints, floats and strings
    public void onReceive(Context c, Intent i) {
        String action = String.valueOf(i.getAction());
        Bundle x = i.getExtras();
        boolean value = i.getBooleanExtra("value", false);
        switch (action) {
            case "com.nexora.privacyshade.debug.SET":
                if (x == null) break;
                SharedPreferences.Editor e = Prefs.get(c).edit();
                for (String key : x.keySet()) {
                    Object v = x.get(key);
                    if (Prefs.AUTO_APPS.equals(key)) {
                        String s = String.valueOf(v);
                        e.putStringSet(key, s.isEmpty() ? new HashSet<>() : new HashSet<>(Arrays.asList(s.split(","))));
                    } else if (v instanceof Boolean) e.putBoolean(key, (Boolean) v);
                    else if (v instanceof Integer) e.putInt(key, (Integer) v);
                    else if (v instanceof Float) e.putFloat(key, (Float) v);
                    else if (v instanceof String) e.putString(key, (String) v);
                }
                e.commit();
                break;
            case "com.nexora.privacyshade.debug.ONLOOKER":
                ShadeBus.setSimulatedAlert(value);
                break;
            case "com.nexora.privacyshade.debug.PANIC":
                ShadeBus.setPanic(value);
                break;
            case "com.nexora.privacyshade.debug.GUARD":
                Prefs.get(c).edit().putBoolean(Prefs.GUARD, value).commit();
                if (value) GuardService.start(c);
                else GuardService.stop(c);
                break;
            default:
                break;
        }
        Log.i(ShadeService.TAG, "debug " + action + " " + (x == null ? "" : new java.util.TreeSet<>(x.keySet())));
    }
}
