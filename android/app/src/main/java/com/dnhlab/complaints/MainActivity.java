package com.dnhlab.complaints;

import android.app.Activity;
import android.graphics.Color;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/** Native dashboard foundation. API-backed screens are added without changing the portal contract. */
public final class MainActivity extends Activity {
    private static final int NAVY = Color.rgb(18, 59, 120);
    private static final int BLUE = Color.rgb(37, 99, 235);
    private LinearLayout content;
    private String selected = "lab";

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        showDashboard();
    }

    private TextView text(String value, float size, int color) {
        TextView t = new TextView(this); t.setText(value); t.setTextSize(size); t.setTextColor(color);
        t.setPadding(20, 14, 20, 14); return t;
    }
    private Button tab(String label, String value) {
        Button b = new Button(this); b.setText(label); b.setAllCaps(false); b.setTextSize(14);
        b.setTextColor(selected.equals(value) ? Color.WHITE : NAVY);
        b.setBackgroundColor(selected.equals(value) ? NAVY : Color.WHITE);
        b.setOnClickListener(v -> { selected = value; showDashboard(); });
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, 58, 1); p.setMargins(6, 6, 6, 6); b.setLayoutParams(p); return b;
    }
    private Button filter(String label) {
        Button b = new Button(this); b.setText(label); b.setAllCaps(false); b.setTextSize(13); b.setTextColor(NAVY);
        b.setOnClickListener(v -> { /* Native filter dialog will use /api/masters/meta values. */ });
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, 52); p.setMargins(0, 4, 0, 4); b.setLayoutParams(p); return b;
    }
    private void showDashboard() {
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setBackgroundColor(Color.rgb(244,247,252));
        TextView header = text("Samagra Shiksha · DNH\nEducation Department · ICT Lab Management & Monitoring", 18, Color.WHITE);
        header.setBackgroundColor(NAVY); header.setGravity(Gravity.CENTER_VERTICAL); root.addView(header, new LinearLayout.LayoutParams(-1, 86));
        LinearLayout tabs = new LinearLayout(this); tabs.setPadding(8, 8, 8, 8); tabs.setBackgroundColor(Color.WHITE);
        tabs.addView(tab("Lab Dashboard", "lab")); tabs.addView(tab("Smart TV Dashboard", "smart-tv")); tabs.addView(tab("Other Dashboard", "other")); root.addView(tabs);
        ScrollView scroll = new ScrollView(this); content = new LinearLayout(this); content.setOrientation(LinearLayout.VERTICAL); content.setPadding(16, 12, 16, 24);
        content.addView(text(selected.equals("smart-tv") ? "Smart TV Dashboard" : selected.equals("other") ? "Other Dashboard" : "Lab Dashboard", 26, Color.rgb(25,35,55)));
        content.addView(filter("Academic year")); content.addView(filter("All districts")); content.addView(filter("All blocks")); content.addView(filter(selected.equals("smart-tv") ? "All Smart TV brands" : selected.equals("other") ? "All devices" : "Any lab status"));
        content.addView(text("Approved school submissions", 16, Color.DKGRAY));
        addCard("Total Active Schools", "—");
        if (selected.equals("smart-tv")) addCard("Smart TV Installed", "—");
        else if (selected.equals("other")) { addCard("Interactive Flat Panels", "—"); addCard("Projectors Installed", "—"); }
        else { addCard("Schools with ICT Lab", "—"); addCard("Total Computers", "—"); addCard("Internet Connected Schools", "—"); }
        scroll.addView(content); root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1)); setContentView(root);
    }
    private void addCard(String label, String value) {
        TextView card = text(label + "\n" + value, 18, NAVY); card.setBackgroundColor(Color.WHITE);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, 100); p.setMargins(0, 6, 0, 6); content.addView(card, p);
    }
}
