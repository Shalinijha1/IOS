package com.nexora.privacyshade;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.StatusBarManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.Switch;
import android.widget.TextView;
import android.widget.Toast;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Set;

/** The settings screen. Everything it changes is saved at once and the shade follows. */
public final class MainActivity extends Activity {
    private SharedPreferences prefs;
    private float dp;

    private TextView setupStatus;
    private View setupCard;
    private Switch onSwitch;
    private Button appsButton;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        prefs = Prefs.get(this);
        dp = getResources().getDisplayMetrics().density;
        setContentView(build());
    }

    @Override
    protected void onResume() {
        super.onResume();
        refresh();
    }

    // ---- the screen ------------------------------------------------------------------------

    private View build() {
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        int pad = px(20);
        col.setPadding(pad, pad, pad, pad);

        TextView title = text("Privacy Shade", 28, true);
        col.addView(title);
        TextView sub = text("A free privacy screen for any Android phone. People beside you see a dark,"
                + " grainy screen; you, looking straight at it, can still read.", 15, false);
        sub.setAlpha(0.8f);
        col.addView(sub, margins(0, 4, 0, 16));

        // 1. setup, shown until the service is on
        LinearLayout setup = card();
        setupStatus = text("", 15, false);
        setup.addView(text("One-time setup", 18, true));
        setup.addView(setupStatus, margins(0, 6, 0, 10));
        Button openA11y = button("Open Accessibility settings", v -> openAccessibilitySettings());
        setup.addView(openA11y);
        TextView restricted = text("Greyed out, or \"Restricted setting\"? Android blocks this for apps"
                + " installed from a file. Tap the button below, then the ⋮ menu at the top right, then"
                + " \"Allow restricted settings\", and try again.", 13, false);
        restricted.setAlpha(0.75f);
        setup.addView(restricted, margins(0, 10, 0, 6));
        setup.addView(button("Open this app's info", v -> openAppInfo()));
        setupCard = setup;
        col.addView(setup, margins(0, 0, 0, 16));

        // 2. on / off
        LinearLayout main = card();
        onSwitch = new Switch(this);
        onSwitch.setText("Privacy shade");
        onSwitch.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        onSwitch.setTypeface(Typeface.DEFAULT_BOLD);
        onSwitch.setOnCheckedChangeListener((b, on) -> {
            if (on && !serviceOn()) {
                b.setChecked(false);
                Toast.makeText(this, "Do the one-time setup first", Toast.LENGTH_SHORT).show();
                return;
            }
            Prefs.setOn(this, on);
        });
        main.addView(onSwitch);
        TextView tip = text("Tip: add the Privacy Shade button to Quick Settings (swipe down from the top),"
                + " to turn it on and off from any app.", 13, false);
        tip.setAlpha(0.75f);
        main.addView(tip, margins(0, 6, 0, 0));
        if (Build.VERSION.SDK_INT >= 33) {
            main.addView(button("Add the Quick Settings button", v -> addTile()), margins(0, 8, 0, 0));
        }
        col.addView(main, margins(0, 0, 0, 16));

        // 3. how it looks
        LinearLayout look = card();
        look.addView(text("Strength", 16, true));
        look.addView(slider(Prefs.STRENGTH_MIN, Prefs.STRENGTH_MAX, Prefs.strength(prefs),
                v -> prefs.edit().putInt(Prefs.STRENGTH, v).apply()));
        look.addView(text("Pattern", 16, true), margins(0, 14, 0, 0));
        RadioGroup patterns = new RadioGroup(this);
        String[] names = {"Plain dark", "Fine lines (best for text)", "Grain"};
        for (int i = 0; i < names.length; i++) {
            RadioButton rb = new RadioButton(this);
            rb.setId(View.generateViewId());
            rb.setText(names[i]);
            rb.setChecked(i == Prefs.pattern(prefs));
            final int kind = i;
            rb.setOnCheckedChangeListener((b, checked) -> {
                if (checked) prefs.edit().putInt(Prefs.PATTERN, kind).apply();
            });
            patterns.addView(rb);
        }
        look.addView(patterns);
        col.addView(look, margins(0, 0, 0, 16));

        // 4. reading window
        LinearLayout win = card();
        Switch winSwitch = new Switch(this);
        winSwitch.setText("Reading window");
        winSwitch.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        winSwitch.setTypeface(Typeface.DEFAULT_BOLD);
        winSwitch.setChecked(prefs.getBoolean(Prefs.WINDOW, false));
        winSwitch.setOnCheckedChangeListener((b, on) -> prefs.edit().putBoolean(Prefs.WINDOW, on).apply());
        win.addView(winSwitch);
        TextView winHelp = text("Only one strip of the screen stays clear, the rest is dark. Drag the blue"
                + " tab on the right edge to move the strip to where you are reading.", 13, false);
        winHelp.setAlpha(0.75f);
        win.addView(winHelp, margins(0, 4, 0, 10));
        win.addView(text("Strip height", 15, true));
        win.addView(slider(Prefs.HEIGHT_MIN, Prefs.HEIGHT_MAX, Prefs.windowHeight(prefs),
                v -> prefs.edit().putInt(Prefs.WINDOW_HEIGHT, v).apply()));
        col.addView(win, margins(0, 0, 0, 16));

        // 5. automatic
        LinearLayout auto = card();
        auto.addView(text("Turn on by itself", 16, true));
        TextView autoHelp = text("Pick apps such as your bank, messages or password manager. The shade"
                + " turns on when you open one and off when you leave it.", 13, false);
        autoHelp.setAlpha(0.75f);
        auto.addView(autoHelp, margins(0, 4, 0, 10));
        appsButton = button("Choose apps", v -> chooseApps());
        auto.addView(appsButton);
        col.addView(auto, margins(0, 0, 0, 16));

        // 6. honesty
        TextView about = text("How this differs from the Galaxy S26 Ultra's Privacy Display: Samsung's"
                + " screen has two kinds of pixels and switches off the ones that shine sideways, so the"
                + " picture stays bright for you and goes dark from the side. No app can change how a"
                + " screen's pixels shine. Privacy Shade darkens and breaks up the picture for everyone;"
                + " because you are close and straight in front, you can still read it, while from a"
                + " distance and an angle it is much harder. It has no internet access: nothing leaves"
                + " your phone.", 13, false);
        about.setAlpha(0.7f);
        col.addView(about);

        ScrollView scroll = new ScrollView(this);
        scroll.addView(col);
        // keep clear of the status bar and the navigation bar (the app is drawn edge to edge)
        scroll.setOnApplyWindowInsetsListener((v, insets) -> {
            @SuppressWarnings("deprecation") int top = insets.getSystemWindowInsetTop();
            @SuppressWarnings("deprecation") int bottom = insets.getSystemWindowInsetBottom();
            v.setPadding(0, top, 0, bottom);
            return insets;
        });
        scroll.setClipToPadding(false);
        return scroll;
    }

    private void refresh() {
        boolean ready = serviceOn();
        setupCard.setVisibility(ready ? View.GONE : View.VISIBLE);
        setupStatus.setText("Turn on Privacy Shade in Accessibility settings: it lets the shade cover"
                + " other apps while your taps still go through. Open the settings, find Privacy Shade"
                + " (on Samsung: Installed apps), and turn it on.");
        onSwitch.setChecked(ready && Prefs.on(this));
        int n = Prefs.autoApps(prefs).size();
        appsButton.setText(n == 0 ? "Choose apps" : "Choose apps (" + n + " chosen)");
    }

    // ---- actions ---------------------------------------------------------------------------

    private boolean serviceOn() {
        if (ShadeService.isRunning()) return true;
        String enabled = Settings.Secure.getString(getContentResolver(),
                Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        if (enabled == null) return false;
        ComponentName me = new ComponentName(this, ShadeService.class);
        TextUtils.SimpleStringSplitter split = new TextUtils.SimpleStringSplitter(':');
        split.setString(enabled);
        for (String s : split) {
            ComponentName c = ComponentName.unflattenFromString(s);
            if (me.equals(c)) return true;
        }
        return false;
    }

    private void openAccessibilitySettings() {
        startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS));
    }

    private void openAppInfo() {
        startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                Uri.fromParts("package", getPackageName(), null)));
    }

    private void addTile() {
        if (Build.VERSION.SDK_INT < 33) return;
        StatusBarManager sbm = getSystemService(StatusBarManager.class);
        if (sbm == null) return;
        sbm.requestAddTileService(new ComponentName(this, ShadeTileService.class), "Privacy Shade",
                Icon.createWithResource(this, R.drawable.ic_shade), getMainExecutor(), result -> {
                    if (result == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ALREADY_ADDED) {
                        Toast.makeText(this, "It is already in Quick Settings", Toast.LENGTH_SHORT).show();
                    }
                });
    }

    private static final class App {
        final String pkg, label;
        App(String pkg, String label) { this.pkg = pkg; this.label = label; }
    }

    private void chooseApps() {
        appsButton.setEnabled(false);
        new Thread(() -> {
            PackageManager pm = getPackageManager();
            Intent launcher = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
            List<App> apps = new ArrayList<>();
            Set<String> seen = new java.util.HashSet<>();
            for (ResolveInfo ri : pm.queryIntentActivities(launcher, 0)) {
                String pkg = ri.activityInfo.packageName;
                if (pkg.equals(getPackageName()) || !seen.add(pkg)) continue;
                apps.add(new App(pkg, String.valueOf(ri.loadLabel(pm))));
            }
            Collections.sort(apps, (a, b) -> a.label.compareToIgnoreCase(b.label));
            runOnUiThread(() -> {
                appsButton.setEnabled(true);
                if (!isFinishing()) showAppDialog(apps);
            });
        }).start();
    }

    private void showAppDialog(List<App> apps) {
        Set<String> chosen = Prefs.autoApps(prefs);
        String[] labels = new String[apps.size()];
        boolean[] checked = new boolean[apps.size()];
        for (int i = 0; i < apps.size(); i++) {
            labels[i] = apps.get(i).label;
            checked[i] = chosen.contains(apps.get(i).pkg);
        }
        new AlertDialog.Builder(this)
                .setTitle("Turn on by itself in")
                .setMultiChoiceItems(labels, checked, (d, which, isChecked) -> checked[which] = isChecked)
                .setPositiveButton("Save", (d, w) -> {
                    Set<String> out = new java.util.HashSet<>();
                    for (int i = 0; i < apps.size(); i++) if (checked[i]) out.add(apps.get(i).pkg);
                    prefs.edit().putStringSet(Prefs.AUTO_APPS, out).apply();
                    refresh();
                })
                .setNegativeButton("Cancel", null)
                .show();
    }

    // ---- small view helpers ----------------------------------------------------------------

    private interface IntChange { void on(int value); }

    private SeekBar slider(int min, int max, int value, IntChange change) {
        SeekBar s = new SeekBar(this);
        s.setMin(min);
        s.setMax(max);
        s.setProgress(value);
        s.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar b, int v, boolean fromUser) {
                if (fromUser) change.on(v);
            }
            @Override public void onStartTrackingTouch(SeekBar b) {}
            @Override public void onStopTrackingTouch(SeekBar b) {}
        });
        s.setPadding(px(4), px(12), px(4), px(12));
        return s;
    }

    private TextView text(String s, int sp, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    private Button button(String s, View.OnClickListener click) {
        Button b = new Button(this);
        b.setText(s);
        b.setAllCaps(false);
        b.setOnClickListener(click);
        return b;
    }

    private LinearLayout card() {
        LinearLayout c = new LinearLayout(this);
        c.setOrientation(LinearLayout.VERTICAL);
        c.setGravity(Gravity.START);
        int p = px(16);
        c.setPadding(p, p, p, p);
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(px(16));
        bg.setColor(0x146EA8FF);
        bg.setStroke(px(1), 0x336EA8FF);
        c.setBackground(bg);
        return c;
    }

    private LinearLayout.LayoutParams margins(int l, int t, int r, int b) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(px(l), px(t), px(r), px(b));
        return lp;
    }

    private int px(float v) { return Math.round(v * dp); }
}
