package com.nexora.privacyshade;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.StatusBarManager;
import android.content.ComponentName;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.content.res.Configuration;
import android.content.res.TypedArray;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.Icon;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.DisplayMetrics;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.HapticFeedbackConstants;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.view.WindowInsetsController;
import android.widget.Button;
import android.widget.CompoundButton;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.RadioButton;
import android.widget.RadioGroup;
import android.widget.ScrollView;
import android.widget.SeekBar;
import android.widget.Switch;
import android.widget.TextView;
import android.widget.Toast;

import com.nexora.privacyshade.core.PrivacyModel;
import com.nexora.privacyshade.core.ShadeParams;

import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * The settings screen. Every change is saved at once; the shade (ShadeService) and the live preview
 * here follow it. The preview is drawn by the same ShadeView and the same model as the real shade.
 */
public final class MainActivity extends Activity implements SharedPreferences.OnSharedPreferenceChangeListener,
        ShadeBus.Listener, SensorEventListener {

    private static final int REQUEST_GUARD = 1;
    private static final int GOOD = 0xFF2E9E5B, MIDDLE = 0xFFD99A1E, BAD = 0xFFD9473F;

    private SharedPreferences prefs;
    private float dp;
    private int accent;

    private SensorManager sensors;
    private float lux = Float.NaN;

    private View setupCard;
    private TextView statusChip;
    private Switch shadeSwitch, guardSwitch;
    private ShadeView preview;
    private TextView levelValue, estimateYou, estimateThem, estimateNote, guardStatus;
    private Button appsButton;
    private View windowHeightRow, guardBlackoutSwitch;
    private boolean refreshing;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        requestWindowFeature(Window.FEATURE_NO_TITLE); // the screen has its own big title
        prefs = Prefs.get(this);
        dp = getResources().getDisplayMetrics().density;
        accent = themeColor(android.R.attr.colorAccent, 0xFF6EA8FF);
        sensors = getSystemService(SensorManager.class);
        setContentView(build());
        // edge to edge on Android 15: dark status bar icons on a light background
        boolean night = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && !night) {
            int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                    | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) c.setSystemBarsAppearance(light, light);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        prefs.registerOnSharedPreferenceChangeListener(this);
        ShadeBus.add(this);
        Sensor light = sensors == null ? null : sensors.getDefaultSensor(Sensor.TYPE_LIGHT);
        if (light != null) sensors.registerListener(this, light, SensorManager.SENSOR_DELAY_NORMAL);
        // The guard can only start while the app is open: if it was on and Android stopped it, start it again.
        if (Prefs.guard(prefs) && !ShadeBus.guardRunning() && hasCamera()) GuardService.start(this);
        refresh();
    }

    @Override
    protected void onPause() {
        super.onPause();
        prefs.unregisterOnSharedPreferenceChangeListener(this);
        ShadeBus.remove(this);
        if (sensors != null) sensors.unregisterListener(this);
    }

    @Override
    public void onSharedPreferenceChanged(SharedPreferences p, String key) {
        refresh();
    }

    @Override
    public void onBusChanged() {
        refresh();
    }

    @Override
    public void onSensorChanged(SensorEvent e) {
        float v = Math.max(0, e.values[0]);
        float before = lux;
        lux = Float.isNaN(lux) ? v : lux + 0.2f * (v - lux);
        if (Float.isNaN(before) || Math.abs(Math.log((lux + 1) / (before + 1))) > 0.1) refresh();
    }

    @Override
    public void onAccuracyChanged(Sensor sensor, int accuracy) {}

    // ---- the screen ----------------------------------------------------------------------------

    private View build() {
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        int pad = px(20);
        col.setPadding(pad, px(12), pad, px(28));

        // header: name, status, the main switch
        LinearLayout head = new LinearLayout(this);
        head.setGravity(Gravity.CENTER_VERTICAL);
        TextView title = text(getString(R.string.app_name), 28, true);
        head.addView(title, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        statusChip = text("", 13, true);
        statusChip.setPadding(px(12), px(5), px(12), px(5));
        head.addView(statusChip);
        col.addView(head);
        col.addView(muted(getString(R.string.tagline), 15), margins(0, 4, 0, 16));

        // 1. setup, shown until the service is on
        LinearLayout setup = card();
        setup.addView(text(getString(R.string.setup_title), 18, true));
        setup.addView(text(getString(R.string.setup_text), 15, false), margins(0, 6, 0, 10));
        setup.addView(button(getString(R.string.setup_open), v -> startActivity(new Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS))));
        setup.addView(muted(getString(R.string.setup_restricted), 13), margins(0, 10, 0, 6));
        setup.addView(button(getString(R.string.setup_app_info), v -> startActivity(new Intent(
                Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null)))));
        setupCard = setup;
        col.addView(setup, margins(0, 0, 0, 16));

        // 2. the main switch and the preview
        LinearLayout main = card();
        shadeSwitch = bigSwitch(getString(R.string.shade_switch), (b, on) -> {
            if (refreshing) return;
            if (on && !serviceOn()) {
                b.setChecked(false);
                toast(getString(R.string.setup_first));
                return;
            }
            b.performHapticFeedback(HapticFeedbackConstants.CONTEXT_CLICK);
            Prefs.setOn(this, on);
        });
        main.addView(shadeSwitch);
        main.addView(muted(getString(R.string.preview_title), 13), margins(0, 12, 0, 6));
        main.addView(buildPreview(), new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, px(170)));
        estimateYou = text("", 14, false);
        estimateThem = text("", 14, false);
        main.addView(estimateYou, margins(0, 10, 0, 0));
        main.addView(estimateThem, margins(0, 4, 0, 0));
        estimateNote = muted("", 12);
        main.addView(estimateNote, margins(0, 6, 0, 0));
        main.addView(linkButton(getString(R.string.how_it_works), v -> new AlertDialog.Builder(this)
                .setTitle(R.string.how_it_works).setMessage(R.string.how_it_works_text)
                .setPositiveButton(R.string.close, null).show()));
        col.addView(main, margins(0, 0, 0, 16));

        // 3. level and look
        LinearLayout look = card();
        LinearLayout levelHead = new LinearLayout(this);
        levelHead.addView(text(getString(R.string.level_title), 16, true),
                new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1));
        levelValue = text("", 16, true);
        levelValue.setTextColor(accent);
        levelHead.addView(levelValue);
        look.addView(levelHead);
        look.addView(slider(Prefs.LEVEL_MIN, 100, (int) Math.round(Prefs.level(prefs) * 100),
                getString(R.string.level_title), v -> prefs.edit().putInt(Prefs.LEVEL, v).apply()));
        look.addView(smallSwitch(getString(R.string.adaptive), Prefs.adaptive(prefs),
                (b, on) -> prefs.edit().putBoolean(Prefs.ADAPTIVE, on).apply()), margins(0, 4, 0, 0));
        look.addView(muted(getString(R.string.adaptive_help), 13));
        look.addView(text(getString(R.string.pattern_title), 16, true), margins(0, 14, 0, 0));
        RadioGroup patterns = new RadioGroup(this);
        int[] names = {R.string.pattern_none, R.string.pattern_lines, R.string.pattern_grain};
        for (int i = 0; i < names.length; i++) {
            RadioButton rb = new RadioButton(this);
            rb.setId(View.generateViewId());
            rb.setText(names[i]);
            rb.setMinHeight(px(48));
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
        win.addView(bigSwitch(getString(R.string.window_switch), Prefs.window(prefs),
                (b, on) -> prefs.edit().putBoolean(Prefs.WINDOW, on).apply()));
        win.addView(muted(getString(R.string.window_help), 13), margins(0, 4, 0, 6));
        LinearLayout heightRow = new LinearLayout(this);
        heightRow.setOrientation(LinearLayout.VERTICAL);
        heightRow.addView(text(getString(R.string.window_height), 15, true));
        heightRow.addView(slider(Prefs.HEIGHT_MIN, Prefs.HEIGHT_MAX, Prefs.windowHeight(prefs),
                getString(R.string.window_height), v -> prefs.edit().putInt(Prefs.WINDOW_HEIGHT, v).apply()));
        windowHeightRow = heightRow;
        win.addView(heightRow);
        col.addView(win, margins(0, 0, 0, 16));

        // 5. automatic
        LinearLayout auto = card();
        auto.addView(text(getString(R.string.auto_title), 18, true));
        auto.addView(muted(getString(R.string.auto_apps_help), 13), margins(0, 6, 0, 8));
        appsButton = button(getString(R.string.auto_apps_choose), v -> chooseApps());
        auto.addView(appsButton);
        auto.addView(smallSwitch(getString(R.string.password_switch), Prefs.passwordAuto(prefs),
                (b, on) -> prefs.edit().putBoolean(Prefs.PASSWORD_AUTO, on).apply()), margins(0, 12, 0, 0));
        auto.addView(muted(getString(R.string.password_help), 13));
        col.addView(auto, margins(0, 0, 0, 16));

        // 6. shoulder-surfer alert
        LinearLayout guard = card();
        guard.addView(text(getString(R.string.guard_title), 18, true));
        guardSwitch = bigSwitch(getString(R.string.guard_switch), (b, on) -> {
            if (refreshing) return;
            if (on) turnGuardOn();
            else {
                prefs.edit().putBoolean(Prefs.GUARD, false).apply();
                GuardService.stop(this);
            }
        });
        guard.addView(guardSwitch, margins(0, 4, 0, 0));
        guard.addView(muted(getString(R.string.guard_help), 13));
        guardStatus = text("", 14, true);
        guard.addView(guardStatus, margins(0, 8, 0, 0));
        guardBlackoutSwitch = smallSwitch(getString(R.string.guard_blackout), Prefs.guardBlackout(prefs),
                (b, on) -> prefs.edit().putBoolean(Prefs.GUARD_BLACKOUT, on).apply());
        guard.addView(guardBlackoutSwitch, margins(0, 6, 0, 0));
        col.addView(guard, margins(0, 0, 0, 16));

        // 7. quick settings
        LinearLayout qs = card();
        qs.addView(muted(getString(R.string.quick_settings_tip), 13));
        if (Build.VERSION.SDK_INT >= 33) {
            qs.addView(button(getString(R.string.quick_settings_add), v -> addTile()), margins(0, 8, 0, 0));
        }
        col.addView(qs, margins(0, 0, 0, 16));

        TextView note = muted(getString(R.string.privacy_note), 13);
        note.setGravity(Gravity.CENTER);
        col.addView(note);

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

    /** A sample banking screen, always light, with the real shade drawn over it. */
    private View buildPreview() {
        FrameLayout frame = new FrameLayout(this);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(Color.WHITE);
        bg.setCornerRadius(px(14));
        frame.setBackground(bg);
        frame.setClipToOutline(true);
        frame.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);

        LinearLayout sample = new LinearLayout(this);
        sample.setOrientation(LinearLayout.VERTICAL);
        sample.setPadding(px(16), px(12), px(16), px(12));
        sample.addView(sampleText(getString(R.string.preview_bank), 17, true));
        sample.addView(sampleText(getString(R.string.preview_balance_label), 13, false));
        sample.addView(sampleText(getString(R.string.preview_balance), 26, true));
        sample.addView(sampleText(getString(R.string.preview_row1), 14, false));
        sample.addView(sampleText(getString(R.string.preview_row2), 14, false));
        frame.addView(sample);

        preview = new ShadeView(this);
        frame.addView(preview, new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        return frame;
    }

    private TextView sampleText(String s, int sp, boolean bold) {
        TextView t = text(s, sp, bold);
        t.setTextColor(0xFF111111);
        return t;
    }

    /** Brings every view in line with the settings and the running state. */
    private void refresh() {
        if (preview == null) return;
        refreshing = true;
        boolean ready = serviceOn();
        boolean on = ready && Prefs.on(this);
        setupCard.setVisibility(ready ? View.GONE : View.VISIBLE);
        shadeSwitch.setChecked(on);
        chip(!ready ? getString(R.string.status_setup) : on ? getString(R.string.status_protected)
                        : ShadeBus.guardRunning() ? getString(R.string.status_watching) : getString(R.string.status_off),
                !ready ? MIDDLE : on || ShadeBus.guardRunning() ? GOOD : 0xFF7A7F8A);

        // the preview and the estimate, from the same model as the shade
        double level = Prefs.level(prefs);
        float shownLux = !Float.isNaN(lux) ? lux : ShadeBus.lux();
        ShadeParams p = PrivacyModel.params(level, shownLux, Prefs.adaptive(prefs), xdpi());
        preview.configure(p, Prefs.pattern(prefs), Prefs.window(prefs), Math.max(34, Prefs.windowHeight(prefs)),
                0.62f, null);
        levelValue.setText(Math.round(level * 100) + "%");
        PrivacyModel.Estimate e = PrivacyModel.estimate(p, shownLux);
        estimate(estimateYou, getString(R.string.estimate_you), e.user);
        estimate(estimateThem, getString(R.string.estimate_onlooker), e.onlooker);
        estimateNote.setText(getString(R.string.estimate_note, Float.isNaN(shownLux)
                ? getString(R.string.estimate_lux_default) : getString(R.string.estimate_lux, Math.round(shownLux))));

        windowHeightRow.setVisibility(Prefs.window(prefs) ? View.VISIBLE : View.GONE);
        int n = Prefs.autoApps(prefs).size();
        appsButton.setText(n == 0 ? getString(R.string.auto_apps_choose) : getString(R.string.auto_apps_chosen, n));

        boolean guardOn = Prefs.guard(prefs);
        guardSwitch.setChecked(guardOn);
        guardBlackoutSwitch.setVisibility(guardOn ? View.VISIBLE : View.GONE);
        String problem = ShadeBus.guardProblem();
        if (!guardOn) {
            guardStatus.setVisibility(View.GONE);
        } else {
            guardStatus.setVisibility(View.VISIBLE);
            if (problem != null) {
                guardStatus.setText(problem);
                guardStatus.setTextColor(MIDDLE);
            } else if (ShadeBus.guardAlert()) {
                guardStatus.setText(R.string.guard_status_alert);
                guardStatus.setTextColor(BAD);
            } else if (ShadeBus.facesSeen() >= 0) {
                guardStatus.setText(getString(R.string.guard_status_faces, ShadeBus.facesSeen()));
                guardStatus.setTextColor(GOOD);
            } else {
                guardStatus.setText(R.string.guard_status_starting);
                guardStatus.setTextColor(0xFF7A7F8A);
            }
        }
        refreshing = false;
    }

    private void estimate(TextView view, String who, double reserve) {
        PrivacyModel.Legibility l = PrivacyModel.legibility(reserve);
        int word, color;
        switch (l) {
            case EASY: word = R.string.legibility_easy; break;
            case EFFORT: word = R.string.legibility_effort; break;
            case BARELY: word = R.string.legibility_barely; break;
            default: word = R.string.legibility_unreadable; break;
        }
        // for you, easy is good; for the onlooker, it is the other way round
        boolean forYou = view == estimateYou;
        int rank = l.ordinal(); // 0 easy .. 3 unreadable
        if (forYou) color = rank <= 1 ? GOOD : rank == 2 ? MIDDLE : BAD;
        else color = rank >= 2 ? GOOD : rank == 1 ? MIDDLE : BAD;
        view.setText("● " + who + ": " + getString(word));
        view.setTextColor(color);
    }

    private void chip(String label, int color) {
        statusChip.setText(label);
        statusChip.setTextColor(color);
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(px(14));
        bg.setColor((color & 0x00FFFFFF) | 0x22000000);
        bg.setStroke(px(1), (color & 0x00FFFFFF) | 0x66000000);
        statusChip.setBackground(bg);
    }

    // ---- actions -------------------------------------------------------------------------------

    private boolean serviceOn() {
        if (ShadeService.isRunning()) return true;
        String enabled = Settings.Secure.getString(getContentResolver(), Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES);
        if (enabled == null) return false;
        ComponentName me = new ComponentName(this, ShadeService.class);
        TextUtils.SimpleStringSplitter split = new TextUtils.SimpleStringSplitter(':');
        split.setString(enabled);
        for (String s : split) {
            if (me.equals(ComponentName.unflattenFromString(s))) return true;
        }
        return false;
    }

    private boolean hasCamera() {
        return checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED;
    }

    private void turnGuardOn() {
        List<String> ask = new ArrayList<>();
        if (!hasCamera()) ask.add(Manifest.permission.CAMERA);
        if (Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            ask.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (ask.isEmpty()) startGuard();
        else requestPermissions(ask.toArray(new String[0]), REQUEST_GUARD);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode != REQUEST_GUARD) return;
        if (hasCamera()) {
            startGuard();
        } else {
            toast(getString(R.string.guard_needs_camera));
            refresh();
        }
    }

    private void startGuard() {
        prefs.edit().putBoolean(Prefs.GUARD, true).apply();
        if (!GuardService.start(this)) ShadeBus.setGuardProblem(getString(R.string.guard_problem_start));
    }

    private void addTile() {
        if (Build.VERSION.SDK_INT < 33) return;
        StatusBarManager sbm = getSystemService(StatusBarManager.class);
        if (sbm == null) return;
        sbm.requestAddTileService(new ComponentName(this, ShadeTileService.class), getString(R.string.tile_label),
                Icon.createWithResource(this, R.drawable.ic_shade), getMainExecutor(), result -> {
                    if (result == StatusBarManager.TILE_ADD_REQUEST_RESULT_TILE_ALREADY_ADDED) {
                        toast(getString(R.string.quick_settings_already));
                    }
                });
    }

    private static final class App {
        final String pkg, label;

        App(String pkg, String label) {
            this.pkg = pkg;
            this.label = label;
        }
    }

    private void chooseApps() {
        appsButton.setEnabled(false);
        new Thread(() -> {
            PackageManager pm = getPackageManager();
            Intent launcher = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
            List<App> apps = new ArrayList<>();
            Set<String> seen = new HashSet<>();
            for (ResolveInfo ri : pm.queryIntentActivities(launcher, 0)) {
                String pkg = ri.activityInfo.packageName;
                if (pkg.equals(getPackageName()) || !seen.add(pkg)) continue;
                apps.add(new App(pkg, String.valueOf(ri.loadLabel(pm))));
            }
            Collections.sort(apps, (a, b) -> a.label.compareToIgnoreCase(b.label));
            runOnUiThread(() -> {
                appsButton.setEnabled(true);
                if (!isFinishing() && !isDestroyed()) showAppDialog(apps);
            });
        }, "PrivacyShade-apps").start();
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
                .setTitle(R.string.auto_apps_dialog)
                .setMultiChoiceItems(labels, checked, (d, which, isChecked) -> checked[which] = isChecked)
                .setPositiveButton(R.string.save, (d, w) -> {
                    Set<String> out = new HashSet<>();
                    for (int i = 0; i < apps.size(); i++) if (checked[i]) out.add(apps.get(i).pkg);
                    prefs.edit().putStringSet(Prefs.AUTO_APPS, out).apply();
                })
                .setNegativeButton(R.string.cancel, null)
                .show();
    }

    private double xdpi() {
        DisplayMetrics m = getResources().getDisplayMetrics();
        return m.xdpi >= 0.6f * m.densityDpi && m.xdpi <= 1.6f * m.densityDpi ? m.xdpi : m.densityDpi;
    }

    private void toast(String s) {
        Toast.makeText(this, s, Toast.LENGTH_SHORT).show();
    }

    // ---- small view helpers --------------------------------------------------------------------

    private interface IntChange {
        void on(int value);
    }

    private SeekBar slider(int min, int max, int value, String description, IntChange change) {
        SeekBar s = new SeekBar(this);
        s.setMin(min);
        s.setMax(max);
        s.setProgress(value);
        s.setContentDescription(description);
        s.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            @Override public void onProgressChanged(SeekBar b, int v, boolean fromUser) {
                if (fromUser) change.on(v);
            }

            @Override public void onStartTrackingTouch(SeekBar b) {}

            @Override public void onStopTrackingTouch(SeekBar b) {}
        });
        s.setMinimumHeight(px(48));
        s.setPadding(px(4), px(14), px(4), px(14));
        return s;
    }

    private Switch bigSwitch(String label, CompoundButton.OnCheckedChangeListener l) {
        Switch s = new Switch(this);
        s.setText(label);
        s.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
        s.setTypeface(Typeface.DEFAULT_BOLD);
        s.setMinHeight(px(48));
        s.setOnCheckedChangeListener(l);
        return s;
    }

    private Switch bigSwitch(String label, boolean checked, CompoundButton.OnCheckedChangeListener l) {
        Switch s = bigSwitch(label, null);
        s.setChecked(checked);
        s.setOnCheckedChangeListener(l);
        return s;
    }

    private Switch smallSwitch(String label, boolean checked, CompoundButton.OnCheckedChangeListener l) {
        Switch s = new Switch(this);
        s.setText(label);
        s.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        s.setMinHeight(px(48));
        s.setChecked(checked);
        s.setOnCheckedChangeListener(l);
        return s;
    }

    private TextView text(String s, int sp, boolean bold) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    private TextView muted(String s, int sp) {
        TextView t = text(s, sp, false);
        t.setAlpha(0.72f);
        return t;
    }

    private Button button(String s, View.OnClickListener click) {
        Button b = new Button(this);
        b.setText(s);
        b.setAllCaps(false);
        b.setOnClickListener(click);
        return b;
    }

    private Button linkButton(String s, View.OnClickListener click) {
        Button b = button(s, click);
        b.setBackground(null);
        b.setTextColor(accent);
        b.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
        b.setPadding(0, 0, 0, 0);
        return b;
    }

    private LinearLayout card() {
        LinearLayout c = new LinearLayout(this);
        c.setOrientation(LinearLayout.VERTICAL);
        int p = px(16);
        c.setPadding(p, p, p, p);
        GradientDrawable bg = new GradientDrawable();
        bg.setCornerRadius(px(18));
        bg.setColor((accent & 0x00FFFFFF) | 0x14000000);
        bg.setStroke(px(1), (accent & 0x00FFFFFF) | 0x30000000);
        c.setBackground(bg);
        return c;
    }

    private LinearLayout.LayoutParams margins(int l, int t, int r, int b) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.setMargins(px(l), px(t), px(r), px(b));
        return lp;
    }

    private int themeColor(int attr, int fallback) {
        TypedArray a = obtainStyledAttributes(new int[] {attr});
        try {
            return a.getColor(0, fallback);
        } finally {
            a.recycle();
        }
    }

    private int px(float v) {
        return Math.round(v * dp);
    }
}
