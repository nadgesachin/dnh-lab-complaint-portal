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
import android.widget.EditText;
import android.widget.Toast;
import android.app.AlertDialog;
import org.json.JSONObject;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;

/** Native dashboard foundation. API-backed screens are added without changing the portal contract. */
public final class MainActivity extends Activity {
    private static final String API = "https://dnh-lab-complaints-api.onrender.com/api";
    private static final int NAVY = Color.rgb(18, 59, 120);
    private static final int BLUE = Color.rgb(37, 99, 235);
    private LinearLayout content;
    private String selected = "lab";
    private final HashMap<String, String> filters = new HashMap<>();

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        if (getPreferences(0).getString("token", "").isEmpty()) showLogin(); else showDashboard();
    }

    private void showLogin() {
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setGravity(Gravity.CENTER_HORIZONTAL); root.setPadding(28, 70, 28, 24); root.setBackgroundColor(Color.rgb(244,247,252));
        TextView title = text("Samagra Shiksha · DNH", 26, NAVY); title.setGravity(Gravity.CENTER); root.addView(title);
        TextView sub = text("ICT Lab Management & Monitoring", 15, Color.DKGRAY); sub.setGravity(Gravity.CENTER); root.addView(sub);
        EditText username = new EditText(this); username.setHint("Username"); username.setSingleLine(); root.addView(username, new LinearLayout.LayoutParams(-1, 58));
        EditText password = new EditText(this); password.setHint("Password"); password.setSingleLine(); password.setInputType(0x81); root.addView(password, new LinearLayout.LayoutParams(-1, 58));
        Button login = new Button(this); login.setText("Login"); login.setAllCaps(false); login.setTextColor(Color.WHITE); login.setBackgroundColor(NAVY); root.addView(login, new LinearLayout.LayoutParams(-1, 58));
        TextView status = text("", 13, Color.rgb(180, 30, 30)); status.setGravity(Gravity.CENTER); root.addView(status);
        login.setOnClickListener(v -> {
            login.setEnabled(false); status.setText("Signing in…");
            new Thread(() -> {
                try {
                    JSONObject body = new JSONObject().put("username", username.getText().toString().trim()).put("password", password.getText().toString());
                    HttpURLConnection c = (HttpURLConnection) new URL(API + "/auth/login").openConnection(); c.setRequestMethod("POST"); c.setDoOutput(true); c.setRequestProperty("Content-Type", "application/json");
                    try (OutputStream out = c.getOutputStream()) { out.write(body.toString().getBytes(StandardCharsets.UTF_8)); }
                    int code = c.getResponseCode(); java.io.InputStream in = code < 400 ? c.getInputStream() : c.getErrorStream(); java.util.Scanner scanner = new java.util.Scanner(in).useDelimiter("\\A"); String response = scanner.hasNext() ? scanner.next() : "{}"; scanner.close();
                    JSONObject result = new JSONObject(response); if (code >= 400) throw new Exception(result.optString("message", "Login failed"));
                    getPreferences(0).edit().putString("token", result.getString("token")).apply(); runOnUiThread(this::showDashboard);
                } catch (Exception e) { runOnUiThread(() -> { login.setEnabled(true); status.setText(e.getMessage()); }); }
            }).start();
        });
        setContentView(root);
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
    private Button filter(String label, String key, String[] options) {
        Button b = new Button(this); b.setText(label); b.setAllCaps(false); b.setTextSize(13); b.setTextColor(NAVY);
        b.setOnClickListener(v -> new AlertDialog.Builder(this).setTitle(label).setItems(options, (dialog, which) -> { String value = options[which]; if (value.equals("All")) { filters.remove(key); b.setText(label); } else { filters.put(key, value); b.setText(value); } loadDashboard(); }).setNegativeButton("Cancel", null).show());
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
        content.addView(filter("Academic year", "year", new String[]{"All", "2026-27"})); content.addView(filter("All districts", "district", new String[]{"All", "Diu", "DAMAN", "DNH"})); content.addView(filter("All blocks", "block", new String[]{"All", "DIU", "DAMAN", "SILVASSA", "KHANVEL"})); content.addView(filter(selected.equals("smart-tv") ? "All Smart TV brands" : selected.equals("other") ? "All devices" : "Any lab status", selected.equals("smart-tv") ? "deviceBrand" : selected.equals("other") ? "deviceCategory" : "labStatus", selected.equals("smart-tv") ? new String[]{"All"} : selected.equals("other") ? new String[]{"All", "Interactive Flat Panel", "Projector"} : new String[]{"All", "Functional", "Establishment in Progress", "NA", "No Lab"}));
        content.addView(text("Approved school submissions", 16, Color.DKGRAY));
        addCard("Total Active Schools", "Loading…");
        if (selected.equals("smart-tv")) addCard("Smart TV Installed", "Loading…");
        else if (selected.equals("other")) { addCard("Interactive Flat Panels", "Loading…"); addCard("Projectors Installed", "Loading…"); }
        else { addCard("Schools with ICT Lab", "Loading…"); addCard("Total Computers", "Loading…"); addCard("Internet Connected Schools", "Loading…"); }
        scroll.addView(content); root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1)); setContentView(root);
        loadDashboard();
        LinearLayout nav = new LinearLayout(this); nav.setOrientation(LinearLayout.HORIZONTAL); Button schools = new Button(this); schools.setText("Schools"); schools.setAllCaps(false); schools.setOnClickListener(v -> showSchools()); nav.addView(schools, new LinearLayout.LayoutParams(0, 54, 1)); Button reports = new Button(this); reports.setText("Reports"); reports.setAllCaps(false); reports.setOnClickListener(v -> showReports()); nav.addView(reports, new LinearLayout.LayoutParams(0, 54, 1)); Button data = new Button(this); data.setText("Data"); data.setAllCaps(false); data.setOnClickListener(v -> showSubmissions()); nav.addView(data, new LinearLayout.LayoutParams(0, 54, 1)); Button form = new Button(this); form.setText("Form"); form.setAllCaps(false); form.setOnClickListener(v -> showForm()); nav.addView(form, new LinearLayout.LayoutParams(0, 54, 1)); Button logout = new Button(this); logout.setText("Logout"); logout.setAllCaps(false); logout.setOnClickListener(v -> { getPreferences(0).edit().clear().apply(); showLogin(); }); nav.addView(logout, new LinearLayout.LayoutParams(0, 54, 1)); root.addView(nav);
    }
    private void addCard(String label, String value) {
        TextView card = text(label + "\n" + value, 18, NAVY); card.setBackgroundColor(Color.WHITE);
        LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, 100); p.setMargins(0, 6, 0, 6); content.addView(card, p);
    }

    private void loadDashboard() {
        new Thread(() -> {
            try {
                StringBuilder query = new StringBuilder("?"); if (selected.equals("smart-tv")) query.append("deviceCategory=Smart%20TV&"); for (java.util.Map.Entry<String, String> entry : filters.entrySet()) query.append(URLEncoder.encode(entry.getKey(), "UTF-8")).append('=').append(URLEncoder.encode(entry.getValue(), "UTF-8")).append('&');
                HttpURLConnection c = (HttpURLConnection) new URL(API + "/reports/dashboard" + query).openConnection();
                c.setRequestProperty("Authorization", "Bearer " + getPreferences(0).getString("token", ""));
                c.setConnectTimeout(15000); c.setReadTimeout(30000);
                java.io.InputStream in = c.getResponseCode() < 400 ? c.getInputStream() : c.getErrorStream();
                java.util.Scanner scanner = new java.util.Scanner(in).useDelimiter("\\A"); String raw = scanner.hasNext() ? scanner.next() : "{}"; scanner.close();
                JSONObject root = new JSONObject(raw); JSONObject k = root.optJSONObject("kpis");
                if (k == null) return;
                runOnUiThread(() -> updateCards(k));
            } catch (Exception ignored) { }
        }).start();
    }

    private void updateCards(JSONObject k) {
        int school = k.optInt("schools", 0);
        for (int i = 0; i < content.getChildCount(); i++) {
            View v = content.getChildAt(i); if (!(v instanceof TextView)) continue;
            TextView t = (TextView) v; String s = t.getText().toString();
            if (s.startsWith("Total Active Schools")) t.setText("Total Active Schools\n" + school);
            else if (s.startsWith("Schools with ICT Lab")) t.setText("Schools with ICT Lab\n" + k.optInt("withLab", 0));
            else if (s.startsWith("Total Computers")) { JSONObject c = k.optJSONObject("computers"); t.setText("Total Computers\n" + (c == null ? 0 : c.optInt("total", 0))); }
            else if (s.startsWith("Internet Connected Schools")) t.setText("Internet Connected Schools\n" + k.optInt("internetConnected", 0));
            else if (s.startsWith("Smart TV Installed")) { JSONObject d = k.optJSONObject("devices"); JSONObject tv = d == null ? null : d.optJSONObject("Smart TV"); t.setText("Smart TV Installed\n" + (tv == null ? 0 : tv.optInt("installed", 0))); }
            else if (s.startsWith("Interactive Flat Panels")) { JSONObject d = k.optJSONObject("devices"); JSONObject x = d == null ? null : d.optJSONObject("Interactive Flat Panel"); t.setText("Interactive Flat Panels\n" + (x == null ? 0 : x.optInt("installed", 0))); }
            else if (s.startsWith("Projectors Installed")) { JSONObject d = k.optJSONObject("devices"); JSONObject x = d == null ? null : d.optJSONObject("Projector"); t.setText("Projectors Installed\n" + (x == null ? 0 : x.optInt("installed", 0))); }
        }
    }

    private void showSchools() {
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setBackgroundColor(Color.rgb(244,247,252));
        TextView head = text("Schools", 26, Color.WHITE); head.setBackgroundColor(NAVY); root.addView(head, new LinearLayout.LayoutParams(-1, 78));
        ScrollView scroll = new ScrollView(this); LinearLayout list = new LinearLayout(this); list.setOrientation(LinearLayout.VERTICAL); list.setPadding(16, 12, 16, 20); list.addView(text("Loading schools…", 16, Color.DKGRAY)); scroll.addView(list); root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
        Button back = new Button(this); back.setText("Back to Dashboard"); back.setAllCaps(false); back.setOnClickListener(v -> showDashboard()); root.addView(back, new LinearLayout.LayoutParams(-1, 54)); setContentView(root);
        new Thread(() -> { try { HttpURLConnection c = (HttpURLConnection) new URL(API + "/schools").openConnection(); c.setRequestProperty("Authorization", "Bearer " + getPreferences(0).getString("token", "")); java.io.InputStream in = c.getInputStream(); java.util.Scanner scan = new java.util.Scanner(in).useDelimiter("\\A"); String raw = scan.hasNext() ? scan.next() : "{}"; scan.close(); JSONObject data = new JSONObject(raw); org.json.JSONArray rows = data.optJSONArray("rows"); runOnUiThread(() -> { list.removeAllViews(); if (rows == null || rows.length() == 0) list.addView(text("No schools found", 16, Color.DKGRAY)); else for (int i = 0; i < rows.length(); i++) { JSONObject s = rows.optJSONObject(i); list.addView(text(s.optString("name", "School") + "\n" + s.optString("district", "") + " · " + s.optString("block", "") + "\n" + s.optString("udiseCode", ""), 16, NAVY)); } }); } catch (Exception e) { runOnUiThread(() -> { list.removeAllViews(); list.addView(text("Unable to load schools: " + e.getMessage(), 15, Color.rgb(180,30,30))); }); } }).start();
    }

    private void showReports() {
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setBackgroundColor(Color.rgb(244,247,252));
        root.addView(text("Reports", 26, Color.WHITE), new LinearLayout.LayoutParams(-1, 78));
        TextView body = text("Loading approved dashboard report…", 16, NAVY); root.addView(body, new LinearLayout.LayoutParams(-1, 0, 1));
        Button back = new Button(this); back.setText("Back to Dashboard"); back.setAllCaps(false); back.setOnClickListener(v -> showDashboard()); root.addView(back, new LinearLayout.LayoutParams(-1, 54)); setContentView(root);
        new Thread(() -> { try { HttpURLConnection c = (HttpURLConnection) new URL(API + "/reports/dashboard").openConnection(); c.setRequestProperty("Authorization", "Bearer " + getPreferences(0).getString("token", "")); java.util.Scanner scan = new java.util.Scanner(c.getInputStream()).useDelimiter("\\A"); String raw = scan.hasNext() ? scan.next() : "{}"; scan.close(); JSONObject d = new JSONObject(raw); JSONObject k = d.optJSONObject("kpis"); runOnUiThread(() -> body.setText("Approved schools: " + (k == null ? 0 : k.optInt("reported", 0)) + "\nActive schools: " + (k == null ? 0 : k.optInt("schools", 0)))); } catch (Exception e) { runOnUiThread(() -> body.setText("Unable to load report: " + e.getMessage())); } }).start();
    }

    private void showSubmissions() {
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setBackgroundColor(Color.rgb(244,247,252)); root.addView(text("Data Submissions", 26, Color.WHITE), new LinearLayout.LayoutParams(-1, 78));
        TextView body = text("Loading submissions…", 16, NAVY); root.addView(body, new LinearLayout.LayoutParams(-1, 0, 1)); Button back = new Button(this); back.setText("Back to Dashboard"); back.setAllCaps(false); back.setOnClickListener(v -> showDashboard()); root.addView(back, new LinearLayout.LayoutParams(-1, 54)); setContentView(root);
        new Thread(() -> { try { HttpURLConnection c = (HttpURLConnection) new URL(API + "/submissions").openConnection(); c.setRequestProperty("Authorization", "Bearer " + getPreferences(0).getString("token", "")); java.util.Scanner scan = new java.util.Scanner(c.getInputStream()).useDelimiter("\\A"); String raw = scan.hasNext() ? scan.next() : "{}"; scan.close(); JSONObject d = new JSONObject(raw); org.json.JSONArray rows = d.optJSONArray("rows"); StringBuilder out = new StringBuilder(); out.append("Total records: ").append(rows == null ? 0 : rows.length()).append("\n\n"); if (rows != null) for (int i = 0; i < rows.length(); i++) { JSONObject x = rows.optJSONObject(i); JSONObject s = x == null ? null : x.optJSONObject("school"); out.append(s == null ? "School" : s.optString("name", "School")).append(" — ").append(x == null ? "" : x.optString("status", "")).append('\n'); } runOnUiThread(() -> body.setText(out.toString())); } catch (Exception e) { runOnUiThread(() -> body.setText("Unable to load submissions: " + e.getMessage())); } }).start();
    }

    private void showMasters() {
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setBackgroundColor(Color.rgb(244,247,252)); root.addView(text("Masters · Sheet Options", 24, Color.WHITE), new LinearLayout.LayoutParams(-1, 78)); TextView body = text("Loading exact sheet options…", 15, NAVY); root.addView(body, new LinearLayout.LayoutParams(-1, 0, 1)); Button back = new Button(this); back.setText("Back to Dashboard"); back.setAllCaps(false); back.setOnClickListener(v -> showDashboard()); root.addView(back, new LinearLayout.LayoutParams(-1, 54)); setContentView(root);
        new Thread(() -> { try { HttpURLConnection c = (HttpURLConnection) new URL(API + "/masters/meta").openConnection(); c.setRequestProperty("Authorization", "Bearer " + getPreferences(0).getString("token", "")); java.util.Scanner scan = new java.util.Scanner(c.getInputStream()).useDelimiter("\\A"); String raw = scan.hasNext() ? scan.next() : "{}"; scan.close(); JSONObject d = new JSONObject(raw); JSONObject e = d.optJSONObject("enums"); StringBuilder out = new StringBuilder(); if (e != null) for (String key : new String[]{"district", "category", "deviceCategory", "connectionType", "staffRole"}) { out.append(key).append(":\n"); org.json.JSONArray a = e.optJSONArray(key); if (a != null) for (int i = 0; i < a.length(); i++) out.append("• ").append(a.optString(i)).append('\n'); out.append('\n'); } runOnUiThread(() -> body.setText(out.toString())); } catch (Exception ex) { runOnUiThread(() -> body.setText("Unable to load masters: " + ex.getMessage())); } }).start();
    }

    private void showForm() {
        LinearLayout root = new LinearLayout(this); root.setOrientation(LinearLayout.VERTICAL); root.setBackgroundColor(Color.rgb(244,247,252)); root.addView(text("Native ICT Data Form", 24, Color.WHITE), new LinearLayout.LayoutParams(-1, 78)); ScrollView scroll = new ScrollView(this); LinearLayout form = new LinearLayout(this); form.setOrientation(LinearLayout.VERTICAL); form.setPadding(20, 12, 20, 20);
        EditText school = new EditText(this); school.setHint("School ID (MongoDB ID)"); form.addView(school); EditText lab = new EditText(this); lab.setHint("ICT Lab status (Functional / Establishment in Progress / NA)"); form.addView(lab); EditText computers = new EditText(this); computers.setHint("Total computers"); computers.setInputType(2); form.addView(computers); EditText working = new EditText(this); working.setHint("Working computers"); working.setInputType(2); form.addView(working); EditText tv = new EditText(this); tv.setHint("Smart TV installed"); tv.setInputType(2); form.addView(tv); EditText ifp = new EditText(this); ifp.setHint("Interactive Flat Panel installed"); ifp.setInputType(2); form.addView(ifp); EditText internet = new EditText(this); internet.setHint("Internet available (Yes / No)"); form.addView(internet); EditText connection = new EditText(this); connection.setHint("Connection type (sheet option)"); form.addView(connection); EditText staff = new EditText(this); staff.setHint("Staff role (sheet option)"); form.addView(staff); Button save = new Button(this); save.setText("Save Draft"); save.setAllCaps(false); form.addView(save); Button submit = new Button(this); submit.setText("Submit for Verification"); submit.setAllCaps(false); form.addView(submit); TextView result = text("", 14, NAVY); form.addView(result); scroll.addView(form); root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1)); Button back = new Button(this); back.setText("Back to Dashboard"); back.setAllCaps(false); back.setOnClickListener(v -> showDashboard()); root.addView(back, new LinearLayout.LayoutParams(-1, 54)); setContentView(root);
        save.setOnClickListener(v -> new Thread(() -> { try { JSONObject data = new JSONObject(); data.put("school", new JSONObject().put("udiseCode", "")); data.put("lab", new JSONObject().put("status", lab.getText().toString()).put("available", "Yes")); data.put("computers", new JSONObject().put("total", number(computers)).put("working", number(working)).put("notWorking", 0).put("underRepair", 0).put("unused", 0)); org.json.JSONArray devices = new org.json.JSONArray().put(new JSONObject().put("category", "Smart TV").put("totalInstalled", number(tv)).put("working", number(tv)).put("notWorking", 0).put("underRepair", 0)); if (number(ifp) > 0) devices.put(new JSONObject().put("category", "Interactive Flat Panel").put("totalInstalled", number(ifp)).put("working", number(ifp)).put("notWorking", 0).put("underRepair", 0)); data.put("devices", devices); data.put("internet", new JSONObject().put("available", internet.getText().toString()).put("connections", new org.json.JSONArray().put(new JSONObject().put("type", connection.getText().toString()).put("status", "Working").put("count", 1)))); data.put("staff", new JSONObject().put("members", new org.json.JSONArray().put(new JSONObject().put("role", staff.getText().toString())))); HttpURLConnection c = (HttpURLConnection) new URL(API + "/submissions/school/" + school.getText().toString().trim()).openConnection(); c.setRequestMethod("PUT"); c.setDoOutput(true); c.setRequestProperty("Content-Type", "application/json"); c.setRequestProperty("Authorization", "Bearer " + getPreferences(0).getString("token", "")); JSONObject body = new JSONObject().put("data", data); try (OutputStream out = c.getOutputStream()) { out.write(body.toString().getBytes(StandardCharsets.UTF_8)); } int code = c.getResponseCode(); runOnUiThread(() -> result.setText(code < 400 ? "Draft saved" : "Save failed (check School ID and required fields)")); } catch (Exception e) { runOnUiThread(() -> result.setText("Save failed: " + e.getMessage())); } }).start());
        submit.setOnClickListener(v -> new Thread(() -> { try { HttpURLConnection c = (HttpURLConnection) new URL(API + "/submissions/school/" + school.getText().toString().trim() + "/submit").openConnection(); c.setRequestMethod("POST"); c.setRequestProperty("Authorization", "Bearer " + getPreferences(0).getString("token", "")); int code = c.getResponseCode(); runOnUiThread(() -> result.setText(code < 400 ? "Submitted for verification" : "Submit failed: save a valid draft first")); } catch (Exception e) { runOnUiThread(() -> result.setText("Submit failed: " + e.getMessage())); } }).start());
    }

    private int number(EditText field) { try { return Integer.parseInt(field.getText().toString().trim()); } catch (Exception e) { return 0; } }
}
