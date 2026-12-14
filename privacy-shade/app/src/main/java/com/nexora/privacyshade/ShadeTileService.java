package com.nexora.privacyshade;

import android.annotation.SuppressLint;
import android.app.PendingIntent;
import android.content.Intent;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

/** The Privacy Shade button in Quick Settings (swipe down from the top of the screen). */
public final class ShadeTileService extends TileService {

    @Override
    public void onStartListening() {
        refresh();
    }

    @Override
    public void onClick() {
        if (!ShadeService.isRunning()) {
            // not set up yet: open the app, which shows the one setup step
            openApp();
            return;
        }
        Prefs.setOn(this, !Prefs.on(this));
        refresh();
    }

    private void refresh() {
        Tile tile = getQsTile();
        if (tile == null) return;
        boolean ready = ShadeService.isRunning();
        boolean on = ready && Prefs.on(this);
        tile.setState(on ? Tile.STATE_ACTIVE : Tile.STATE_INACTIVE);
        tile.setSubtitle(getString(!ready ? R.string.tile_setup : on ? R.string.tile_on : R.string.tile_off));
        tile.updateTile();
    }

    // the Intent form only runs on Android 13 and older, where it still works
    @SuppressWarnings("deprecation")
    @SuppressLint("StartActivityAndCollapseDeprecated")
    private void openApp() {
        Intent i = new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        if (Build.VERSION.SDK_INT >= 34) {
            startActivityAndCollapse(PendingIntent.getActivity(this, 0, i,
                    PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        } else {
            startActivityAndCollapse(i);
        }
    }
}
