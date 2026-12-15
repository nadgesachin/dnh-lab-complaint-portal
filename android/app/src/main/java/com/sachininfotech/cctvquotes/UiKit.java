package com.sachininfotech.cctvquotes;

import android.content.Context;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.view.Gravity;
import android.view.View;
import android.widget.*;

/** Reusable DNH Govt UI primitives for native Android screens. */
public class UiKit {
  public static final int INK = Color.rgb(15, 23, 42), MUTED = Color.rgb(100, 116, 139),
      BG = Color.rgb(244, 247, 250), CARD = Color.WHITE, NAVY = Color.rgb(11, 42, 91),
      BLUE = Color.rgb(21, 94, 239), SAFFRON = Color.rgb(255, 153, 51), BORDER = Color.rgb(226, 232, 240),
      AMBER = Color.rgb(217, 119, 6), RED = Color.rgb(220, 38, 38), GREEN = Color.rgb(19, 136, 8);

  public static int d(Context c, float n) { return (int) (n * c.getResources().getDisplayMetrics().density + 0.5f); }
  public static LinearLayout col(Context c) { LinearLayout l = new LinearLayout(c); l.setOrientation(LinearLayout.VERTICAL); return l; }
  public static LinearLayout row(Context c) { LinearLayout l = new LinearLayout(c); l.setOrientation(LinearLayout.HORIZONTAL); l.setGravity(Gravity.CENTER_VERTICAL); return l; }
  public static LinearLayout.LayoutParams lp(Context c, int w, int h) { return new LinearLayout.LayoutParams(w < 0 ? w : d(c, w), h < 0 ? h : d(c, h)); }
  public static void gap(Context c, LinearLayout host, int h) { View v = new View(c); host.addView(v, lp(c, 1, h)); }
  public static void inset(Context c, View v, int l, int t, int r, int b) { v.setPadding(d(c, l), d(c, t), d(c, r), d(c, b)); }

  public static GradientDrawable shape(Context c, int color, float radius) {
    GradientDrawable g = new GradientDrawable(); g.setColor(color); g.setCornerRadius(d(c, radius)); return g;
  }

  public static GradientDrawable stroke(Context c, int color, int border, float radius) {
    GradientDrawable g = shape(c, color, radius); g.setStroke(d(c, 1), border); return g;
  }

  public static TextView label(Context c, String s, int size, int color, boolean bold) {
    TextView t = new TextView(c); t.setText(s); t.setTextSize(size); t.setTextColor(color);
    if (bold) t.setTypeface(null, 1);
    return t;
  }

  public static LinearLayout card(Context c) {
    LinearLayout l = col(c); l.setBackground(stroke(c, CARD, BORDER, 14)); l.setElevation(d(c, 1)); inset(c, l, 14, 14, 14, 14); return l;
  }

  public static EditText input(Context c, String hint, String value, int inputType) {
    EditText e = new EditText(c); e.setHint(hint); e.setText(value == null ? "" : value); e.setInputType(inputType);
    e.setTextSize(15); e.setTextColor(INK); e.setBackground(stroke(c, Color.WHITE, BORDER, 10));
    inset(c, e, 12, 10, 12, 10); e.setMinHeight(d(c, 46)); return e;
  }

  public static EditText addLabeledInput(Context c, LinearLayout host, String title, String value, int inputType) {
    host.addView(label(c, title, 12, MUTED, true));
    gap(c, host, 3);
    EditText e = input(c, title, value, inputType);
    host.addView(e);
    gap(c, host, 8);
    return e;
  }

  public static Spinner spinner(Context c, String[] options, String selected) {
    Spinner s = new Spinner(c);
    ArrayAdapter<String> adapter = new ArrayAdapter<>(c, android.R.layout.simple_spinner_dropdown_item, options);
    s.setAdapter(adapter); s.setBackground(stroke(c, Color.WHITE, BORDER, 10)); s.setMinimumHeight(d(c, 46));
    if (selected != null && !selected.isEmpty()) {
      for (int i = 0; i < options.length; i++) if (options[i].equalsIgnoreCase(selected)) { s.setSelection(i); break; }
    }
    return s;
  }

  public static Button primaryBtn(Context c, String text, View.OnClickListener onClick) {
    Button b = new Button(c); b.setText(text); b.setAllCaps(false); b.setTextColor(Color.WHITE); b.setTextSize(14);
    b.setBackground(shape(c, BLUE, 10)); b.setMinHeight(d(c, 46)); b.setOnClickListener(onClick); return b;
  }

  public static Button outlineBtn(Context c, String text, View.OnClickListener onClick) {
    Button b = new Button(c); b.setText(text); b.setAllCaps(false); b.setTextColor(NAVY); b.setTextSize(14);
    b.setBackground(stroke(c, Color.WHITE, BORDER, 10)); b.setMinHeight(d(c, 44)); b.setOnClickListener(onClick); return b;
  }

  public static TextView badge(Context c, String text, int fg, int bg) {
    TextView t = label(c, text, 11, fg, true); t.setBackground(shape(c, bg, 12)); inset(c, t, 10, 4, 10, 4); return t;
  }

  public static LinearLayout loader(Context c, String text) {
    LinearLayout box = row(c);
    inset(c, box, 8, 14, 8, 14);
    ProgressBar pb = new ProgressBar(c, null, android.R.attr.progressBarStyleSmall);
    box.addView(pb);
    box.addView(new View(c), lp(c, 10, 1));
    box.addView(label(c, text, 13, MUTED, false));
    return box;
  }

  public static int parseInt(EditText e) {
    try { return Math.max(0, Integer.parseInt(e.getText().toString().trim())); }
    catch (Exception ex) { return 0; }
  }

  public static String optName(org.json.JSONObject o, String key, String fallback) {
    if (o == null) return fallback;
    org.json.JSONObject sub = o.optJSONObject(key);
    if (sub != null) {
      String n = sub.optString("name", sub.optString("title", ""));
      if (!n.isEmpty()) return n;
    }
    String raw = o.optString(key, "");
    if (raw.isEmpty() || raw.startsWith("{") || "null".equals(raw)) return fallback;
    return raw;
  }

  public static String optId(org.json.JSONObject o, String key, String fallback) {
    if (o == null) return fallback;
    org.json.JSONObject sub = o.optJSONObject(key);
    if (sub != null) {
      String id = sub.optString("_id", sub.optString("id", ""));
      if (!id.isEmpty()) return id;
    }
    String raw = o.optString(key, "");
    if (raw.isEmpty() || raw.startsWith("{") || "null".equals(raw)) return fallback;
    return raw;
  }
}
