package com.sachininfotech.cctvquotes;

import android.app.Activity;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.text.InputType;
import android.view.Gravity;
import android.view.View;
import android.widget.*;
import org.json.JSONArray;
import org.json.JSONObject;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Full Native Android App for DNH ICT Lab & Smart TV Management & Complaint Portal.
 */
public class MainActivity extends Activity {
  private static final int PICK_PHOTO = 101, PICK_CSV = 102, REPLACE_PHOTO = 103, PICK_EXCEL = 104;

  private ApiClient api;
  private LinearLayout root, page, bottomNav;
  private Uri selectedPhotoUri;
  private TextView photoStatusLabel;
  private String pendingComplaintIdForPhoto = "";
  private JSONArray allComplaints = new JSONArray();
  private String filterStatus = "All", filterCategory = "All", filterComplaintSearch = "";

  @Override
  protected void onCreate(Bundle savedInstanceState) {
    super.onCreate(savedInstanceState);
    getWindow().setStatusBarColor(UiKit.NAVY);
    getWindow().setNavigationBarColor(Color.WHITE);
    api = new ApiClient(this);
    if (api.getToken().isEmpty()) showLogin();
    else showHome();
  }

  @Override
  protected void onActivityResult(int requestCode, int resultCode, Intent data) {
    super.onActivityResult(requestCode, resultCode, data);
    if (resultCode != RESULT_OK || data == null || data.getData() == null) return;
    if (requestCode == PICK_PHOTO) {
      selectedPhotoUri = data.getData();
      if (photoStatusLabel != null) photoStatusLabel.setText("Photo attached ✓");
    } else if (requestCode == PICK_CSV) {
      importCsvUri(data.getData());
    } else if (requestCode == PICK_EXCEL) {
      toast("Uploading Excel workbook...");
      api.uploadMultipart("POST", "/reports/import", null, "file", data.getData(), new ApiClient.Callback() {
        @Override public void onSuccess(JSONObject res) {
          String msg = "Imported / Updated: " + res.optInt("imported", res.optInt("updated", 0)) + "\n" + res.optString("message", "Success");
          showResultScreen("Excel Import Result", msg, true);
        }
        @Override public void onError(String m) {
          showResultScreen("Excel Import Errors", m, false);
        }
      });
    } else if (requestCode == REPLACE_PHOTO && !pendingComplaintIdForPhoto.isEmpty()) {
      api.uploadMultipart("PUT", "/complaints/" + pendingComplaintIdForPhoto + "/image", null, "image", data.getData(), new ApiClient.Callback() {
        @Override public void onSuccess(JSONObject d) { toast("Photo updated ✓"); showComplaints(); }
        @Override public void onError(String m) { toast(m); }
      });
    }
  }

  private void toast(String msg) { Toast.makeText(this, msg, Toast.LENGTH_SHORT).show(); }
  private boolean isOffice() {
    String r = api.getUser().optString("role", "teacher").toLowerCase(Locale.US);
    return r.equals("admin") || r.equals("operator") || r.equals("viewer") || r.equals("auditor");
  }
  private boolean isAdmin() { return "admin".equalsIgnoreCase(api.getUser().optString("role", "")); }

  private String activeSchoolFilterDist = "All", activeSchoolSearch = "", activeUserSearch = "", activeUserRole = "All";
  private JSONArray cachedSchools = new JSONArray(), cachedUsers = new JSONArray();
  private Runnable currentBackAction = null;
  private String currentTab = "home", lastDashFilterQs = "", currentSchoolIdForRefresh = "";
  private int lastUnreadCount = -1;
  private long lastNotifCheckMs = 0;

  @Override
  public void onBackPressed() {
    if (currentBackAction != null) {
      Runnable act = currentBackAction;
      currentBackAction = null;
      act.run();
    } else if (!"home".equals(currentTab) && !api.getToken().isEmpty()) {
      showHome();
    } else {
      super.onBackPressed();
    }
  }

  private void mount(String title, String sub, String active) {
    mount(title, sub, active, null);
  }

  /* ---------- Shell & Role-Based 5-Tab Bottom Navigation ---------- */
  private void mount(String title, String sub, String active, Runnable onBack) {
    currentTab = active;
    currentBackAction = onBack;
    root = UiKit.col(this);
    root.setBackgroundColor(UiKit.BG);

    LinearLayout top = UiKit.row(this);
    top.setBackgroundColor(UiKit.NAVY);
    UiKit.inset(this, top, 14, 12, 14, 12);
    if (onBack != null) {
      TextView back = UiKit.label(this, "←", 22, Color.WHITE, true);
      back.setGravity(Gravity.CENTER);
      back.setOnClickListener(v -> onBack.run());
      top.addView(back, UiKit.lp(this, 36, 38));
    } else {
      ImageView emblem = new ImageView(this);
      emblem.setImageResource(R.drawable.emblem_white);
      emblem.setScaleType(ImageView.ScaleType.FIT_CENTER);
      emblem.setOnClickListener(v -> showHome());
      top.addView(emblem, UiKit.lp(this, 30, 38));
    }

    LinearLayout words = UiKit.col(this);
    words.setPadding(UiKit.d(this, 10), 0, 0, 0);
    words.addView(UiKit.label(this, title, 16, Color.WHITE, true));
    words.addView(UiKit.label(this, sub, 11, Color.rgb(219, 234, 254), false));
    top.addView(words, new LinearLayout.LayoutParams(0, -2, 1));

    TextView refreshBtn = UiKit.label(this, "↻", 20, Color.WHITE, true);
    refreshBtn.setGravity(Gravity.CENTER);
    refreshBtn.setOnClickListener(v -> refreshCurrentScreen());
    top.addView(refreshBtn, UiKit.lp(this, 38, 42));

    TextView bell = UiKit.label(this, lastUnreadCount > 0 ? "🔔" + lastUnreadCount : "🔔", 16, lastUnreadCount > 0 ? UiKit.SAFFRON : Color.WHITE, true);
    bell.setGravity(Gravity.CENTER);
    bell.setOnClickListener(v -> showNotifications());
    top.addView(bell, UiKit.lp(this, 48, 42));
    root.addView(top, UiKit.lp(this, -1, 64));
    checkUnreadNotifications(bell);

    View saffronBar = new View(this);
    saffronBar.setBackgroundColor(UiKit.SAFFRON);
    root.addView(saffronBar, UiKit.lp(this, -1, 3));

    ScrollView scroll = new ScrollView(this);
    page = UiKit.col(this);
    UiKit.inset(this, page, 14, 14, 14, 24);
    scroll.addView(page);
    root.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));

    bottomNav = UiKit.row(this);
    bottomNav.setBackgroundColor(Color.WHITE);
    bottomNav.setElevation(UiKit.d(this, 8));
    String[] tabs = isOffice()
        ? new String[]{"Home", "Schools", "Inspections", "Complaints", "Menu"}
        : new String[]{"Home", "My Data", "Inspections", "Complaints", "Menu"};
    String[] ids = isOffice()
        ? new String[]{"home", "schools", "repairs", "complaints", "menu"}
        : new String[]{"home", "data", "repairs", "complaints", "menu"};
    String[] icons = isOffice()
        ? new String[]{"⊞", "🏫", "🔧", "📋", "☰"}
        : new String[]{"⊞", "▤", "🔧", "📋", "☰"};
    for (int i = 0; i < tabs.length; i++) {
      final String id = ids[i];
      LinearLayout item = UiKit.col(this);
      item.setGravity(Gravity.CENTER);
      boolean on = id.equals(active);
      TextView ico = UiKit.label(this, icons[i], 18, on ? UiKit.BLUE : UiKit.MUTED, true);
      ico.setGravity(Gravity.CENTER);
      item.addView(ico);
      TextView txt = UiKit.label(this, tabs[i], 10, on ? UiKit.BLUE : UiKit.MUTED, on);
      txt.setGravity(Gravity.CENTER);
      item.addView(txt);
      bottomNav.addView(item, new LinearLayout.LayoutParams(0, UiKit.d(this, 58), 1));
      item.setOnClickListener(v -> {
        if (id.equals("home")) showHome();
        else if (id.equals("schools")) showSchools();
        else if (id.equals("data")) showSchoolData(api.getUser().optString("schoolId", ""));
        else if (id.equals("repairs")) showRepairs();
        else if (id.equals("complaints")) showComplaints();
        else showReports();
      });
    }
    root.addView(bottomNav);
    androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(root, (v, insets) -> {
      androidx.core.graphics.Insets bars = insets.getInsets(androidx.core.view.WindowInsetsCompat.Type.systemBars());
      v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
      return insets;
    });
    setContentView(root);
  }

  private void refreshCurrentScreen() {
    toast("Refreshing...");
    if ("schools".equals(currentTab) && currentBackAction != null) showSchoolData(currentSchoolIdForRefresh);
    else if ("schools".equals(currentTab)) showSchools();
    else if ("data".equals(currentTab)) showSchoolData(currentSchoolIdForRefresh);
    else if ("repairs".equals(currentTab)) showRepairs();
    else if ("complaints".equals(currentTab)) showComplaints();
    else if ("menu".equals(currentTab)) showReports();
    else showHome();
  }

  /* ---------- 1. Login Screen ---------- */
  private void showLogin() {
    LinearLayout wrap = UiKit.col(this);
    wrap.setBackgroundColor(UiKit.BG);

    LinearLayout hero = UiKit.col(this);
    hero.setBackground(new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM, new int[]{Color.rgb(22, 62, 122), Color.rgb(10, 33, 74)}));
    UiKit.inset(this, hero, 22, 28, 22, 28);

    LinearLayout brandRow = UiKit.row(this);
    ImageView emblem = new ImageView(this);
    emblem.setImageResource(R.drawable.emblem_white);
    emblem.setScaleType(ImageView.ScaleType.FIT_CENTER);
    brandRow.addView(emblem, UiKit.lp(this, 52, 68));

    LinearLayout deptCol = UiKit.col(this);
    deptCol.setPadding(UiKit.d(this, 14), 0, 0, 0);
    deptCol.addView(UiKit.label(this, "Samagra Shiksha", 17, Color.WHITE, true));
    UiKit.gap(MainActivity.this, deptCol, 2);
    deptCol.addView(UiKit.label(this, "Education Department", 12, Color.rgb(219, 234, 254), false));
    deptCol.addView(UiKit.label(this, "UT Administration of Dadra & Nagar Haveli and Daman & Diu", 12, Color.rgb(219, 234, 254), false));
    brandRow.addView(deptCol, new LinearLayout.LayoutParams(0, -2, 1));
    hero.addView(brandRow);

    UiKit.gap(MainActivity.this, hero, 18);
    View div = new View(this);
    div.setBackgroundColor(Color.argb(45, 255, 255, 255));
    hero.addView(div, UiKit.lp(this, -1, 1));
    UiKit.gap(MainActivity.this, hero, 18);
    hero.addView(UiKit.label(this, "ICT Lab Management\n& Monitoring System", 23, Color.WHITE, true));
    wrap.addView(hero);

    ScrollView sv = new ScrollView(this);
    LinearLayout form = UiKit.col(this);
    UiKit.inset(this, form, 22, 26, 22, 24);
    form.addView(UiKit.label(this, "Sign in", 24, UiKit.INK, true));
    UiKit.gap(MainActivity.this, form, 4);
    form.addView(UiKit.label(this, "Use the credentials provided by the admin.", 14, UiKit.MUTED, false));
    UiKit.gap(MainActivity.this, form, 20);

    form.addView(UiKit.label(this, "Username", 13, UiKit.INK, true));
    UiKit.gap(MainActivity.this, form, 6);
    EditText userIn = UiKit.input(this, "Enter username", "", InputType.TYPE_CLASS_TEXT);
    form.addView(userIn);
    UiKit.gap(MainActivity.this, form, 14);

    form.addView(UiKit.label(this, "Password", 13, UiKit.INK, true));
    UiKit.gap(MainActivity.this, form, 6);
    EditText passIn = UiKit.input(this, "Enter password", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
    form.addView(passIn);
    UiKit.gap(MainActivity.this, form, 22);

    Button loginBtn = UiKit.primaryBtn(this, "Login", null);
    loginBtn.setOnClickListener(v -> {
      String u = userIn.getText().toString().trim();
      String p = passIn.getText().toString();
      if (u.isEmpty() || p.isEmpty()) { toast("Enter username & password"); return; }
      loginBtn.setEnabled(false);
      loginBtn.setText("Signing in...");
      try {
        JSONObject body = new JSONObject().put("username", u).put("password", p);
        api.request("POST", "/auth/login", body, new ApiClient.Callback() {
          @Override public void onSuccess(JSONObject data) {
            api.saveSession(data.optString("token"), data.optJSONObject("user"));
            showHome();
          }
          @Override public void onError(String message) {
            loginBtn.setEnabled(true);
            loginBtn.setText("Login");
            toast(message);
          }
        });
      } catch (Exception e) { loginBtn.setEnabled(true); loginBtn.setText("Login"); }
    });
    form.addView(loginBtn);
    sv.addView(form);
    wrap.addView(sv, new LinearLayout.LayoutParams(-1, 0, 1));

    androidx.core.view.ViewCompat.setOnApplyWindowInsetsListener(wrap, (v, insets) -> {
      androidx.core.graphics.Insets bars = insets.getInsets(androidx.core.view.WindowInsetsCompat.Type.systemBars());
      v.setPadding(bars.left, bars.top, bars.right, bars.bottom);
      return insets;
    });
    setContentView(wrap);
  }

  /* ---------- 2. Home / Dashboard + Offline Sync ---------- */
  private void showHome() {
    mount("Samagra Shiksha · DNH", "Lab Dashboard", "home");

    int pendingSync = api.getOfflineQueue().length();
    if (pendingSync > 0) {
      LinearLayout syncCard = UiKit.card(this);
      syncCard.setBackground(UiKit.stroke(this, Color.rgb(254, 243, 199), UiKit.AMBER, 12));
      syncCard.addView(UiKit.label(this, pendingSync + " offline item(s) waiting to sync", 13, UiKit.INK, true));
      UiKit.gap(MainActivity.this, syncCard, 6);
      syncCard.addView(UiKit.primaryBtn(this, "Sync Now", v -> api.syncOfflineQueue(new ApiClient.Callback() {
        @Override public void onSuccess(JSONObject d) { toast("Synced ✓"); showHome(); }
        @Override public void onError(String m) { toast("Sync failed: " + m); }
      })));
      page.addView(syncCard);
      UiKit.gap(MainActivity.this, page, 10);
    }

    if (!isOffice()) {
      // Teacher Dashboard (Web TeacherDashboard equivalent: Complaints + School Data Status + Recent)
      JSONObject u = api.getUser();
      String schTitle = UiKit.optName(u, "school", u.optString("schoolName", u.optString("name", "My School")));
      page.addView(UiKit.label(this, schTitle, 20, UiKit.INK, true));
      UiKit.gap(MainActivity.this, page, 4);
      page.addView(UiKit.label(this, "Role: Teacher • ICT Lab & Smart TV Portal", 12, UiKit.MUTED, false));
      UiKit.gap(MainActivity.this, page, 12);

      LinearLayout act = UiKit.row(this);
      act.addView(UiKit.primaryBtn(this, "+ Raise Complaint", v -> showNewComplaintScreen()), new LinearLayout.LayoutParams(0, UiKit.d(this, 46), 1));
      act.addView(new View(this), UiKit.lp(this, 10, 1));
      act.addView(UiKit.outlineBtn(this, "My School Data", v -> showSchoolData(u.optString("schoolId", ""))), new LinearLayout.LayoutParams(0, UiKit.d(this, 46), 1));
      page.addView(act);
      UiKit.gap(MainActivity.this, page, 14);

      // 4 Complaint KPI Cards
      LinearLayout kr1 = UiKit.row(this);
      LinearLayout kc1 = UiKit.card(this); kc1.addView(UiKit.label(this, "Total Complaints", 12, UiKit.MUTED, false));
      TextView kv1 = UiKit.label(this, "—", 22, UiKit.NAVY, true); kc1.addView(kv1);
      LinearLayout kc2 = UiKit.card(this); kc2.addView(UiKit.label(this, "Pending", 12, UiKit.MUTED, false));
      TextView kv2 = UiKit.label(this, "—", 22, UiKit.RED, true); kc2.addView(kv2);
      kr1.addView(kc1, new LinearLayout.LayoutParams(0, -2, 1));
      kr1.addView(new View(this), UiKit.lp(this, 10, 1));
      kr1.addView(kc2, new LinearLayout.LayoutParams(0, -2, 1));
      page.addView(kr1);
      UiKit.gap(MainActivity.this, page, 10);

      LinearLayout kr2 = UiKit.row(this);
      LinearLayout kc3 = UiKit.card(this); kc3.addView(UiKit.label(this, "In Progress", 12, UiKit.MUTED, false));
      TextView kv3 = UiKit.label(this, "—", 22, UiKit.AMBER, true); kc3.addView(kv3);
      LinearLayout kc4 = UiKit.card(this); kc4.addView(UiKit.label(this, "Resolved", 12, UiKit.MUTED, false));
      TextView kv4 = UiKit.label(this, "—", 22, UiKit.GREEN, true); kc4.addView(kv4);
      kr2.addView(kc3, new LinearLayout.LayoutParams(0, -2, 1));
      kr2.addView(new View(this), UiKit.lp(this, 10, 1));
      kr2.addView(kc4, new LinearLayout.LayoutParams(0, -2, 1));
      page.addView(kr2);
      UiKit.gap(MainActivity.this, page, 12);

      // School Data Submission Status Card
      LinearLayout subCard = UiKit.card(this);
      subCard.addView(UiKit.label(this, "School ICT & Smart TV Data Status", 15, UiKit.NAVY, true));
      UiKit.gap(MainActivity.this, subCard, 4);
      TextView subStatusTxt = UiKit.label(this, "Checking submission status...", 13, UiKit.MUTED, false);
      subCard.addView(subStatusTxt);
      UiKit.gap(MainActivity.this, subCard, 8);
      subCard.addView(UiKit.outlineBtn(this, "Open / Verify School Data", v -> showSchoolData(u.optString("schoolId", ""))));
      page.addView(subCard);
      UiKit.gap(MainActivity.this, page, 12);

      LinearLayout teacherBody = UiKit.col(this);
      teacherBody.addView(UiKit.loader(this, "Loading complaints dashboard..."));
      page.addView(teacherBody);

      api.request("GET", "/submissions/school/me", null, new ApiClient.Callback() {
        @Override public void onSuccess(JSONObject d) {
          String st = d.optString("status", "Draft");
          subStatusTxt.setText("Current Status: " + st);
          subStatusTxt.setTextColor("Approved".equalsIgnoreCase(st) ? UiKit.GREEN : ("Returned".equalsIgnoreCase(st) ? UiKit.RED : UiKit.NAVY));
        }
        @Override public void onError(String m) { subStatusTxt.setText("Status: Not Started"); }
      });

      api.request("GET", "/dashboard", null, new ApiClient.Callback() {
        @Override public void onSuccess(JSONObject data) {
          teacherBody.removeAllViews();
          int total = data.optInt("complaints", 0);
          JSONObject st = data.optJSONObject("status") != null ? data.optJSONObject("status") : new JSONObject();
          int pend = st.optInt("Pending", 0), prog = st.optInt("In Progress", 0), res = st.optInt("Resolved", 0), rej = st.optInt("Rejected", 0);
          kv1.setText(String.valueOf(total)); kv2.setText(String.valueOf(pend));
          kv3.setText(String.valueOf(prog)); kv4.setText(String.valueOf(res));

          teacherBody.addView(ChartView.doughnutCard(
              MainActivity.this,
              "My Complaints Overview",
              new String[]{"Pending", "In Progress", "Resolved", "Rejected"},
              new int[]{pend, prog, res, rej},
              new int[]{UiKit.RED, UiKit.AMBER, UiKit.GREEN, UiKit.MUTED}
          ));
          UiKit.gap(MainActivity.this, teacherBody, 12);

          JSONArray recent = data.optJSONArray("recent");
          if (recent != null && recent.length() > 0) {
            teacherBody.addView(UiKit.label(MainActivity.this, "Recent Complaints", 15, UiKit.INK, true));
            UiKit.gap(MainActivity.this, teacherBody, 8);
            for (int i = 0; i < recent.length(); i++) {
              JSONObject c = recent.optJSONObject(i);
              if (c == null) continue;
              LinearLayout rc = UiKit.card(MainActivity.this);
              String compName = UiKit.optName(c, "component", "Issue");
              String cmpNo = c.optString("complaintId", "");
              rc.addView(UiKit.label(MainActivity.this, compName + (cmpNo.isEmpty() ? "" : " • " + cmpNo), 14, UiKit.INK, true));
              UiKit.gap(MainActivity.this, rc, 4);
              String cst = c.optString("status", "Pending");
              int sc = "Resolved".equalsIgnoreCase(cst) ? UiKit.GREEN : ("In Progress".equalsIgnoreCase(cst) ? UiKit.AMBER : UiKit.RED);
              int sb = "Resolved".equalsIgnoreCase(cst) ? Color.rgb(220, 252, 231) : ("In Progress".equalsIgnoreCase(cst) ? Color.rgb(254, 243, 199) : Color.rgb(254, 226, 226));
              rc.addView(UiKit.badge(MainActivity.this, cst, sc, sb));
              UiKit.gap(MainActivity.this, rc, 4);
              rc.addView(UiKit.label(MainActivity.this, c.optString("description", ""), 12, UiKit.MUTED, false));
              rc.setOnClickListener(v -> showComplaintDetail(c));
              teacherBody.addView(rc);
              UiKit.gap(MainActivity.this, teacherBody, 8);
            }
          }
        }
        @Override public void onError(String m) {
          teacherBody.removeAllViews();
          teacherBody.addView(UiKit.label(MainActivity.this, "Error: " + m, 13, UiKit.RED, false));
        }
      });
      return;
    }

    // Office / Admin Dashboard (Exact Web IctDashboard equivalent)
    page.addView(UiKit.label(this, "Lab Dashboard", 20, UiKit.INK, true));
    UiKit.gap(MainActivity.this, page, 2);
    page.addView(UiKit.label(this, "Academic year 2026-27 · figures from approved school submissions only", 12, UiKit.MUTED, false));
    UiKit.gap(MainActivity.this, page, 10);

    Button expBtn = UiKit.primaryBtn(this, "↓ Export Filtered Excel", v -> downloadExcelReport("school-summary", "school-summary.xlsx", lastDashFilterQs));
    expBtn.setBackground(UiKit.shape(this, UiKit.GREEN, 10));
    page.addView(expBtn);
    UiKit.gap(MainActivity.this, page, 12);

    LinearLayout modeCard = UiKit.card(this);
    LinearLayout modeRow = UiKit.row(this);
    final String[] dashMode = {"lab"};
    Button m1 = UiKit.primaryBtn(this, "Lab Dashboard", null);
    m1.setBackground(UiKit.shape(this, UiKit.NAVY, 20));
    Button m2 = UiKit.outlineBtn(this, "Smart TV Dashboard", null);
    m2.setBackground(UiKit.stroke(this, Color.WHITE, UiKit.BORDER, 20));
    Button m3 = UiKit.outlineBtn(this, "Other", null);
    m3.setBackground(UiKit.stroke(this, Color.WHITE, UiKit.BORDER, 20));
    modeRow.addView(m1, new LinearLayout.LayoutParams(0, UiKit.d(this, 38), 1));
    modeRow.addView(new View(this), UiKit.lp(this, 6, 1));
    modeRow.addView(m2, new LinearLayout.LayoutParams(0, UiKit.d(this, 38), 1));
    modeRow.addView(new View(this), UiKit.lp(this, 6, 1));
    modeRow.addView(m3, new LinearLayout.LayoutParams(0, UiKit.d(this, 38), 0.7f));
    modeCard.addView(modeRow);
    page.addView(modeCard);
    UiKit.gap(MainActivity.this, page, 12);

    // Mode-Specific Web Filters in 2 Columns
    LinearLayout fCard = UiKit.card(this);
    Spinner yrSpin = UiKit.spinner(this, new String[]{"2026-27", "2025-26"}, null);
    Spinner distSpin = UiKit.spinner(this, new String[]{"All districts", "DNH", "DAMAN", "Diu"}, null);
    Spinner blkSpin = UiKit.spinner(this, new String[]{"All blocks", "SILVASSA", "KHANVEL", "DAMAN", "DIU"}, null);
    Spinner catSpin = UiKit.spinner(this, new String[]{"All categories", "Primary", "Primary with Upper Primary", "Upper Primary only", "Secondary Only", "Secondary with Higher Secondary"}, null);
    Spinner labStSpin = UiKit.spinner(this, new String[]{"Any lab status", "Functional", "Establishment in Progress", "NA", "No Lab"}, null);
    Spinner schStSpin = UiKit.spinner(this, new String[]{"Active schools", "All statuses", "Merged"}, null);
    // Smart TV mode is intentionally scoped to Smart TV only. IFP belongs to
    // the separate Other dashboard and must not leak into this view.
    Spinner devCatSpin = UiKit.spinner(this, new String[]{"Smart TV"}, null);
    Spinner tvBrandSpin = UiKit.spinner(this, new String[]{"All Brands", "Samsung", "LG", "Sony", "TCL", "Mi / Xiaomi", "Other"}, null);
    Spinner netSpin = UiKit.spinner(this, new String[]{"Any internet type", "1-Broadband/Leased Line", "2-USB Modem/dongle/Portable Hotspot", "3-Telephone line with modem", "4-Mobile phone Internet", "5-Any Other type of connection"}, null);
    Spinner stfSpin = UiKit.spinner(this, new String[]{"Any staff", "ICT Instructor Samagra Shiksha", "Computer Instructor Outsource", "Part Time Computer Instructor", "Computer Teacher"}, null);
    final Spinner[] allDashboardSpinners = {yrSpin, distSpin, blkSpin, catSpin, schStSpin, labStSpin, devCatSpin, tvBrandSpin, netSpin, stfSpin};
    final Runnable[] loadDashHolder = {null};

    Button clearFilters = UiKit.outlineBtn(this, "Clear filters", null);

    LinearLayout r1 = UiKit.row(this);
    r1.addView(yrSpin, new LinearLayout.LayoutParams(0, UiKit.d(this, 42), 1));
    r1.addView(new View(this), UiKit.lp(this, 8, 1));
    r1.addView(distSpin, new LinearLayout.LayoutParams(0, UiKit.d(this, 42), 1));
    fCard.addView(r1);
    UiKit.gap(MainActivity.this, fCard, 8);

    LinearLayout r2 = UiKit.row(this);
    r2.addView(blkSpin, new LinearLayout.LayoutParams(0, UiKit.d(this, 42), 1));
    r2.addView(new View(this), UiKit.lp(this, 8, 1));
    r2.addView(catSpin, new LinearLayout.LayoutParams(0, UiKit.d(this, 42), 1));
    fCard.addView(r2);
    UiKit.gap(MainActivity.this, fCard, 8);

    // Row 3 changes dynamically by mode (Lab vs Smart TV vs Other)
    LinearLayout r3Lab = UiKit.row(this);
    r3Lab.addView(schStSpin, new LinearLayout.LayoutParams(0, UiKit.d(this, 42), 1));
    r3Lab.addView(new View(this), UiKit.lp(this, 8, 1));
    r3Lab.addView(labStSpin, new LinearLayout.LayoutParams(0, UiKit.d(this, 42), 1));
    fCard.addView(r3Lab);

    LinearLayout r3Tv = UiKit.row(this);
    r3Tv.setVisibility(View.GONE);
    r3Tv.addView(devCatSpin, new LinearLayout.LayoutParams(0, UiKit.d(this, 42), 1));
    r3Tv.addView(new View(this), UiKit.lp(this, 8, 1));
    r3Tv.addView(tvBrandSpin, new LinearLayout.LayoutParams(0, UiKit.d(this, 42), 1));
    fCard.addView(r3Tv);

    LinearLayout r3Other = UiKit.row(this);
    r3Other.setVisibility(View.GONE);
    r3Other.addView(netSpin, new LinearLayout.LayoutParams(0, UiKit.d(this, 42), 1));
    r3Other.addView(new View(this), UiKit.lp(this, 8, 1));
    r3Other.addView(stfSpin, new LinearLayout.LayoutParams(0, UiKit.d(this, 42), 1));
    fCard.addView(r3Other);
    UiKit.gap(MainActivity.this, fCard, 8);
    clearFilters.setOnClickListener(v -> {
      yrSpin.setSelection(0); distSpin.setSelection(0); blkSpin.setSelection(0); catSpin.setSelection(0);
      schStSpin.setSelection(0); labStSpin.setSelection(0); devCatSpin.setSelection(0);
      tvBrandSpin.setSelection(0); netSpin.setSelection(0); stfSpin.setSelection(0);
      loadDashHolder[0].run();
    });
    fCard.addView(clearFilters);

    page.addView(fCard);
    UiKit.gap(MainActivity.this, page, 12);

    LinearLayout covCard = UiKit.card(this);
    LinearLayout covHead = UiKit.row(this);
    covHead.addView(UiKit.label(this, "Data coverage", 13, UiKit.MUTED, false), new LinearLayout.LayoutParams(0, -2, 1));
    ProgressBar dashLoader = new ProgressBar(this, null, android.R.attr.progressBarStyleSmall);
    dashLoader.setVisibility(View.VISIBLE);
    covHead.addView(dashLoader);
    covCard.addView(covHead);
    UiKit.gap(MainActivity.this, covCard, 4);
    TextView covTxt = UiKit.label(this, "Loading coverage...", 15, UiKit.INK, true);
    covCard.addView(covTxt);
    UiKit.gap(MainActivity.this, covCard, 8);
    ProgressBar pb = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
    pb.setMax(100);
    covCard.addView(pb, UiKit.lp(this, -1, 8));
    UiKit.gap(MainActivity.this, covCard, 10);
    TextView statsTxt = UiKit.label(this, "", 12, UiKit.MUTED, false);
    covCard.addView(statsTxt);
    page.addView(covCard);
    UiKit.gap(MainActivity.this, page, 12);

    LinearLayout kpiRow1 = UiKit.row(this);
    LinearLayout kpi1 = UiKit.card(this); TextView k1Lbl = UiKit.label(this, "Total Active Schools", 12, UiKit.MUTED, false); kpi1.addView(k1Lbl);
    TextView k1 = UiKit.label(this, "—", 22, UiKit.NAVY, true); kpi1.addView(k1);
    LinearLayout kpi2 = UiKit.card(this); TextView k2Lbl = UiKit.label(this, "Schools with ICT Lab", 12, UiKit.MUTED, false); kpi2.addView(k2Lbl);
    TextView k2 = UiKit.label(this, "—", 22, UiKit.GREEN, true); kpi2.addView(k2);
    kpiRow1.addView(kpi1, new LinearLayout.LayoutParams(0, -2, 1));
    kpiRow1.addView(new View(this), UiKit.lp(this, 10, 1));
    kpiRow1.addView(kpi2, new LinearLayout.LayoutParams(0, -2, 1));
    page.addView(kpiRow1);
    UiKit.gap(MainActivity.this, page, 10);

    LinearLayout kpiRow2 = UiKit.row(this);
    LinearLayout kpi3 = UiKit.card(this); TextView k3Lbl = UiKit.label(this, "Total Computers", 12, UiKit.MUTED, false); kpi3.addView(k3Lbl);
    TextView k3 = UiKit.label(this, "—", 22, UiKit.BLUE, true); kpi3.addView(k3);
    LinearLayout kpi4 = UiKit.card(this); TextView k4Lbl = UiKit.label(this, "Pending Repairs", 12, UiKit.MUTED, false); kpi4.addView(k4Lbl);
    TextView k4 = UiKit.label(this, "—", 22, UiKit.AMBER, true); kpi4.addView(k4);
    kpiRow2.addView(kpi3, new LinearLayout.LayoutParams(0, -2, 1));
    kpiRow2.addView(new View(this), UiKit.lp(this, 10, 1));
    kpiRow2.addView(kpi4, new LinearLayout.LayoutParams(0, -2, 1));
    page.addView(kpiRow2);
    UiKit.gap(MainActivity.this, page, 12);

    LinearLayout chartsHost = UiKit.col(this);
    page.addView(chartsHost);

    Runnable loadDash = () -> {
      dashLoader.setVisibility(View.VISIBLE);
      covTxt.setText("Loading dashboard data…");
      clearFilters.setEnabled(false);
      for (Spinner s : allDashboardSpinners) s.setEnabled(false);
      String dVal = distSpin.getSelectedItem().toString();
      String bVal = blkSpin.getSelectedItem().toString();
      String cVal = catSpin.getSelectedItem().toString();
      String ssVal = schStSpin.getSelectedItem().toString();
      String lVal = labStSpin.getSelectedItem().toString();
      String dvVal = devCatSpin.getSelectedItem().toString();
      String brandVal = tvBrandSpin.getSelectedItem().toString();
      String nVal = netSpin.getSelectedItem().toString();
      String sVal = stfSpin.getSelectedItem().toString();
      String filterQs = "&year=" + Uri.encode(yrSpin.getSelectedItem().toString())
          + (dVal.startsWith("All") ? "" : "&district=" + Uri.encode(dVal))
          + (bVal.startsWith("All") ? "" : "&block=" + Uri.encode(bVal))
          + (cVal.startsWith("All") ? "" : "&category=" + Uri.encode(cVal))
          + ("All statuses".equals(ssVal) ? "&schoolStatus=all" : ("Merged".equals(ssVal) ? "&schoolStatus=Merged" : ""))
          + ("lab".equals(dashMode[0]) && !lVal.startsWith("Any") ? "&labStatus=" + Uri.encode(lVal) : "")
          + ("smarttv".equals(dashMode[0]) ? "&deviceCategory=" + Uri.encode(dvVal) : "")
          + ("smarttv".equals(dashMode[0]) && !brandVal.startsWith("All") ? "&brand=" + Uri.encode(brandVal) : "")
          + ("other".equals(dashMode[0]) && !nVal.startsWith("Any") ? "&internetType=" + Uri.encode(nVal) : "")
          + ("other".equals(dashMode[0]) && !sVal.startsWith("Any") ? "&staff=" + Uri.encode(sVal) : "");
      lastDashFilterQs = filterQs;
      String q = "/reports/dashboard?" + filterQs.substring(1);
      api.request("GET", q, null, new ApiClient.Callback() {
        @Override public void onSuccess(JSONObject data) {
          dashLoader.setVisibility(View.GONE);
          clearFilters.setEnabled(true);
          for (Spinner s : allDashboardSpinners) s.setEnabled(true);
          JSONObject k = data.optJSONObject("kpis");
          if (k == null) { covTxt.setText("No dashboard data"); return; }
          JSONObject fresh = k.optJSONObject("freshness") != null ? k.optJSONObject("freshness") : new JSONObject();
          JSONObject sub = k.optJSONObject("submission") != null ? k.optJSONObject("submission") : new JSONObject();
          int schools = k.optInt("schools", 0);
          int reported = k.optInt("reported", 0);
          int pct = fresh.optInt("approvedPct", schools > 0 ? Math.round((reported * 100f) / schools) : 0);
          pb.setProgress(pct);
          covTxt.setText(reported + " of " + schools + " schools approved (" + pct + "%)");
          statsTxt.setText("Not Started: " + sub.optInt("Not Started", 0)
              + "  •  Draft: " + sub.optInt("Draft", 0)
              + "  •  Submitted: " + sub.optInt("Submitted", 0)
              + "  •  Returned: " + sub.optInt("Returned", 0)
              + "  •  Approved: " + sub.optInt("Approved", 0));

          JSONObject comp = k.optJSONObject("computers") != null ? k.optJSONObject("computers") : new JSONObject();
          JSONObject devs = k.optJSONObject("devices") != null ? k.optJSONObject("devices") : new JSONObject();
          JSONObject pend = data.optJSONObject("pending") != null ? data.optJSONObject("pending") : new JSONObject();
          int pendRep = pend.optInt("inspections", 0) + pend.optInt("complaints", 0);

          if ("smarttv".equals(dashMode[0])) {
            int tv = devs.optJSONObject("Smart TV") != null ? devs.optJSONObject("Smart TV").optInt("installed", 0) : 0;
            int ifp = devs.optJSONObject("Interactive Flat Panel") != null ? devs.optJSONObject("Interactive Flat Panel").optInt("installed", 0) : 0;
            k1Lbl.setText("Smart TV Installed"); k1.setText(String.valueOf(tv));
            k2Lbl.setText("IFP Installed"); k2.setText(String.valueOf(ifp));
            k3Lbl.setText("Total Smart Devices"); k3.setText(String.valueOf(tv + ifp));
            k4Lbl.setText("Pending Repairs"); k4.setText(String.valueOf(pendRep));
          } else if ("other".equals(dashMode[0])) {
            k1Lbl.setText("Internet Connected"); k1.setText(String.valueOf(k.optInt("internetConnected", 0)));
            k2Lbl.setText("ICT Instructors"); k2.setText(String.valueOf(k.optInt("ictInstructor", 0)));
            k3Lbl.setText("Computer Teachers"); k3.setText(String.valueOf(k.optInt("computerTeacher", 0)));
            k4Lbl.setText("Not Verified (6M)"); k4.setText(String.valueOf(fresh.optInt("notVerified6", 0)));
          } else {
            k1Lbl.setText("Total Active Schools"); k1.setText(String.valueOf(schools));
            k2Lbl.setText("Schools with ICT Lab"); k2.setText(String.valueOf(k.optInt("withLab", 0)));
            k3Lbl.setText("Total Computers"); k3.setText(String.valueOf(comp.optInt("total", 0)));
            k4Lbl.setText("Pending Repairs"); k4.setText(String.valueOf(pendRep));
          }

          // Render mode-specific graphs. Smart TV must never show computer/ICT-lab
          // metrics: those belong exclusively to the Lab dashboard.
          chartsHost.removeAllViews();
          JSONObject tvObj = devs.optJSONObject("Smart TV") != null ? devs.optJSONObject("Smart TV") : new JSONObject();
          JSONObject ifpObj = devs.optJSONObject("Interactive Flat Panel") != null ? devs.optJSONObject("Interactive Flat Panel") : new JSONObject();
          if ("smarttv".equals(dashMode[0])) {
            chartsHost.addView(ChartView.barCard(MainActivity.this, "Smart TV Status",
                new String[]{"Working", "Not Working", "Under Repair", "Unused / Stored"},
                new int[]{tvObj.optInt("working", 0), tvObj.optInt("notWorking", 0), tvObj.optInt("underRepair", 0), tvObj.optInt("unused", 0)},
                new int[]{UiKit.GREEN, UiKit.RED, UiKit.AMBER, UiKit.MUTED}));
            UiKit.gap(MainActivity.this, chartsHost, 10);
          } else {
            chartsHost.addView(ChartView.doughnutCard(MainActivity.this, "Computer Status",
                new String[]{"Working", "Not Working", "Under Repair", "Unused / Stored"},
                new int[]{comp.optInt("working", 0), comp.optInt("notWorking", 0), comp.optInt("underRepair", 0), comp.optInt("unused", 0)},
                new int[]{UiKit.GREEN, UiKit.RED, UiKit.AMBER, UiKit.MUTED}));
            UiKit.gap(MainActivity.this, chartsHost, 10);
            JSONObject labSt = k.optJSONObject("labStatus") != null ? k.optJSONObject("labStatus") : new JSONObject();
            chartsHost.addView(ChartView.barCard(MainActivity.this, "ICT Lab Status",
                new String[]{"Functional", "Establishment in Progress", "NA"},
                new int[]{labSt.optInt("Functional", 0), labSt.optInt("Establishment in Progress", 0), labSt.optInt("NA", 0)},
                new int[]{UiKit.GREEN, UiKit.AMBER, UiKit.MUTED}));
            UiKit.gap(MainActivity.this, chartsHost, 10);
            chartsHost.addView(ChartView.barCard(MainActivity.this, "Smart TV & IFP Status",
                new String[]{"Smart TV Working", "Smart TV Not Working", "IFP Working", "IFP Not Working"},
                new int[]{tvObj.optInt("working", 0), tvObj.optInt("notWorking", 0), ifpObj.optInt("working", 0), ifpObj.optInt("notWorking", 0)},
                new int[]{UiKit.GREEN, UiKit.RED, UiKit.BLUE, UiKit.AMBER}));
            UiKit.gap(MainActivity.this, chartsHost, 10);
          }

          // 4. Schools by Internet Type Chart
          JSONObject inetMap = "smarttv".equals(dashMode[0]) ? null : k.optJSONObject("internetByType");
          if (inetMap != null && inetMap.length() > 0) {
            java.util.ArrayList<String> iLbl = new java.util.ArrayList<>();
            java.util.ArrayList<Integer> iVal = new java.util.ArrayList<>();
            java.util.Iterator<String> it = inetMap.keys();
            while (it.hasNext()) {
              String key = it.next();
              iLbl.add(key);
              iVal.add(inetMap.optInt(key, 0));
            }
            int[] ivArr = new int[iVal.size()];
            int[] icArr = new int[iVal.size()];
            for (int i = 0; i < iVal.size(); i++) {
              ivArr[i] = iVal.get(i);
              icArr[i] = "No Connection".equalsIgnoreCase(iLbl.get(i)) ? UiKit.RED : UiKit.BLUE;
            }
            chartsHost.addView(ChartView.barCard(MainActivity.this, "Schools by Internet Type", iLbl.toArray(new String[0]), ivArr, icArr));
            UiKit.gap(MainActivity.this, chartsHost, 10);
          }

          // 5. District-wise Summary + Export
          JSONArray byDist = "smarttv".equals(dashMode[0]) ? null : data.optJSONArray("byDistrict");
          if (byDist != null && byDist.length() > 0) {
            LinearLayout dCard = UiKit.card(MainActivity.this);
            dCard.addView(UiKit.label(MainActivity.this, "District-wise Summary", 15, UiKit.INK, true));
            UiKit.gap(MainActivity.this, dCard, 8);
            for (int i = 0; i < byDist.length(); i++) {
              JSONObject r = byDist.optJSONObject(i);
              if (r == null) continue;
              dCard.addView(UiKit.label(MainActivity.this, r.optString("key", "") + "  —  Schools: " + r.optInt("schools", 0) + " • Approved: " + r.optInt("approved", 0), 13, UiKit.NAVY, true));
              dCard.addView(UiKit.label(MainActivity.this, "With Lab: " + r.optInt("withLab", 0) + " • Computers: " + r.optInt("computers", 0) + " • Working: " + r.optInt("working", 0) + " • Internet: " + r.optInt("internetConnected", 0), 12, UiKit.MUTED, false));
              UiKit.gap(MainActivity.this, dCard, 6);
            }
            dCard.addView(UiKit.outlineBtn(MainActivity.this, "↓ Export District Summary (Excel)", v -> downloadExcelReport("district-summary", "district-summary.xlsx", "")));
            chartsHost.addView(dCard);
            UiKit.gap(MainActivity.this, chartsHost, 10);
          }

          // 6. Block-wise Graph + Summary + Export
          JSONArray byBlock = "smarttv".equals(dashMode[0]) ? null : data.optJSONArray("byBlock");
          if (byBlock != null && byBlock.length() > 0) {
            String[] bNames = new String[byBlock.length()];
            int[] bSchools = new int[byBlock.length()];
            int[] bColors = new int[byBlock.length()];
            for (int i = 0; i < byBlock.length(); i++) {
              JSONObject r = byBlock.optJSONObject(i);
              bNames[i] = r != null ? r.optString("key", "") : "";
              bSchools[i] = r != null ? r.optInt("approved", 0) : 0;
              bColors[i] = UiKit.BLUE;
            }
            chartsHost.addView(ChartView.barCard(MainActivity.this, "Block-wise Approved Schools", bNames, bSchools, bColors));
            UiKit.gap(MainActivity.this, chartsHost, 10);

            LinearLayout bCard = UiKit.card(MainActivity.this);
            bCard.addView(UiKit.label(MainActivity.this, "Block-wise Summary", 15, UiKit.INK, true));
            UiKit.gap(MainActivity.this, bCard, 8);
            for (int i = 0; i < byBlock.length(); i++) {
              JSONObject r = byBlock.optJSONObject(i);
              if (r == null) continue;
              bCard.addView(UiKit.label(MainActivity.this, r.optString("key", "") + "  —  Schools: " + r.optInt("schools", 0) + " • Approved: " + r.optInt("approved", 0), 13, UiKit.NAVY, true));
              bCard.addView(UiKit.label(MainActivity.this, "With Lab: " + r.optInt("withLab", 0) + " • Computers: " + r.optInt("computers", 0) + " • Working: " + r.optInt("working", 0) + " • ICT Staff: " + r.optInt("ictInstructor", 0), 12, UiKit.MUTED, false));
              UiKit.gap(MainActivity.this, bCard, 6);
            }
            bCard.addView(UiKit.outlineBtn(MainActivity.this, "↓ Export Block Summary (Excel)", v -> downloadExcelReport("block-summary", "block-summary.xlsx", "")));
            chartsHost.addView(bCard);
            UiKit.gap(MainActivity.this, chartsHost, 10);
          }

          // 7. Data Submission Status by Block
          JSONArray subGeo = "smarttv".equals(dashMode[0]) ? null : data.optJSONArray("submissionByGeo");
          if (subGeo != null && subGeo.length() > 0) {
            LinearLayout sgCard = UiKit.card(MainActivity.this);
            sgCard.addView(UiKit.label(MainActivity.this, "Data Submission Status by Block", 15, UiKit.INK, true));
            UiKit.gap(MainActivity.this, sgCard, 8);
            for (int i = 0; i < subGeo.length(); i++) {
              JSONObject r = subGeo.optJSONObject(i);
              if (r == null) continue;
              sgCard.addView(UiKit.label(MainActivity.this, r.optString("key", ""), 13, UiKit.NAVY, true));
              sgCard.addView(UiKit.label(MainActivity.this, "Not Started: " + r.optInt("Not Started", 0) + " • Draft: " + r.optInt("Draft", 0) + " • Submitted: " + r.optInt("Submitted", 0) + " • Returned: " + r.optInt("Returned", 0) + " • Approved: " + r.optInt("Approved", 0), 12, UiKit.MUTED, false));
              UiKit.gap(MainActivity.this, sgCard, 6);
            }
            chartsHost.addView(sgCard);
          }
        }
        @Override public void onError(String message) {
          dashLoader.setVisibility(View.GONE);
          clearFilters.setEnabled(true);
          for (Spinner s : allDashboardSpinners) s.setEnabled(true);
          covTxt.setText("Unable to load dashboard");
          toast(message);
        }
      });
    };
    loadDashHolder[0] = loadDash;

    m1.setOnClickListener(v -> {
      dashMode[0] = "lab";
      r3Lab.setVisibility(View.VISIBLE); r3Tv.setVisibility(View.GONE); r3Other.setVisibility(View.GONE);
      m1.setBackground(UiKit.shape(this, UiKit.NAVY, 20)); m1.setTextColor(Color.WHITE);
      m2.setBackground(UiKit.stroke(this, Color.WHITE, UiKit.BORDER, 20)); m2.setTextColor(UiKit.NAVY);
      m3.setBackground(UiKit.stroke(this, Color.WHITE, UiKit.BORDER, 20)); m3.setTextColor(UiKit.NAVY);
      loadDash.run();
    });
    m2.setOnClickListener(v -> {
      dashMode[0] = "smarttv";
      r3Lab.setVisibility(View.GONE); r3Tv.setVisibility(View.VISIBLE); r3Other.setVisibility(View.GONE);
      m2.setBackground(UiKit.shape(this, UiKit.NAVY, 20)); m2.setTextColor(Color.WHITE);
      m1.setBackground(UiKit.stroke(this, Color.WHITE, UiKit.BORDER, 20)); m1.setTextColor(UiKit.NAVY);
      m3.setBackground(UiKit.stroke(this, Color.WHITE, UiKit.BORDER, 20)); m3.setTextColor(UiKit.NAVY);
      loadDash.run();
    });
    m3.setOnClickListener(v -> {
      dashMode[0] = "other";
      r3Lab.setVisibility(View.GONE); r3Tv.setVisibility(View.GONE); r3Other.setVisibility(View.VISIBLE);
      m3.setBackground(UiKit.shape(this, UiKit.NAVY, 20)); m3.setTextColor(Color.WHITE);
      m1.setBackground(UiKit.stroke(this, Color.WHITE, UiKit.BORDER, 20)); m1.setTextColor(UiKit.NAVY);
      m2.setBackground(UiKit.stroke(this, Color.WHITE, UiKit.BORDER, 20)); m2.setTextColor(UiKit.NAVY);
      loadDash.run();
    });
    final android.os.Handler dashHandler = new android.os.Handler(android.os.Looper.getMainLooper());
    final boolean[] dashReady = {false};
    final Runnable dashDebounced = () -> {
      dashHandler.removeCallbacksAndMessages(null);
      dashHandler.postDelayed(loadDash, 250);
    };
    AdapterView.OnItemSelectedListener fl = new AdapterView.OnItemSelectedListener() {
      @Override public void onItemSelected(AdapterView<?> p, View v, int pos, long id) { if (dashReady[0]) dashDebounced.run(); }
      @Override public void onNothingSelected(AdapterView<?> p) {}
    };
    Spinner[] allSpins = {yrSpin, distSpin, blkSpin, catSpin, schStSpin, labStSpin, devCatSpin, tvBrandSpin, netSpin, stfSpin};
    for (Spinner s : allSpins) s.setOnItemSelectedListener(fl);
    dashHandler.post(() -> { dashReady[0] = true; });
    loadDash.run();
  }

  /* ---------- 3. Full Sheet-Equivalent Data Form ---------- */
  private void showSchoolData(String schoolId) {
    currentSchoolIdForRefresh = schoolId == null ? "" : schoolId;
    if (isOffice()) mount("School Data & Verification", "Full ICT Lab & Smart TV Form", "schools", () -> showSchools());
    else mount("School Data & Verification", "Full ICT Lab & Smart TV Form", "data");
    String sid = (schoolId == null || schoolId.isEmpty()) ? "me" : schoolId;
    TextView loading = UiKit.label(this, "Loading school submission...", 13, UiKit.MUTED, false);
    page.addView(loading);

    api.request("GET", "/submissions/school/" + sid, null, new ApiClient.Callback() {
      @Override public void onSuccess(JSONObject data) {
        page.removeView(loading);
        DataFormHelper.render(MainActivity.this, page, api, sid, data, new DataFormHelper.Host() {
          @Override public void onSaved(String msg) { toast(msg); showHome(); }
          @Override public void onError(String msg) { toast(msg); }
        });
      }
      @Override public void onError(String message) {
        page.removeView(loading);
        DataFormHelper.render(MainActivity.this, page, api, sid, new JSONObject(), new DataFormHelper.Host() {
          @Override public void onSaved(String msg) { toast(msg); showHome(); }
          @Override public void onError(String msg) { toast(msg); }
        });
      }
    });
  }

  /* ---------- 4. Complete Complaints CRUD + Filters + CSV ---------- */
  private void showComplaints() {
    mount("Complaints", "ICT Lab & Smart TV Issues", "complaints");
    page.addView(UiKit.primaryBtn(this, "+ Raise New Complaint", v -> showNewComplaintScreen()));
    UiKit.gap(MainActivity.this, page, 10);

    LinearLayout filterCard = UiKit.card(this);
    EditText searchCmpIn = UiKit.input(this, "Search ID (DNH-...), School, or Issue...", filterComplaintSearch, InputType.TYPE_CLASS_TEXT);
    filterCard.addView(searchCmpIn);
    UiKit.gap(MainActivity.this, filterCard, 8);
    Spinner stSpin = UiKit.spinner(this, new String[]{"All", "Pending", "In Progress", "Resolved", "Rejected"}, filterStatus);
    Spinner catSpin = UiKit.spinner(this, new String[]{"All", "ICT Lab", "Smart TV", "Interactive Flat Panel (IFP)", "Computer / Desktop", "Laptop / Tablet", "UPS / Power", "Internet / Wi-Fi"}, filterCategory);
    LinearLayout fRow = UiKit.row(this);
    fRow.addView(stSpin, new LinearLayout.LayoutParams(0, UiKit.d(this, 44), 1));
    fRow.addView(new View(this), UiKit.lp(this, 8, 1));
    fRow.addView(catSpin, new LinearLayout.LayoutParams(0, UiKit.d(this, 44), 1));
    filterCard.addView(fRow);
    UiKit.gap(MainActivity.this, filterCard, 8);

    LinearLayout ioRow = UiKit.row(this);
    ioRow.addView(UiKit.outlineBtn(this, "Export CSV", v -> exportFilteredCsv()), new LinearLayout.LayoutParams(0, UiKit.d(this, 44), 1));
    ioRow.addView(new View(this), UiKit.lp(this, 8, 1));
    ioRow.addView(UiKit.outlineBtn(this, "Import CSV", v -> {
      Intent i = new Intent(Intent.ACTION_GET_CONTENT);
      i.setType("text/*");
      startActivityForResult(Intent.createChooser(i, "Select CSV"), PICK_CSV);
    }), new LinearLayout.LayoutParams(0, UiKit.d(this, 44), 1));
    filterCard.addView(ioRow);
    page.addView(filterCard);
    UiKit.gap(MainActivity.this, page, 12);

    LinearLayout listHost = UiKit.col(this);
    page.addView(listHost);
    listHost.addView(UiKit.loader(this, "Loading complaints..."));

    AdapterView.OnItemSelectedListener fl = new AdapterView.OnItemSelectedListener() {
      @Override public void onItemSelected(AdapterView<?> p, View v, int pos, long id) {
        filterStatus = stSpin.getSelectedItem().toString();
        filterCategory = catSpin.getSelectedItem().toString();
        renderFilteredComplaints(listHost);
      }
      @Override public void onNothingSelected(AdapterView<?> p) {}
    };
    stSpin.setOnItemSelectedListener(fl);
    catSpin.setOnItemSelectedListener(fl);
    searchCmpIn.addTextChangedListener(new android.text.TextWatcher() {
      @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
      @Override public void onTextChanged(CharSequence s, int start, int before, int count) {
        filterComplaintSearch = s.toString().trim().toLowerCase(Locale.US);
        renderFilteredComplaints(listHost);
      }
      @Override public void afterTextChanged(android.text.Editable s) {}
    });

    api.request("GET", "/complaints", null, new ApiClient.Callback() {
      @Override public void onSuccess(JSONObject data) {
        JSONArray list = data.optJSONArray("complaints");
        if (list == null) list = data.optJSONArray("items");
        allComplaints = list != null ? list : new JSONArray();
        renderFilteredComplaints(listHost);
      }
      @Override public void onError(String message) { listHost.removeAllViews(); listHost.addView(UiKit.label(MainActivity.this, "Error: " + message, 13, UiKit.RED, false)); }
    });
  }

  private void renderFilteredComplaints(LinearLayout host) {
    host.removeAllViews();
    int shown = 0;
    for (int i = 0; i < allComplaints.length(); i++) {
      JSONObject c = allComplaints.optJSONObject(i);
      if (c == null) continue;
      String status = c.optString("status", "Pending");
      String comp = UiKit.optName(c, "component", c.optString("componentName", "Issue"));
      String cmpNo = c.optString("complaintId", "");
      String schName = UiKit.optName(c, "school", "");
      String descTxt = c.optString("description", "");
      if (!"All".equals(filterStatus) && !status.equalsIgnoreCase(filterStatus)) continue;
      if (!"All".equals(filterCategory) && !comp.equalsIgnoreCase(filterCategory)) continue;
      if (!filterComplaintSearch.isEmpty()) {
        String hay = (cmpNo + " " + comp + " " + schName + " " + descTxt).toLowerCase(Locale.US);
        if (!hay.contains(filterComplaintSearch)) continue;
      }
      shown++;
      LinearLayout item = UiKit.card(this);
      String heading = c.optString("title", "");
      if (heading.isEmpty() || heading.startsWith("{")) heading = comp + (cmpNo.isEmpty() ? "" : " • " + cmpNo);
      item.addView(UiKit.label(this, heading, 15, UiKit.INK, true));
      if (!schName.isEmpty()) {
        UiKit.gap(MainActivity.this, item, 2);
        item.addView(UiKit.label(this, schName, 12, UiKit.NAVY, false));
      }
      UiKit.gap(MainActivity.this, item, 4);
      int stColor = "Resolved".equalsIgnoreCase(status) ? UiKit.GREEN : ("In Progress".equalsIgnoreCase(status) ? UiKit.AMBER : UiKit.RED);
      int stBg = "Resolved".equalsIgnoreCase(status) ? Color.rgb(220, 252, 231) : ("In Progress".equalsIgnoreCase(status) ? Color.rgb(254, 243, 199) : Color.rgb(254, 226, 226));
      LinearLayout brow = UiKit.row(this);
      brow.addView(UiKit.badge(this, status, stColor, stBg));
      brow.addView(new View(this), UiKit.lp(this, 8, 1));
      brow.addView(UiKit.label(this, "Priority: " + c.optString("priority", "Medium"), 12, UiKit.MUTED, false));
      item.addView(brow);
      UiKit.gap(MainActivity.this, item, 4);
      item.addView(UiKit.label(this, c.optString("description", ""), 13, UiKit.MUTED, false));
      String cid = c.optString("_id", c.optString("id", ""));
      UiKit.gap(MainActivity.this, item, 8);
      LinearLayout act = UiKit.row(this);
      if (isAdmin()) {
        act.addView(UiKit.outlineBtn(this, "Update Status", v -> showComplaintDetail(c)), new LinearLayout.LayoutParams(0, UiKit.d(this, 40), 1));
        act.addView(new View(this), UiKit.lp(this, 6, 1));
      } else {
        act.addView(UiKit.outlineBtn(this, "Replace Photo", v -> {
          pendingComplaintIdForPhoto = cid;
          Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
          intent.setType("image/*");
          startActivityForResult(Intent.createChooser(intent, "Select Photo"), REPLACE_PHOTO);
        }), new LinearLayout.LayoutParams(0, UiKit.d(this, 40), 1));
        act.addView(new View(this), UiKit.lp(this, 6, 1));
      }
      act.addView(UiKit.outlineBtn(this, "Delete Photo", v -> api.request("DELETE", "/complaints/" + cid + "/image", null, new ApiClient.Callback() {
        @Override public void onSuccess(JSONObject d) { toast("Photo deleted ✓"); showComplaints(); }
        @Override public void onError(String m) { toast(m); }
      })), new LinearLayout.LayoutParams(0, UiKit.d(this, 40), 1));
      item.addView(act);
      item.setOnClickListener(v -> showComplaintDetail(c));
      host.addView(item);
      UiKit.gap(MainActivity.this, host, 10);
    }
    if (shown == 0) host.addView(UiKit.label(this, "No complaints match the filter.", 14, UiKit.MUTED, false));
  }

  /** Full-screen complaint editor; keeps the form usable on small phones and
   * leaves room for asset number, priority, photo and supporting details. */
  private void showNewComplaintScreen() {
    selectedPhotoUri = null;
    mount("Raise Complaint", "Register an ICT Lab or Smart TV issue", "complaints", () -> showComplaints());
    LinearLayout form = UiKit.col(this);
    UiKit.inset(this, form, 2, 2, 2, 8);
    Spinner compSpin = UiKit.spinner(this, new String[]{"Loading components..."}, null);
    compSpin.setEnabled(false);
    java.util.ArrayList<String> componentIds = new java.util.ArrayList<>();
    TextView compStatus = UiKit.label(this, "Fetching lab components from server...", 12, UiKit.MUTED, false);
    Spinner prioSpin = UiKit.spinner(this, new String[]{"Medium", "High", "Low"}, null);
    EditText titleIn = UiKit.input(this, "Issue Title", "", InputType.TYPE_CLASS_TEXT);
    EditText assetIn = UiKit.input(this, "System / Asset Number (optional)", "", InputType.TYPE_CLASS_TEXT);
    EditText descIn = UiKit.input(this, "Describe the issue...", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
    photoStatusLabel = UiKit.label(this, "No photo selected (optional)", 12, UiKit.MUTED, false);
    Button photoBtn = UiKit.outlineBtn(this, "Attach Photo", v -> {
      Intent i = new Intent(Intent.ACTION_GET_CONTENT);
      i.setType("image/*");
      startActivityForResult(Intent.createChooser(i, "Select Photo"), PICK_PHOTO);
    });
    form.addView(UiKit.label(this, "Component / Device", 12, UiKit.MUTED, true));
    form.addView(compSpin);
    form.addView(compStatus); UiKit.gap(MainActivity.this, form, 8);
    form.addView(UiKit.label(this, "Priority", 12, UiKit.MUTED, true));
    form.addView(prioSpin); UiKit.gap(MainActivity.this, form, 8);
    form.addView(titleIn); UiKit.gap(MainActivity.this, form, 8);
    form.addView(assetIn); UiKit.gap(MainActivity.this, form, 8);
    form.addView(descIn); UiKit.gap(MainActivity.this, form, 8);
    form.addView(photoBtn); UiKit.gap(MainActivity.this, form, 4);
    form.addView(photoStatusLabel);

    page.addView(form);
    Button submitBtn = UiKit.primaryBtn(this, "Loading components...", null);
    submitBtn.setEnabled(false);
    TextView submitLoader = UiKit.label(this, "Submitting complaint…", 12, UiKit.MUTED, false);
    submitLoader.setVisibility(View.GONE);
    page.addView(submitBtn);
    page.addView(submitLoader);

    Runnable loadComponents = () -> {
      compStatus.setText("Fetching lab components from server...");
      compStatus.setTextColor(UiKit.MUTED);
      api.request("GET", "/components", null, new ApiClient.Callback() {
        @Override public void onSuccess(JSONObject data) {
          try {
            JSONArray arr = data.optJSONArray("items");
            if (arr == null) arr = data.optJSONArray("components");
            if (arr == null) arr = data.optJSONArray("data");
            if (arr == null || arr.length() == 0) {
              String[] defaults = {"ICT Lab", "Smart TV", "Interactive Flat Panel (IFP)", "Computer / Desktop", "Laptop / Tablet", "UPS / Power", "Internet / Wi-Fi"};
              componentIds.clear();
              for (String d : defaults) componentIds.add(d);
              compSpin.setAdapter(new ArrayAdapter<String>(MainActivity.this, android.R.layout.simple_spinner_dropdown_item, defaults));
              compSpin.setEnabled(true);
              submitBtn.setEnabled(true);
              submitBtn.setText("Submit Complaint");
              compStatus.setText("Using standard components (Admin can add custom ones in Menu → Lab Components)");
              compStatus.setTextColor(UiKit.AMBER);
              return;
            }
            java.util.ArrayList<String> labels = new java.util.ArrayList<>();
            componentIds.clear();
            for (int i = 0; i < arr.length(); i++) {
              JSONObject c = arr.optJSONObject(i);
              if (c != null) {
                String label = c.optString("name", "Component");
                String cid = c.optString("_id", c.optString("id", ""));
                if (!cid.isEmpty()) {
                  labels.add(label);
                  componentIds.add(cid);
                }
              }
            }
            if (labels.isEmpty()) {
              compStatus.setText("Components missing valid IDs.");
              compStatus.setTextColor(UiKit.RED);
              return;
            }
            compSpin.setAdapter(new ArrayAdapter<String>(MainActivity.this, android.R.layout.simple_spinner_dropdown_item, labels));
            compSpin.setEnabled(true);
            submitBtn.setEnabled(true);
            submitBtn.setText("Submit Complaint");
            compStatus.setVisibility(View.GONE);
          } catch (Exception e) {
            compStatus.setText("Error parsing components.");
            compStatus.setTextColor(UiKit.RED);
          }
        }
        @Override public void onError(String message) {
          compStatus.setText("Failed to load components: " + message + " (Tap ↻ Refresh)");
          compStatus.setTextColor(UiKit.RED);
        }
      });
    };
    loadComponents.run();
    submitBtn.setOnClickListener(v -> {
          String t = titleIn.getText().toString().trim();
          if (t.isEmpty()) { toast("Enter issue title"); return; }
          if (descIn.getText().toString().trim().length() < 10) { toast("Describe the problem in at least 10 characters"); return; }
          int componentPos = compSpin.getSelectedItemPosition();
          if (componentPos < 0 || componentPos >= componentIds.size()) { toast("Please select a component"); return; }
          submitBtn.setEnabled(false); submitLoader.setVisibility(View.VISIBLE);
          try {
            String selectedComponent = componentIds.get(componentPos);
            // Some API gateways rename Mongo's _id to id; if neither is
            // present, send the visible stable name and let the server resolve it.
            if (selectedComponent == null || selectedComponent.trim().isEmpty())
              selectedComponent = compSpin.getSelectedItem().toString();
            JSONObject fields = new JSONObject()
                .put("component", selectedComponent)
                .put("title", t)
                .put("priority", prioSpin.getSelectedItem().toString())
                .put("systemNumber", assetIn.getText().toString().trim())
                .put("description", descIn.getText().toString().trim());
            api.uploadMultipart("POST", "/complaints", fields, "image", selectedPhotoUri, new ApiClient.Callback() {
              @Override public void onSuccess(JSONObject data) { submitLoader.setVisibility(View.GONE); toast("Complaint submitted ✓"); showComplaints(); }
              @Override public void onError(String message) { submitBtn.setEnabled(true); submitLoader.setVisibility(View.GONE); toast(message); }
            });
          } catch (Exception ignored) {}
        });
  }

  private void showComplaintDetail(JSONObject c) {
    String cid = c.optString("_id", c.optString("id", ""));
    String cmpNo = c.optString("complaintId", "Complaint");
    String comp = UiKit.optName(c, "component", c.optString("componentName", "Issue"));
    String schName = UiKit.optName(c, "school", "");
    String status = c.optString("status", "Pending");
    mount(cmpNo, comp, "complaints", () -> showComplaints());

    // Summary Card
    LinearLayout sum = UiKit.card(this);
    sum.addView(UiKit.label(this, comp + " • " + cmpNo, 17, UiKit.INK, true));
    if (!schName.isEmpty()) {
      UiKit.gap(MainActivity.this, sum, 4);
      sum.addView(UiKit.label(this, "School: " + schName, 13, UiKit.NAVY, true));
    }
    UiKit.gap(MainActivity.this, sum, 6);
    int stColor = "Resolved".equalsIgnoreCase(status) ? UiKit.GREEN : ("In Progress".equalsIgnoreCase(status) ? UiKit.AMBER : UiKit.RED);
    int stBg = "Resolved".equalsIgnoreCase(status) ? Color.rgb(220, 252, 231) : ("In Progress".equalsIgnoreCase(status) ? Color.rgb(254, 243, 199) : Color.rgb(254, 226, 226));
    sum.addView(UiKit.badge(this, status, stColor, stBg));
    String sysNo = c.optString("systemNumber", "");
    if (!sysNo.isEmpty()) {
      UiKit.gap(MainActivity.this, sum, 6);
      sum.addView(UiKit.label(this, "System / Asset No: " + sysNo, 12, UiKit.MUTED, false));
    }
    UiKit.gap(MainActivity.this, sum, 8);
    sum.addView(UiKit.label(this, "Description", 12, UiKit.MUTED, true));
    sum.addView(UiKit.label(this, c.optString("description", "—"), 14, UiKit.INK, false));
    String curRem = c.optString("remarks", "");
    if (!curRem.isEmpty()) {
      UiKit.gap(MainActivity.this, sum, 8);
      sum.addView(UiKit.label(this, "Latest Admin Response", 12, UiKit.MUTED, true));
      sum.addView(UiKit.label(this, curRem, 13, UiKit.NAVY, false));
    }
    String assigned = c.optString("assignedTo", "");
    String due = c.optString("dueDate", "");
    if (!assigned.isEmpty() || !due.isEmpty()) {
      UiKit.gap(MainActivity.this, sum, 6);
      sum.addView(UiKit.label(this, (assigned.isEmpty() ? "" : "Assigned: " + assigned + "  ") + (due.isEmpty() ? "" : "Due: " + due), 12, UiKit.NAVY, true));
    }
    if (c.has("image") && !c.isNull("image") && !c.optString("image", "").isEmpty()) {
      UiKit.gap(MainActivity.this, sum, 10);
      sum.addView(UiKit.label(this, "Attached Evidence Photo", 12, UiKit.MUTED, true));
      UiKit.gap(MainActivity.this, sum, 4);
      ImageView photoView = new ImageView(this);
      photoView.setScaleType(ImageView.ScaleType.FIT_CENTER);
      photoView.setAdjustViewBounds(true);
      photoView.setMaxHeight(UiKit.d(this, 240));
      sum.addView(photoView);
      api.loadBitmap("/complaints/" + cid + "/image", bmp -> photoView.setImageBitmap(bmp));
    }
    page.addView(sum);
    UiKit.gap(MainActivity.this, page, 12);

    // Admin Response, Assignment & Due Date Card
    if (isAdmin()) {
      LinearLayout adm = UiKit.card(this);
      adm.addView(UiKit.label(this, "Admin Action, Assignment & Due Date", 15, UiKit.NAVY, true));
      UiKit.gap(MainActivity.this, adm, 8);
      Spinner stSpin = UiKit.spinner(this, new String[]{"Pending", "In Progress", "Resolved", "Rejected"}, status);
      adm.addView(UiKit.label(this, "Status", 12, UiKit.MUTED, true));
      adm.addView(stSpin);
      UiKit.gap(MainActivity.this, adm, 8);
      EditText assignIn = UiKit.addLabeledInput(this, adm, "Assign to Officer / Vendor", assigned, InputType.TYPE_CLASS_TEXT);
      EditText dueIn = UiKit.addLabeledInput(this, adm, "Due Date (YYYY-MM-DD)", due, InputType.TYPE_CLASS_TEXT);
      EditText remIn = UiKit.addLabeledInput(this, adm, "Response / Remarks (required for Resolved/Rejected)", curRem, InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
      Button saveBtn = UiKit.primaryBtn(this, "Update Status & Assignment", null);
      saveBtn.setOnClickListener(v -> {
        String newSt = stSpin.getSelectedItem().toString();
        String newRem = remIn.getText().toString().trim();
        if (("Resolved".equals(newSt) || "Rejected".equals(newSt)) && newRem.isEmpty()) {
          toast("Please enter response/remarks for " + newSt);
          return;
        }
        saveBtn.setEnabled(false);
        saveBtn.setText("Updating...");
        try {
          JSONObject body = new JSONObject()
              .put("status", newSt)
              .put("remarks", newRem)
              .put("assignedTo", assignIn.getText().toString().trim())
              .put("dueDate", dueIn.getText().toString().trim());
          api.request("PATCH", "/complaints/" + cid + "/status", body, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject res) {
              toast("Complaint updated ✓");
              showComplaintDetail(res);
            }
            @Override public void onError(String m) {
              saveBtn.setEnabled(true);
              saveBtn.setText("Update Status & Assignment");
              toast(m);
            }
          });
        } catch (Exception ignored) { saveBtn.setEnabled(true); }
      });
      adm.addView(saveBtn);
      page.addView(adm);
      UiKit.gap(MainActivity.this, page, 12);
    }

    // Comments / Replies Card (Teacher & Admin)
    LinearLayout cmtCard = UiKit.card(this);
    cmtCard.addView(UiKit.label(this, "Comments & Replies", 15, UiKit.INK, true));
    UiKit.gap(MainActivity.this, cmtCard, 8);
    JSONArray cmts = c.optJSONArray("comments");
    if (cmts == null || cmts.length() == 0) {
      cmtCard.addView(UiKit.label(this, "No comments yet.", 12, UiKit.MUTED, false));
    } else {
      for (int i = 0; i < cmts.length(); i++) {
        JSONObject cm = cmts.optJSONObject(i);
        if (cm == null) continue;
        cmtCard.addView(UiKit.label(this, cm.optString("byName", "User") + " (" + cm.optString("role", "") + ")", 12, UiKit.NAVY, true));
        cmtCard.addView(UiKit.label(this, cm.optString("text", ""), 13, UiKit.INK, false));
        UiKit.gap(MainActivity.this, cmtCard, 6);
      }
    }
    UiKit.gap(MainActivity.this, cmtCard, 8);
    EditText replyIn = UiKit.input(this, "Write a reply or comment...", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
    cmtCard.addView(replyIn);
    UiKit.gap(MainActivity.this, cmtCard, 8);
    cmtCard.addView(UiKit.outlineBtn(this, "Send Reply", v -> {
      String txt = replyIn.getText().toString().trim();
      if (txt.isEmpty()) { toast("Enter a reply"); return; }
      try {
        api.request("POST", "/complaints/" + cid + "/comments", new JSONObject().put("text", txt), new ApiClient.Callback() {
          @Override public void onSuccess(JSONObject res) { toast("Reply sent ✓"); showComplaintDetail(res); }
          @Override public void onError(String m) { toast(m); }
        });
      } catch (Exception ignored) {}
    }));
    page.addView(cmtCard);
    UiKit.gap(MainActivity.this, page, 12);

    // Timeline / History Card
    JSONArray hist = c.optJSONArray("history");
    if (hist != null && hist.length() > 0) {
      LinearLayout hCard = UiKit.card(this);
      hCard.addView(UiKit.label(this, "Timeline / History", 15, UiKit.INK, true));
      UiKit.gap(MainActivity.this, hCard, 8);
      for (int i = hist.length() - 1; i >= 0; i--) {
        JSONObject h = hist.optJSONObject(i);
        if (h == null) continue;
        hCard.addView(UiKit.label(this, h.optString("status", "") + "  •  " + h.optString("at", "").replace("T", " ").replaceAll("\\.\\d+Z$", ""), 12, UiKit.NAVY, true));
        String hr = h.optString("remarks", "");
        if (!hr.isEmpty()) hCard.addView(UiKit.label(this, hr, 12, UiKit.MUTED, false));
        UiKit.gap(MainActivity.this, hCard, 6);
      }
      page.addView(hCard);
    }
  }

  /* ---------- 5. Complete Inspections / Repairs CRUD ---------- */
  private void showRepairs() {
    mount("Inspections", "Create, Edit & Resolve", "repairs");
    page.addView(UiKit.primaryBtn(this, "+ New Inspection / Repair", v -> showInspectionDialog(null)));
    UiKit.gap(MainActivity.this, page, 12);

    LinearLayout loading = UiKit.loader(this, "Loading inspections...");
    page.addView(loading);
    api.request("GET", "/inspections", null, new ApiClient.Callback() {
      @Override public void onSuccess(JSONObject data) {
        page.removeView(loading);
        JSONArray list = data.optJSONArray("inspections");
        if (list == null) list = data.optJSONArray("items");
        if (list == null || list.length() == 0) { page.addView(UiKit.label(MainActivity.this, "No inspection records.", 14, UiKit.MUTED, false)); return; }
        for (int i = 0; i < list.length(); i++) {
          JSONObject r = list.optJSONObject(i);
          if (r == null) continue;
          LinearLayout item = UiKit.card(MainActivity.this);
          String sName = UiKit.optName(r, "school", "");
          String refNo = r.optString("refNo", "");
          item.addView(UiKit.label(MainActivity.this, (refNo.isEmpty() ? "" : refNo + " • ") + r.optString("deviceCategory", "Smart TV") + " • " + r.optString("issueCategory", "Issue"), 15, UiKit.INK, true));
          if (!sName.isEmpty()) item.addView(UiKit.label(MainActivity.this, sName, 13, UiKit.MUTED, false));
          UiKit.gap(MainActivity.this, item, 4);
          String st = r.optString("status", r.optString("issueStatus", "Open"));
          item.addView(UiKit.label(MainActivity.this, "Status: " + st + " • Date: " + r.optString("inspectionDate", ""), 12, UiKit.NAVY, true));
          UiKit.gap(MainActivity.this, item, 4);
          item.addView(UiKit.label(MainActivity.this, r.optString("description", r.optString("issueDescription", "")), 13, UiKit.MUTED, false));
          UiKit.gap(MainActivity.this, item, 8);
          LinearLayout act = UiKit.row(MainActivity.this);
          act.addView(UiKit.outlineBtn(MainActivity.this, "Edit / Resolve", v -> showInspectionDialog(r)), new LinearLayout.LayoutParams(0, UiKit.d(MainActivity.this, 40), 1));
          if (isAdmin()) {
            act.addView(new View(MainActivity.this), UiKit.lp(MainActivity.this, 6, 1));
            String rid = r.optString("_id", r.optString("id", ""));
            act.addView(UiKit.outlineBtn(MainActivity.this, "Delete", v -> api.request("DELETE", "/inspections/" + rid, null, new ApiClient.Callback() {
              @Override public void onSuccess(JSONObject d) { toast("Deleted ✓"); showRepairs(); }
              @Override public void onError(String m) { toast(m); }
            })), new LinearLayout.LayoutParams(0, UiKit.d(MainActivity.this, 40), 1));
          }
          item.addView(act);
          page.addView(item);
          UiKit.gap(MainActivity.this, page, 10);
        }
      }
      @Override public void onError(String message) { page.removeView(loading); page.addView(UiKit.label(MainActivity.this, "Error: " + message, 13, UiKit.RED, false)); }
    });
  }

  private void showInspectionDialog(JSONObject existing) {
    showInspectionScreen(existing);
  }

  private void showInspectionScreen(JSONObject existing) {
    mount(existing == null ? "New Inspection" : "Edit Inspection", "Inspection and repair tracking", "repairs", () -> showRepairs());
    LinearLayout form = UiKit.card(this);
    String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
    final java.util.ArrayList<String> schoolIds = new java.util.ArrayList<>();
    Spinner schoolSpin = UiKit.spinner(this, new String[]{"Loading schools..."}, null);
    if (isOffice()) {
      form.addView(UiKit.label(this, "School", 12, UiKit.MUTED, true));
      form.addView(schoolSpin);
      UiKit.gap(MainActivity.this, form, 8);
      String existingSid = existing != null ? UiKit.optId(existing, "school", "") : "";
      api.request("GET", "/schools", null, new ApiClient.Callback() {
        @Override public void onSuccess(JSONObject d) {
          JSONArray arr = d.optJSONArray("schools");
          if (arr == null) arr = d.optJSONArray("items");
          java.util.ArrayList<String> names = new java.util.ArrayList<>();
          schoolIds.clear();
          int sel = 0;
          if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
              JSONObject s = arr.optJSONObject(i);
              if (s == null) continue;
              String id = s.optString("_id", s.optString("id", ""));
              if (id.isEmpty()) continue;
              if (id.equals(existingSid)) sel = names.size();
              names.add(s.optString("name", "School") + " (" + s.optString("udiseCode", "") + ")");
              schoolIds.add(id);
            }
          }
          if (names.isEmpty()) names.add("No schools found");
          schoolSpin.setAdapter(new ArrayAdapter<String>(MainActivity.this, android.R.layout.simple_spinner_dropdown_item, names));
          schoolSpin.setSelection(sel);
        }
        @Override public void onError(String m) { toast(m); }
      });
    }
    JSONObject me = api.getUser();
    String defaultInsp = me.optString("name", "") + (me.optString("role", "").isEmpty() ? "" : " (" + me.optString("role", "") + ")");
    EditText dateIn = UiKit.addLabeledInput(this, form, "Inspection Date (YYYY-MM-DD)", existing != null ? existing.optString("inspectionDate", today) : today, InputType.TYPE_CLASS_TEXT);
    EditText inspByIn = UiKit.addLabeledInput(this, form, "Inspected By (Name + Designation)", existing != null ? existing.optString("inspectedBy", defaultInsp) : defaultInsp, InputType.TYPE_CLASS_TEXT);
    Spinner issueCatSpin = UiKit.spinner(this, new String[]{"Smart TV / IFP", "Computer", "Internet", "Power", "Network", "Furniture", "Other"}, existing != null ? existing.optString("issueCategory", "Smart TV / IFP") : "Smart TV / IFP");
    form.addView(UiKit.label(this, "Issue Category", 12, UiKit.MUTED, true));
    form.addView(issueCatSpin);
    UiKit.gap(MainActivity.this, form, 8);
    Spinner devSpin = UiKit.spinner(this, new String[]{"Smart TV", "Interactive Flat Panel", "Computer", "Projector", "Other"}, existing != null ? existing.optString("deviceCategory", "Smart TV") : "Smart TV");
    form.addView(UiKit.label(this, "Device Category", 12, UiKit.MUTED, true));
    form.addView(devSpin);
    UiKit.gap(MainActivity.this, form, 8);
    Spinner stSpin = UiKit.spinner(this, new String[]{"Open", "In Progress", "Resolved", "Closed"}, existing != null ? existing.optString("status", existing.optString("issueStatus", "Open")) : "Open");
    form.addView(UiKit.label(this, "Issue Status", 12, UiKit.MUTED, true));
    form.addView(stSpin);
    UiKit.gap(MainActivity.this, form, 8);
    EditText descIn = UiKit.addLabeledInput(this, form, "Issue Description", existing != null ? existing.optString("description", existing.optString("issueDescription", "")) : "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
    EditText actIn = UiKit.addLabeledInput(this, form, "Action Taken", existing != null ? existing.optString("actionTaken", "") : "", InputType.TYPE_CLASS_TEXT);
    EditText vendIn = UiKit.addLabeledInput(this, form, "Vendor / Agency", existing != null ? existing.optString("vendor", "") : "", InputType.TYPE_CLASS_TEXT);
    EditText resDateIn = UiKit.addLabeledInput(this, form, "Resolution Date (YYYY-MM-DD, required if Resolved/Closed)", existing != null ? existing.optString("resolutionDate", "") : "", InputType.TYPE_CLASS_TEXT);
    page.addView(form);
    UiKit.gap(MainActivity.this, page, 12);
    Button save = UiKit.primaryBtn(this, "Save Inspection", null);
    TextView busy = UiKit.label(this, "Saving inspection…", 12, UiKit.MUTED, false); busy.setVisibility(View.GONE);
    page.addView(save); page.addView(busy);
    save.setOnClickListener(v -> {
          save.setEnabled(false); busy.setVisibility(View.VISIBLE);
          try {
            JSONObject body = new JSONObject()
                .put("inspectionDate", dateIn.getText().toString().trim())
                .put("inspectedBy", inspByIn.getText().toString().trim())
                .put("deviceCategory", devSpin.getSelectedItem().toString())
                .put("issueCategory", issueCatSpin.getSelectedItem().toString())
                .put("status", stSpin.getSelectedItem().toString())
                .put("description", descIn.getText().toString().trim())
                .put("actionTaken", actIn.getText().toString().trim())
                .put("vendor", vendIn.getText().toString().trim())
                .put("resolutionDate", resDateIn.getText().toString().trim());
            if (isOffice()) {
              int idx = schoolSpin.getSelectedItemPosition();
              if (idx < 0 || idx >= schoolIds.size()) {
                save.setEnabled(true); busy.setVisibility(View.GONE);
                toast("Please select a school");
                return;
              }
              body.put("school", schoolIds.get(idx));
            }
            String path = existing == null ? "/inspections" : "/inspections/" + existing.optString("_id", existing.optString("id", ""));
            api.request(existing == null ? "POST" : "PUT", path, body, new ApiClient.Callback() {
              @Override public void onSuccess(JSONObject res) { busy.setVisibility(View.GONE); toast("Saved ✓"); showRepairs(); }
              @Override public void onError(String m) { save.setEnabled(true); busy.setVisibility(View.GONE); toast(m); }
            });
          } catch (Exception ignored) { save.setEnabled(true); busy.setVisibility(View.GONE); }
        });
  }

  /* ---------- 6. Reports, Submissions (Approve/Return/Reopen), Users CRUD, Masters, Audit ---------- */
  private void showReports() {
    mount("Menu", "Reports, Modules & Account", "menu");
    LinearLayout rCard = UiKit.card(this);
    rCard.addView(UiKit.label(this, isOffice() ? "Office & Admin Menu" : "Teacher Menu", 16, UiKit.NAVY, true));
    UiKit.gap(MainActivity.this, rCard, 10);
    rCard.addView(UiKit.primaryBtn(this, "↓ Download School Summary (Excel)", v -> downloadExcelReport("school-summary", "school-summary.xlsx", lastDashFilterQs)));
    UiKit.gap(MainActivity.this, rCard, 8);
    if (isOffice()) {
      rCard.addView(UiKit.outlineBtn(this, "↑ Import Excel Workbook (.xlsx)", v -> {
        Intent i = new Intent(Intent.ACTION_GET_CONTENT);
        i.setType("*/*");
        startActivityForResult(Intent.createChooser(i, "Select Excel File"), PICK_EXCEL);
      }));
      UiKit.gap(MainActivity.this, rCard, 8);
      rCard.addView(UiKit.outlineBtn(this, "ICT Reports & Analytics", v -> showReportCatalog()));
      UiKit.gap(MainActivity.this, rCard, 8);
      rCard.addView(UiKit.outlineBtn(this, "School Data Approvals", v -> showSubmissions()));
      UiKit.gap(MainActivity.this, rCard, 8);
    }
    if (isAdmin()) {
      rCard.addView(UiKit.outlineBtn(this, "Broadcast Alert to Teachers", v -> showBroadcastDialog()));
      UiKit.gap(MainActivity.this, rCard, 8);
      rCard.addView(UiKit.outlineBtn(this, "Manage Lab & Smart TV Components", v -> showComponents()));
      UiKit.gap(MainActivity.this, rCard, 8);
      rCard.addView(UiKit.outlineBtn(this, "Manage Users & Roles", v -> showUsers()));
      UiKit.gap(MainActivity.this, rCard, 8);
      rCard.addView(UiKit.outlineBtn(this, "Academic Year & Blocks", v -> showMasters()));
      UiKit.gap(MainActivity.this, rCard, 8);
      rCard.addView(UiKit.outlineBtn(this, "System Audit Trail", v -> showAudit()));
      UiKit.gap(MainActivity.this, rCard, 8);
    }
    rCard.addView(UiKit.outlineBtn(this, "Change Password", v -> showChangePasswordScreen()));
    UiKit.gap(MainActivity.this, rCard, 8);
    rCard.addView(UiKit.outlineBtn(this, "My Profile & Logout", v -> showProfile()));
    page.addView(rCard);
  }

  private void showSchools() {
    mount("Schools Master", "Search & Tap a school", "schools");
    LinearLayout fCard = UiKit.card(this);
    EditText searchIn = UiKit.input(this, "Search school name or UDISE+...", activeSchoolSearch, InputType.TYPE_CLASS_TEXT);
    Spinner distSpin = UiKit.spinner(this, new String[]{"All", "DNH", "DAMAN", "Diu"}, activeSchoolFilterDist);
    fCard.addView(searchIn);
    UiKit.gap(MainActivity.this, fCard, 8);
    fCard.addView(distSpin);
    page.addView(fCard);
    UiKit.gap(MainActivity.this, page, 10);

    LinearLayout listHost = UiKit.col(this);
    page.addView(listHost);
    listHost.addView(UiKit.loader(this, "Loading schools..."));

    Runnable renderSchools = () -> {
      listHost.removeAllViews();
      String q = searchIn.getText().toString().trim().toLowerCase(Locale.US);
      String d = distSpin.getSelectedItem().toString();
      activeSchoolSearch = q;
      activeSchoolFilterDist = d;
      int shown = 0;
      for (int i = 0; i < cachedSchools.length(); i++) {
        JSONObject s = cachedSchools.optJSONObject(i);
        if (s == null) continue;
        String nm = s.optString("name", "");
        String ud = s.optString("udiseCode", "");
        String ds = s.optString("district", "");
        if (!"All".equals(d) && !ds.equalsIgnoreCase(d)) continue;
        if (!q.isEmpty() && !nm.toLowerCase(Locale.US).contains(q) && !ud.toLowerCase(Locale.US).contains(q)) continue;
        shown++;
        if (shown > 100) break;
        LinearLayout item = UiKit.card(MainActivity.this);
        item.addView(UiKit.label(MainActivity.this, nm, 15, UiKit.INK, true));
        UiKit.gap(MainActivity.this, item, 4);
        item.addView(UiKit.label(MainActivity.this, "UDISE+: " + ud + " • " + ds + "/" + s.optString("block", ""), 12, UiKit.MUTED, false));
        String sid = s.optString("_id", s.optString("id", ""));
        item.setOnClickListener(v -> showSchoolData(sid));
        listHost.addView(item);
        UiKit.gap(MainActivity.this, listHost, 8);
      }
      if (shown == 0) listHost.addView(UiKit.label(MainActivity.this, "No schools match filter.", 14, UiKit.MUTED, false));
    };

    searchIn.addTextChangedListener(new android.text.TextWatcher() {
      @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
      @Override public void onTextChanged(CharSequence s, int start, int before, int count) { renderSchools.run(); }
      @Override public void afterTextChanged(android.text.Editable s) {}
    });
    distSpin.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
      @Override public void onItemSelected(AdapterView<?> p, View v, int pos, long id) { renderSchools.run(); }
      @Override public void onNothingSelected(AdapterView<?> p) {}
    });

    api.request("GET", "/schools", null, new ApiClient.Callback() {
      @Override public void onSuccess(JSONObject data) {
        JSONArray list = data.optJSONArray("schools");
        if (list == null) list = data.optJSONArray("items");
        cachedSchools = list != null ? list : new JSONArray();
        renderSchools.run();
      }
      @Override public void onError(String message) { listHost.removeAllViews(); listHost.addView(UiKit.label(MainActivity.this, "Error: " + message, 13, UiKit.RED, false)); }
    });
  }

  private void showSubmissions() {
    mount("Submissions", "Approve, Return or Reopen", "menu", () -> showReports());
    TextView loading = UiKit.label(this, "Loading submissions...", 13, UiKit.MUTED, false);
    page.addView(loading);
    api.request("GET", "/submissions", null, new ApiClient.Callback() {
      @Override public void onSuccess(JSONObject data) {
        page.removeView(loading);
        JSONArray list = data.optJSONArray("submissions");
        if (list == null) list = data.optJSONArray("items");
        if (list == null || list.length() == 0) { page.addView(UiKit.label(MainActivity.this, "No submissions.", 14, UiKit.MUTED, false)); return; }
        for (int i = 0; i < list.length(); i++) {
          JSONObject s = list.optJSONObject(i);
          if (s == null) continue;
          LinearLayout item = UiKit.card(MainActivity.this);
          String sid = UiKit.optId(s, "school", s.optString("schoolId", ""));
          String sName = UiKit.optName(s, "school", s.optString("schoolName", s.optString("udiseCode", "School")));
          item.addView(UiKit.label(MainActivity.this, sName, 15, UiKit.INK, true));
          UiKit.gap(MainActivity.this, item, 4);
          String st = s.optString("status", "Draft");
          item.addView(UiKit.label(MainActivity.this, "Status: " + st, 12, UiKit.NAVY, true));
          if (isOffice() && !sid.isEmpty()) {
            UiKit.gap(MainActivity.this, item, 8);
            LinearLayout act = UiKit.row(MainActivity.this);
            act.addView(UiKit.outlineBtn(MainActivity.this, "Approve", v -> submissionAction(sid, "approve", "")), new LinearLayout.LayoutParams(0, UiKit.d(MainActivity.this, 38), 1));
            act.addView(new View(MainActivity.this), UiKit.lp(MainActivity.this, 6, 1));
            act.addView(UiKit.outlineBtn(MainActivity.this, "Return", v -> submissionAction(sid, "return", "Please verify counts")), new LinearLayout.LayoutParams(0, UiKit.d(MainActivity.this, 38), 1));
            act.addView(new View(MainActivity.this), UiKit.lp(MainActivity.this, 6, 1));
            act.addView(UiKit.outlineBtn(MainActivity.this, "Reopen", v -> submissionAction(sid, "reopen", "")), new LinearLayout.LayoutParams(0, UiKit.d(MainActivity.this, 38), 1));
            item.addView(act);
          }
          page.addView(item);
          UiKit.gap(MainActivity.this, page, 8);
        }
      }
      @Override public void onError(String message) { page.removeView(loading); page.addView(UiKit.label(MainActivity.this, "Error: " + message, 13, UiKit.RED, false)); }
    });
  }

  private void submissionAction(String schoolId, String action, String reason) {
    try {
      JSONObject body = reason.isEmpty() ? new JSONObject() : new JSONObject().put("reason", reason);
      api.request("POST", "/submissions/school/" + schoolId + "/" + action, body, new ApiClient.Callback() {
        @Override public void onSuccess(JSONObject d) { toast("Action '" + action + "' done ✓"); showSubmissions(); }
        @Override public void onError(String m) { toast(m); }
      });
    } catch (Exception ignored) {}
  }

  private void showResultScreen(String title, String message, boolean ok) {
    mount(title, "Import Summary", "menu", () -> showReports());
    LinearLayout c = UiKit.card(this);
    c.addView(UiKit.badge(this, ok ? "SUCCESS" : "ERROR", ok ? UiKit.GREEN : UiKit.RED, ok ? Color.rgb(220, 252, 231) : Color.rgb(254, 226, 226)));
    UiKit.gap(MainActivity.this, c, 10);
    c.addView(UiKit.label(this, message, 14, UiKit.INK, false));
    page.addView(c);
  }

  private void showBroadcastDialog() {
    mount("Broadcast Alert", "Send Notice to All Teachers", "menu", () -> showReports());
    LinearLayout form = UiKit.card(this);
    EditText titleIn = UiKit.addLabeledInput(this, form, "Announcement Title", "DNH ICT Portal Notice", InputType.TYPE_CLASS_TEXT);
    EditText msgIn = UiKit.addLabeledInput(this, form, "Message for all school teachers", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_FLAG_MULTI_LINE);
    page.addView(form);
    UiKit.gap(MainActivity.this, page, 12);
    Button sendBtn = UiKit.primaryBtn(this, "Send Broadcast", null);
    sendBtn.setOnClickListener(v -> {
      String msg = msgIn.getText().toString().trim();
      if (msg.isEmpty()) { toast("Enter message"); return; }
      sendBtn.setEnabled(false); sendBtn.setText("Sending...");
      try {
        api.request("POST", "/notifications/broadcast", new JSONObject().put("title", titleIn.getText().toString().trim()).put("message", msg), new ApiClient.Callback() {
          @Override public void onSuccess(JSONObject res) { toast("Sent to " + res.optInt("sent", 0) + " teachers ✓"); showReports(); }
          @Override public void onError(String m) { sendBtn.setEnabled(true); sendBtn.setText("Send Broadcast"); toast(m); }
        });
      } catch (Exception ignored) { sendBtn.setEnabled(true); }
    });
    page.addView(sendBtn);
  }

  private void showComponents() {
    mount("Lab & Smart TV Components", "Add, Edit, Activate & Delete", "menu", () -> showReports());
    LinearLayout topRow = UiKit.row(this);
    topRow.addView(UiKit.primaryBtn(this, "+ Add Component", v -> showComponentDialog(null)), new LinearLayout.LayoutParams(0, UiKit.d(this, 44), 1));
    topRow.addView(new View(this), UiKit.lp(this, 8, 1));
    topRow.addView(UiKit.outlineBtn(this, "Seed Defaults", v -> seedDefaultComponents()), new LinearLayout.LayoutParams(0, UiKit.d(this, 44), 1));
    page.addView(topRow);
    UiKit.gap(MainActivity.this, page, 10);

    LinearLayout listHost = UiKit.col(this);
    page.addView(listHost);
    listHost.addView(UiKit.loader(this, "Loading components..."));

    api.request("GET", "/components?all=1", null, new ApiClient.Callback() {
      @Override public void onSuccess(JSONObject data) {
        listHost.removeAllViews();
        JSONArray list = data.optJSONArray("items");
        if (list == null) list = data.optJSONArray("components");
        if (list == null || list.length() == 0) {
          listHost.addView(UiKit.label(MainActivity.this, "No components yet. Tap 'Seed Defaults' or '+ Add Component'.", 14, UiKit.MUTED, false));
          return;
        }
        for (int i = 0; i < list.length(); i++) {
          JSONObject c = list.optJSONObject(i);
          if (c == null) continue;
          LinearLayout item = UiKit.card(MainActivity.this);
          boolean active = c.optBoolean("isActive", true);
          item.addView(UiKit.label(MainActivity.this, c.optString("name", "Component") + (active ? "" : " (Inactive)"), 15, active ? UiKit.INK : UiKit.MUTED, true));
          String desc = c.optString("description", "");
          if (!desc.isEmpty()) {
            UiKit.gap(MainActivity.this, item, 2);
            item.addView(UiKit.label(MainActivity.this, desc, 12, UiKit.MUTED, false));
          }
          UiKit.gap(MainActivity.this, item, 8);
          LinearLayout act = UiKit.row(MainActivity.this);
          String cid = c.optString("_id", c.optString("id", ""));
          act.addView(UiKit.outlineBtn(MainActivity.this, "Edit", v -> showComponentDialog(c)), new LinearLayout.LayoutParams(0, UiKit.d(MainActivity.this, 38), 1));
          act.addView(new View(MainActivity.this), UiKit.lp(MainActivity.this, 6, 1));
          act.addView(UiKit.outlineBtn(MainActivity.this, "Delete", v -> api.request("DELETE", "/components/" + cid, null, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject d) { toast("Deleted ✓"); showComponents(); }
            @Override public void onError(String m) { toast(m); }
          })), new LinearLayout.LayoutParams(0, UiKit.d(MainActivity.this, 38), 1));
          item.addView(act);
          listHost.addView(item);
          UiKit.gap(MainActivity.this, listHost, 8);
        }
      }
      @Override public void onError(String m) { listHost.removeAllViews(); listHost.addView(UiKit.label(MainActivity.this, "Error: " + m, 13, UiKit.RED, false)); }
    });
  }

  private void showComponentDialog(JSONObject existing) {
    mount(existing == null ? "Add Component" : "Edit Component", "ICT Lab & Smart TV Component", "menu", () -> showComponents());
    LinearLayout form = UiKit.card(this);
    EditText nameIn = UiKit.addLabeledInput(this, form, "Component Name (e.g. Smart TV)", existing != null ? existing.optString("name", "") : "", InputType.TYPE_CLASS_TEXT);
    EditText descIn = UiKit.addLabeledInput(this, form, "Description (optional)", existing != null ? existing.optString("description", "") : "", InputType.TYPE_CLASS_TEXT);
    CheckBox activeChk = new CheckBox(this);
    activeChk.setText("Active");
    activeChk.setChecked(existing == null || existing.optBoolean("isActive", true));
    form.addView(activeChk);
    page.addView(form);
    UiKit.gap(MainActivity.this, page, 12);

    Button saveBtn = UiKit.primaryBtn(this, "Save Component", null);
    saveBtn.setOnClickListener(v -> {
      saveBtn.setEnabled(false); saveBtn.setText("Saving...");
      try {
        JSONObject body = new JSONObject()
            .put("name", nameIn.getText().toString().trim())
            .put("description", descIn.getText().toString().trim())
            .put("isActive", activeChk.isChecked());
        String path = existing == null ? "/components" : "/components/" + existing.optString("_id", existing.optString("id", ""));
        api.request(existing == null ? "POST" : "PUT", path, body, new ApiClient.Callback() {
          @Override public void onSuccess(JSONObject res) { toast("Component saved ✓"); showComponents(); }
          @Override public void onError(String m) { saveBtn.setEnabled(true); saveBtn.setText("Save Component"); toast(m); }
        });
      } catch (Exception ignored) { saveBtn.setEnabled(true); }
    });
    page.addView(saveBtn);
  }

  private void seedDefaultComponents() {
    String[] defaults = {"ICT Lab", "Smart TV", "Interactive Flat Panel (IFP)", "Computer / Desktop", "Laptop / Tablet", "UPS / Power", "Internet / Wi-Fi"};
    toast("Seeding default components...");
    seedNextComponent(defaults, 0, 0);
  }

  private void seedNextComponent(String[] defaults, int idx, int okCount) {
    if (idx >= defaults.length) {
      toast("Seeded " + okCount + " components ✓");
      showComponents();
      return;
    }
    try {
      api.request("POST", "/components", new JSONObject().put("name", defaults[idx]).put("isActive", true), new ApiClient.Callback() {
        @Override public void onSuccess(JSONObject d) { seedNextComponent(defaults, idx + 1, okCount + 1); }
        @Override public void onError(String m) { seedNextComponent(defaults, idx + 1, okCount); }
      });
    } catch (Exception e) {
      seedNextComponent(defaults, idx + 1, okCount);
    }
  }

  private void showUsers() {
    mount("Users Management", "Search, Filter & CRUD", "menu", () -> showReports());
    page.addView(UiKit.primaryBtn(this, "+ Add User", v -> showUserDialog(null)));
    UiKit.gap(MainActivity.this, page, 10);

    LinearLayout fCard = UiKit.card(this);
    EditText searchIn = UiKit.input(this, "Search name or username...", activeUserSearch, InputType.TYPE_CLASS_TEXT);
    Spinner roleSpin = UiKit.spinner(this, new String[]{"All", "teacher", "operator", "viewer", "auditor", "admin"}, activeUserRole);
    fCard.addView(searchIn);
    UiKit.gap(MainActivity.this, fCard, 8);
    fCard.addView(roleSpin);
    page.addView(fCard);
    UiKit.gap(MainActivity.this, page, 10);

    LinearLayout listHost = UiKit.col(this);
    page.addView(listHost);
    listHost.addView(UiKit.loader(this, "Loading users..."));

    Runnable renderUsers = () -> {
      listHost.removeAllViews();
      String q = searchIn.getText().toString().trim().toLowerCase(Locale.US);
      String r = roleSpin.getSelectedItem().toString();
      activeUserSearch = q;
      activeUserRole = r;
      int shown = 0;
      for (int i = 0; i < cachedUsers.length(); i++) {
        JSONObject u = cachedUsers.optJSONObject(i);
        if (u == null) continue;
        String nm = u.optString("name", "");
        String un = u.optString("username", "");
        String rl = u.optString("role", "");
        if (!"All".equals(r) && !rl.equalsIgnoreCase(r)) continue;
        if (!q.isEmpty() && !nm.toLowerCase(Locale.US).contains(q) && !un.toLowerCase(Locale.US).contains(q)) continue;
        shown++;
        LinearLayout item = UiKit.card(MainActivity.this);
        item.addView(UiKit.label(MainActivity.this, nm.isEmpty() ? un : nm, 15, UiKit.INK, true));
        UiKit.gap(MainActivity.this, item, 4);
        boolean active = u.optBoolean("isActive", u.optBoolean("active", true));
        item.addView(UiKit.label(MainActivity.this, "Role: " + rl + " • @" + un + " • " + (active ? "Active" : "Disabled"), 12, UiKit.MUTED, false));
        UiKit.gap(MainActivity.this, item, 8);
        LinearLayout act = UiKit.row(MainActivity.this);
        String uid = u.optString("_id", u.optString("id", ""));
        act.addView(UiKit.outlineBtn(MainActivity.this, "Edit / Reset PW", v -> showUserDialog(u)), new LinearLayout.LayoutParams(0, UiKit.d(MainActivity.this, 38), 1));
        act.addView(new View(MainActivity.this), UiKit.lp(MainActivity.this, 6, 1));
        act.addView(UiKit.outlineBtn(MainActivity.this, "Delete", v -> api.request("DELETE", "/users/" + uid, null, new ApiClient.Callback() {
          @Override public void onSuccess(JSONObject d) { toast("User deleted ✓"); showUsers(); }
          @Override public void onError(String m) { toast(m); }
        })), new LinearLayout.LayoutParams(0, UiKit.d(MainActivity.this, 38), 1));
        item.addView(act);
        listHost.addView(item);
        UiKit.gap(MainActivity.this, listHost, 8);
      }
      if (shown == 0) listHost.addView(UiKit.label(MainActivity.this, "No users match filter.", 14, UiKit.MUTED, false));
    };

    searchIn.addTextChangedListener(new android.text.TextWatcher() {
      @Override public void beforeTextChanged(CharSequence s, int start, int count, int after) {}
      @Override public void onTextChanged(CharSequence s, int start, int before, int count) { renderUsers.run(); }
      @Override public void afterTextChanged(android.text.Editable s) {}
    });
    roleSpin.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
      @Override public void onItemSelected(AdapterView<?> p, View v, int pos, long id) { renderUsers.run(); }
      @Override public void onNothingSelected(AdapterView<?> p) {}
    });

    api.request("GET", "/users", null, new ApiClient.Callback() {
      @Override public void onSuccess(JSONObject data) {
        JSONArray list = data.optJSONArray("users");
        if (list == null) list = data.optJSONArray("items");
        cachedUsers = list != null ? list : new JSONArray();
        renderUsers.run();
      }
      @Override public void onError(String message) { listHost.removeAllViews(); listHost.addView(UiKit.label(MainActivity.this, "Error: " + message, 13, UiKit.RED, false)); }
    });
  }

  private void showUserDialog(JSONObject existing) {
    mount(existing == null ? "Create User" : "Edit User", "Portal Account & Role", "menu", () -> showUsers());
    LinearLayout form = UiKit.card(this);
    EditText nameIn = UiKit.addLabeledInput(this, form, "Full Name", existing != null ? existing.optString("name", "") : "", InputType.TYPE_CLASS_TEXT);
    EditText userIn = UiKit.addLabeledInput(this, form, "Username", existing != null ? existing.optString("username", "") : "", InputType.TYPE_CLASS_TEXT);
    Spinner roleSpin = UiKit.spinner(this, new String[]{"teacher", "operator", "viewer", "auditor", "admin"}, existing != null ? existing.optString("role", "teacher") : "teacher");
    form.addView(UiKit.label(this, "Role", 12, UiKit.MUTED, true));
    form.addView(roleSpin);
    UiKit.gap(MainActivity.this, form, 8);
    EditText phoneIn = UiKit.addLabeledInput(this, form, "Mobile (10-digit, optional)", existing != null ? existing.optString("phone", "") : "", InputType.TYPE_CLASS_PHONE);

    LinearLayout schoolBox = UiKit.col(this);
    schoolBox.addView(UiKit.label(this, "Assigned School (for Teacher)", 12, UiKit.MUTED, true));
    Spinner schoolSpin = UiKit.spinner(this, new String[]{"Loading schools..."}, null);
    schoolBox.addView(schoolSpin);
    UiKit.gap(MainActivity.this, schoolBox, 8);
    form.addView(schoolBox);

    LinearLayout opBox = UiKit.col(this);
    opBox.addView(UiKit.label(this, "District (for Operator)", 12, UiKit.MUTED, true));
    Spinner distSpin = UiKit.spinner(this, new String[]{"DNH", "DAMAN", "Diu"}, existing != null ? existing.optString("district", "DNH") : "DNH");
    opBox.addView(distSpin);
    UiKit.gap(MainActivity.this, opBox, 8);
    EditText blockIn = UiKit.addLabeledInput(this, opBox, "Block (optional for Operator)", existing != null ? existing.optString("block", "") : "", InputType.TYPE_CLASS_TEXT);
    form.addView(opBox);

    final java.util.ArrayList<String> schoolIds = new java.util.ArrayList<>();
    String existingSid = existing != null ? UiKit.optId(existing, "school", "") : "";
    api.request("GET", "/schools", null, new ApiClient.Callback() {
      @Override public void onSuccess(JSONObject d) {
        JSONArray arr = d.optJSONArray("schools");
        if (arr == null) arr = d.optJSONArray("items");
        java.util.ArrayList<String> names = new java.util.ArrayList<>();
        schoolIds.clear();
        int sel = 0;
        if (arr != null) {
          for (int i = 0; i < arr.length(); i++) {
            JSONObject s = arr.optJSONObject(i);
            if (s == null) continue;
            String id = s.optString("_id", s.optString("id", ""));
            if (id.isEmpty()) continue;
            if (id.equals(existingSid)) sel = names.size();
            names.add(s.optString("name", "School") + " (" + s.optString("udiseCode", "") + ")");
            schoolIds.add(id);
          }
        }
        if (names.isEmpty()) names.add("No schools found");
        schoolSpin.setAdapter(new ArrayAdapter<String>(MainActivity.this, android.R.layout.simple_spinner_dropdown_item, names));
        schoolSpin.setSelection(sel);
      }
      @Override public void onError(String m) {}
    });

    Runnable toggleRoleFields = () -> {
      String r = roleSpin.getSelectedItem().toString();
      schoolBox.setVisibility("teacher".equals(r) ? View.VISIBLE : View.GONE);
      opBox.setVisibility("operator".equals(r) ? View.VISIBLE : View.GONE);
    };
    toggleRoleFields.run();
    roleSpin.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
      @Override public void onItemSelected(AdapterView<?> p, View v, int pos, long id) { toggleRoleFields.run(); }
      @Override public void onNothingSelected(AdapterView<?> p) {}
    });

    EditText passIn = UiKit.addLabeledInput(this, form, existing == null ? "Password" : "New Password (optional reset)", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
    CheckBox activeChk = new CheckBox(this);
    activeChk.setText("Active Account");
    activeChk.setChecked(existing == null || existing.optBoolean("isActive", existing.optBoolean("active", true)));
    form.addView(activeChk);
    page.addView(form);
    UiKit.gap(MainActivity.this, page, 12);

    Button saveBtn = UiKit.primaryBtn(this, "Save User", null);
    saveBtn.setOnClickListener(v -> {
      saveBtn.setEnabled(false);
      saveBtn.setText("Saving...");
      try {
        String role = roleSpin.getSelectedItem().toString();
        JSONObject body = new JSONObject()
            .put("name", nameIn.getText().toString().trim())
            .put("username", userIn.getText().toString().trim())
            .put("role", role)
            .put("isActive", activeChk.isChecked());
        String ph = phoneIn.getText().toString().trim();
        if (!ph.isEmpty()) body.put("phone", ph);
        if ("teacher".equals(role)) {
          int idx = schoolSpin.getSelectedItemPosition();
          if (idx < 0 || idx >= schoolIds.size()) {
            saveBtn.setEnabled(true); saveBtn.setText("Save User");
            toast("Please select a school for teacher");
            return;
          }
          body.put("school", schoolIds.get(idx));
        } else if ("operator".equals(role)) {
          body.put("district", distSpin.getSelectedItem().toString());
          String blk = blockIn.getText().toString().trim();
          if (!blk.isEmpty()) body.put("block", blk);
        }
        String pw = passIn.getText().toString();
        if (!pw.isEmpty()) body.put("password", pw);
        String path = existing == null ? "/users" : "/users/" + existing.optString("_id", existing.optString("id", ""));
        api.request(existing == null ? "POST" : "PUT", path, body, new ApiClient.Callback() {
          @Override public void onSuccess(JSONObject res) { toast("User saved ✓"); showUsers(); }
          @Override public void onError(String m) { saveBtn.setEnabled(true); saveBtn.setText("Save User"); toast(m); }
        });
      } catch (Exception ignored) { saveBtn.setEnabled(true); }
    });
    page.addView(saveBtn);
  }

  private void showReportCatalog() {
    mount("ICT Reports", "All 11 Report Types", "menu", () -> showReports());
    String[] keys = {"school-summary", "computers", "devices", "internet", "staff", "submission-status", "not-verified", "pending-repairs", "inspections", "district-summary", "block-summary"};
    String[] names = {"School Summary", "Computers & Tablets", "Smart TV & IFP Devices", "Internet Connectivity", "ICT Staff Report", "Submission Status", "Not Verified (6 Months)", "Pending Repairs", "Inspections Report", "District Summary", "Block Summary"};
    for (int i = 0; i < keys.length; i++) {
      final String k = keys[i], nm = names[i];
      LinearLayout item = UiKit.card(this);
      item.addView(UiKit.label(this, nm, 15, UiKit.INK, true));
      UiKit.gap(MainActivity.this, item, 6);
      LinearLayout act = UiKit.row(this);
      act.addView(UiKit.outlineBtn(this, "View Summary", v -> showReportDetail(k, nm)), new LinearLayout.LayoutParams(0, UiKit.d(this, 40), 1));
      act.addView(new View(this), UiKit.lp(this, 8, 1));
      act.addView(UiKit.primaryBtn(this, "↓ Excel", v -> downloadExcelReport(k, k + ".xlsx", lastDashFilterQs)), new LinearLayout.LayoutParams(0, UiKit.d(this, 40), 0.7f));
      item.addView(act);
      page.addView(item);
      UiKit.gap(MainActivity.this, page, 8);
    }
  }

  private void showReportDetail(String key, String title) {
    mount(title, "Report Summary", "menu", () -> showReportCatalog());
    page.addView(UiKit.primaryBtn(this, "↓ Download Excel (" + key + ".xlsx)", v -> downloadExcelReport(key, key + ".xlsx", lastDashFilterQs)));
    UiKit.gap(MainActivity.this, page, 10);
    LinearLayout loading = UiKit.loader(this, "Loading " + title + "...");
    page.addView(loading);
    String qs = (lastDashFilterQs == null || lastDashFilterQs.isEmpty()) ? "" : lastDashFilterQs.replaceFirst("^&", "?");
    api.request("GET", "/reports/" + key + qs, null, new ApiClient.Callback() {
      @Override public void onSuccess(JSONObject data) {
        page.removeView(loading);
        JSONArray rows = data.optJSONArray("rows");
        if (rows == null) rows = data.optJSONArray("data");
        if (rows == null) rows = data.optJSONArray("items");
        if (rows == null) {
          LinearLayout c = UiKit.card(MainActivity.this);
          c.addView(UiKit.label(MainActivity.this, title, 15, UiKit.NAVY, true));
          UiKit.gap(MainActivity.this, c, 6);
          java.util.Iterator<String> it = data.keys();
          int count = 0;
          while (it.hasNext()) {
            String k = it.next();
            if ("_id".equals(k) || "__v".equals(k)) continue;
            Object val = data.opt(k);
            c.addView(UiKit.label(MainActivity.this, k + ": " + (val == null ? "-" : val.toString()), 13, UiKit.INK, false));
            count++;
          }
          if (count == 0) c.addView(UiKit.label(MainActivity.this, "No summary records found.", 13, UiKit.MUTED, false));
          page.addView(c);
          return;
        }
        page.addView(UiKit.label(MainActivity.this, "Records (" + rows.length() + ")", 14, UiKit.NAVY, true));
        UiKit.gap(MainActivity.this, page, 8);
        if (rows.length() == 0) {
          LinearLayout empty = UiKit.card(MainActivity.this);
          empty.addView(UiKit.label(MainActivity.this, "No records match the current filters.", 13, UiKit.MUTED, false));
          page.addView(empty);
          return;
        }
        int limit = Math.min(rows.length(), 100);
        for (int i = 0; i < limit; i++) {
          JSONObject r = rows.optJSONObject(i);
          if (r == null) continue;
          LinearLayout item = UiKit.card(MainActivity.this);
          String heading = r.optString("schoolName", r.optString("name", r.optString("block", r.optString("district", "Record #" + (i + 1)))));
          item.addView(UiKit.label(MainActivity.this, heading, 15, UiKit.INK, true));
          UiKit.gap(MainActivity.this, item, 4);
          java.util.Iterator<String> keys = r.keys();
          while (keys.hasNext()) {
            String k = keys.next();
            if ("_id".equals(k) || "__v".equals(k) || "schoolName".equals(k) || "name".equals(k)) continue;
            Object val = r.opt(k);
            if (val == null || "null".equals(val.toString()) || val.toString().isEmpty()) continue;
            String displayVal = (val instanceof JSONObject) ? UiKit.optName(r, k, val.toString()) : val.toString();
            item.addView(UiKit.label(MainActivity.this, k + ": " + displayVal, 12, UiKit.MUTED, false));
          }
          page.addView(item);
          UiKit.gap(MainActivity.this, page, 8);
        }
      }
      @Override public void onError(String message) {
        page.removeView(loading);
        toast(message);
      }
    });
  }

  private void showMasters() {
    mount("Masters", "Academic Year & Blocks CRUD", "menu", () -> showReports());
    LinearLayout c = UiKit.card(this);
    c.addView(UiKit.label(this, "Academic Year", 15, UiKit.NAVY, true));
    UiKit.gap(MainActivity.this, c, 8);
    EditText yrIn = UiKit.input(this, "e.g. 2026-27", "2026-27", InputType.TYPE_CLASS_TEXT);
    api.request("GET", "/masters/meta", null, new ApiClient.Callback() {
      @Override public void onSuccess(JSONObject m) {
        String ay = m.optString("academicYear", "");
        if (!ay.isEmpty()) yrIn.setText(ay);
      }
      @Override public void onError(String m) {}
    });
    c.addView(yrIn);
    UiKit.gap(MainActivity.this, c, 10);
    c.addView(UiKit.primaryBtn(this, "Update Academic Year", v -> {
      try {
        api.request("PUT", "/masters/academic-year", new JSONObject().put("academicYear", yrIn.getText().toString().trim()), new ApiClient.Callback() {
          @Override public void onSuccess(JSONObject d) { toast("Academic Year updated ✓"); }
          @Override public void onError(String m) { toast(m); }
        });
      } catch (Exception ignored) {}
    }));
    page.addView(c);
    UiKit.gap(MainActivity.this, page, 12);

    page.addView(UiKit.primaryBtn(this, "+ Add Block", v -> showBlockDialog(null)));
    UiKit.gap(MainActivity.this, page, 10);
    api.request("GET", "/masters/blocks", null, new ApiClient.Callback() {
      @Override public void onSuccess(JSONObject data) {
        JSONArray list = data.optJSONArray("blocks");
        if (list == null) list = data.optJSONArray("items");
        if (list == null) return;
        for (int i = 0; i < list.length(); i++) {
          JSONObject b = list.optJSONObject(i);
          if (b == null) continue;
          LinearLayout item = UiKit.card(MainActivity.this);
          item.addView(UiKit.label(MainActivity.this, b.optString("name", "Block") + " (" + b.optString("district", "") + ")", 15, UiKit.INK, true));
          UiKit.gap(MainActivity.this, item, 6);
          LinearLayout act = UiKit.row(MainActivity.this);
          String bid = b.optString("_id", b.optString("id", ""));
          act.addView(UiKit.outlineBtn(MainActivity.this, "Edit", v -> showBlockDialog(b)), new LinearLayout.LayoutParams(0, UiKit.d(MainActivity.this, 38), 1));
          act.addView(new View(MainActivity.this), UiKit.lp(MainActivity.this, 6, 1));
          act.addView(UiKit.outlineBtn(MainActivity.this, "Delete", v -> api.request("DELETE", "/masters/blocks/" + bid, null, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject d) { toast("Block deleted ✓"); showMasters(); }
            @Override public void onError(String m) { toast(m); }
          })), new LinearLayout.LayoutParams(0, UiKit.d(MainActivity.this, 38), 1));
          item.addView(act);
          page.addView(item);
          UiKit.gap(MainActivity.this, page, 8);
        }
      }
      @Override public void onError(String m) { toast(m); }
    });
  }

  private void showBlockDialog(JSONObject existing) {
    mount(existing == null ? "Add Block" : "Edit Block", "Master Block Details", "menu", () -> showMasters());
    LinearLayout form = UiKit.card(this);
    EditText nameIn = UiKit.addLabeledInput(this, form, "Block Name (e.g. SILVASSA)", existing != null ? existing.optString("name", "") : "", InputType.TYPE_CLASS_TEXT);
    Spinner distSpin = UiKit.spinner(this, new String[]{"DNH", "DAMAN", "Diu"}, existing != null ? existing.optString("district", "DNH") : "DNH");
    form.addView(UiKit.label(this, "District", 12, UiKit.MUTED, true));
    form.addView(distSpin);
    page.addView(form);
    UiKit.gap(MainActivity.this, page, 12);

    Button saveBtn = UiKit.primaryBtn(this, "Save Block", null);
    saveBtn.setOnClickListener(v -> {
      saveBtn.setEnabled(false);
      saveBtn.setText("Saving...");
      try {
        JSONObject body = new JSONObject().put("name", nameIn.getText().toString().trim()).put("district", distSpin.getSelectedItem().toString());
        String path = existing == null ? "/masters/blocks" : "/masters/blocks/" + existing.optString("_id", existing.optString("id", ""));
        api.request(existing == null ? "POST" : "PUT", path, body, new ApiClient.Callback() {
          @Override public void onSuccess(JSONObject res) { toast("Block saved ✓"); showMasters(); }
          @Override public void onError(String m) { saveBtn.setEnabled(true); saveBtn.setText("Save Block"); toast(m); }
        });
      } catch (Exception ignored) { saveBtn.setEnabled(true); }
    });
    page.addView(saveBtn);
  }

  private void showAudit() {
    mount("System Audit Trail", "Data Changes & Admin Actions", "menu", () -> showReports());
    Spinner filterSpin = UiKit.spinner(this, new String[]{"Data & Admin Changes (No Logins)", "All Activity (incl. Logins)"}, null);
    page.addView(filterSpin);
    UiKit.gap(MainActivity.this, page, 10);
    LinearLayout listHost = UiKit.col(this);
    page.addView(listHost);
    listHost.addView(UiKit.loader(this, "Loading audit trail..."));

    final JSONArray[] allLogs = {new JSONArray()};
    Runnable renderAudit = () -> {
      listHost.removeAllViews();
      boolean hideLogins = filterSpin.getSelectedItemPosition() == 0;
      int shown = 0;
      for (int i = 0; i < allLogs[0].length() && shown < 80; i++) {
        JSONObject a = allLogs[0].optJSONObject(i);
        if (a == null) continue;
        String act = a.optString("action", "event");
        if (hideLogins && (act.equalsIgnoreCase("login") || act.equalsIgnoreCase("login_failed"))) continue;
        shown++;
        LinearLayout item = UiKit.card(MainActivity.this);
        item.addView(UiKit.label(MainActivity.this, act.toUpperCase(Locale.US) + " • " + a.optString("entity", ""), 13, UiKit.NAVY, true));
        UiKit.gap(MainActivity.this, item, 2);
        String who = a.optString("userName", a.optString("actorName", a.optString("username", "")));
        String det = a.optString("detail", a.optString("summary", ""));
        item.addView(UiKit.label(MainActivity.this, (who.isEmpty() ? "" : who + " — ") + det, 12, UiKit.INK, false));
        listHost.addView(item);
        UiKit.gap(MainActivity.this, listHost, 8);
      }
      if (shown == 0) listHost.addView(UiKit.label(MainActivity.this, "No data/admin audit events yet.", 14, UiKit.MUTED, false));
    };

    filterSpin.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener() {
      @Override public void onItemSelected(AdapterView<?> p, View v, int pos, long id) { renderAudit.run(); }
      @Override public void onNothingSelected(AdapterView<?> p) {}
    });

    api.request("GET", "/audit", null, new ApiClient.Callback() {
      @Override public void onSuccess(JSONObject data) {
        JSONArray list = data.optJSONArray("logs");
        if (list == null) list = data.optJSONArray("items");
        allLogs[0] = list != null ? list : new JSONArray();
        renderAudit.run();
      }
      @Override public void onError(String message) { listHost.removeAllViews(); listHost.addView(UiKit.label(MainActivity.this, "Error: " + message, 13, UiKit.RED, false)); }
    });
  }

  private void showChangePasswordScreen() {
    mount("Change Password", "Update your password manually", "menu", () -> showReports());
    LinearLayout form = UiKit.col(this);
    UiKit.inset(this, form, 2, 2, 2, 8);
    EditText curIn = UiKit.input(this, "Current Password", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
    EditText newIn = UiKit.input(this, "New Password", "", InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
    form.addView(curIn); UiKit.gap(MainActivity.this, form, 8); form.addView(newIn);
    page.addView(form);
    page.addView(UiKit.primaryBtn(this, "Update Password", v -> {
          if (newIn.getText().toString().length() < 8) { toast("New password must be at least 8 characters"); return; }
          try {
            api.request("POST", "/auth/change-password", new JSONObject().put("currentPassword", curIn.getText().toString()).put("newPassword", newIn.getText().toString()), new ApiClient.Callback() {
              @Override public void onSuccess(JSONObject res) {
                String tok = res.optString("token", "");
                if (!tok.isEmpty()) api.saveSession(tok, res.optJSONObject("user") != null ? res.optJSONObject("user") : api.getUser());
                toast("Password changed ✓");
                showReports();
              }
              @Override public void onError(String m) { toast(m); }
            });
          } catch (Exception ignored) {}
        }));
  }

  private void checkUnreadNotifications(TextView bell) {
    long now = System.currentTimeMillis();
    if (now - lastNotifCheckMs < 15000) return;
    lastNotifCheckMs = now;
    api.request("GET", "/notifications/unread-count", null, new ApiClient.Callback() {
      @Override public void onSuccess(JSONObject d) {
        int count = d.optInt("count", d.optInt("unread", 0));
        bell.setText(count > 0 ? "🔔" + count : "🔔");
        bell.setTextColor(count > 0 ? UiKit.SAFFRON : Color.WHITE);
        if (lastUnreadCount >= 0 && count > lastUnreadCount) {
          api.request("GET", "/notifications", null, new ApiClient.Callback() {
            @Override public void onSuccess(JSONObject nd) {
              JSONArray arr = nd.optJSONArray("notifications");
              if (arr == null) arr = nd.optJSONArray("items");
              if (arr != null && arr.length() > 0) {
                JSONObject first = arr.optJSONObject(0);
                if (first != null) fireLocalNotification(first.optString("title", "DNH ICT Update"), first.optString("message", first.optString("body", "New update available")));
              }
            }
            @Override public void onError(String m) {}
          });
        }
        lastUnreadCount = count;
      }
      @Override public void onError(String m) {}
    });
  }

  private void fireLocalNotification(String title, String body) {
    try {
      android.app.NotificationManager nm = (android.app.NotificationManager) getSystemService(NOTIFICATION_SERVICE);
      if (nm == null) return;
      String chId = "dnh_ict_alerts";
      if (android.os.Build.VERSION.SDK_INT >= 26) {
        android.app.NotificationChannel ch = new android.app.NotificationChannel(chId, "ICT & Smart TV Alerts", android.app.NotificationManager.IMPORTANCE_HIGH);
        nm.createNotificationChannel(ch);
      }
      android.app.PendingIntent pi = android.app.PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), android.app.PendingIntent.FLAG_UPDATE_CURRENT | android.app.PendingIntent.FLAG_IMMUTABLE);
      android.app.Notification.Builder b = android.os.Build.VERSION.SDK_INT >= 26
          ? new android.app.Notification.Builder(this, chId)
          : new android.app.Notification.Builder(this);
      b.setSmallIcon(android.R.drawable.ic_dialog_info)
          .setContentTitle(title)
          .setContentText(body)
          .setAutoCancel(true)
          .setContentIntent(pi);
      nm.notify((int) (System.currentTimeMillis() % 10000), b.build());
    } catch (Exception ignored) {}
  }

  private void showNotifications() {
    mount("Notifications", "Admin & Teacher Alerts", "home", () -> showHome());
    page.addView(UiKit.outlineBtn(this, "Mark All as Read", v -> api.request("POST", "/notifications/read-all", new JSONObject(), new ApiClient.Callback() {
      @Override public void onSuccess(JSONObject d) { toast("All marked read ✓"); showNotifications(); }
      @Override public void onError(String m) { toast(m); }
    })));
    UiKit.gap(MainActivity.this, page, 10);
    TextView loading = UiKit.label(this, "Loading notifications...", 13, UiKit.MUTED, false);
    page.addView(loading);
    api.request("GET", "/notifications", null, new ApiClient.Callback() {
      @Override public void onSuccess(JSONObject data) {
        page.removeView(loading);
        JSONArray list = data.optJSONArray("notifications");
        if (list == null) list = data.optJSONArray("items");
        if (list == null || list.length() == 0) { page.addView(UiKit.label(MainActivity.this, "No notifications.", 14, UiKit.MUTED, false)); return; }
        for (int i = 0; i < list.length(); i++) {
          JSONObject n = list.optJSONObject(i);
          if (n == null) continue;
          LinearLayout item = UiKit.card(MainActivity.this);
          boolean read = n.optBoolean("read", false);
          item.addView(UiKit.label(MainActivity.this, (read ? "" : "● ") + n.optString("title", "Notification"), 15, read ? UiKit.MUTED : UiKit.NAVY, true));
          UiKit.gap(MainActivity.this, item, 4);
          item.addView(UiKit.label(MainActivity.this, n.optString("message", n.optString("body", "")), 13, UiKit.INK, false));
          String nid = n.optString("_id", n.optString("id", ""));
          String hint = (n.optString("type", "") + " " + n.optString("link", "") + " " + n.optString("title", "") + " " + n.optString("message", "")).toLowerCase(Locale.US);
          item.setOnClickListener(v -> {
            if (!read && !nid.isEmpty()) {
              api.request("PATCH", "/notifications/" + nid + "/read", new JSONObject(), new ApiClient.Callback() {
                @Override public void onSuccess(JSONObject d) {}
                @Override public void onError(String m) {}
              });
            }
            if (hint.contains("complaint")) showComplaints();
            else if (hint.contains("inspection") || hint.contains("repair")) showRepairs();
            else if (hint.contains("submission") || hint.contains("approved") || hint.contains("returned") || hint.contains("data")) {
              if (isOffice()) showSubmissions();
              else showSchoolData(UiKit.optId(api.getUser(), "school", "me"));
            } else showHome();
          });
          if (!read && !nid.isEmpty()) {
            UiKit.gap(MainActivity.this, item, 8);
            item.addView(UiKit.outlineBtn(MainActivity.this, "Mark Read", v -> api.request("PATCH", "/notifications/" + nid + "/read", new JSONObject(), new ApiClient.Callback() {
              @Override public void onSuccess(JSONObject d) { showNotifications(); }
              @Override public void onError(String m) { toast(m); }
            })));
          }
          page.addView(item);
          UiKit.gap(MainActivity.this, page, 10);
        }
      }
      @Override public void onError(String message) { page.removeView(loading); page.addView(UiKit.label(MainActivity.this, "Error: " + message, 13, UiKit.RED, false)); }
    });
  }

  private void showProfile() {
    JSONObject u = api.getUser();
    mount("Profile", u.optString("username", ""), "menu", () -> showReports());
    LinearLayout c = UiKit.card(this);
    c.addView(UiKit.label(this, u.optString("name", "User"), 17, UiKit.INK, true));
    UiKit.gap(MainActivity.this, c, 4);
    c.addView(UiKit.label(this, "Role: " + u.optString("role", "teacher"), 13, UiKit.MUTED, false));
    UiKit.gap(MainActivity.this, c, 16);
    Button logout = UiKit.primaryBtn(this, "Logout", v -> { api.clearSession(); showLogin(); });
    logout.setBackground(UiKit.shape(this, UiKit.RED, 10));
    c.addView(logout);
    page.addView(c);
  }

  /* ---------- CSV Export & Import ---------- */
  private void downloadExcelReport(String reportKey, String fileName, String extraQs) {
    toast("Preparing " + fileName + "...");
    api.downloadToCache("/reports/" + reportKey + "?format=xlsx" + extraQs, fileName, new ApiClient.Callback() {
      @Override public void onSuccess(JSONObject res) {
        try {
          java.io.File f = new java.io.File(res.optString("path", ""));
          Uri uri = androidx.core.content.FileProvider.getUriForFile(MainActivity.this, getPackageName() + ".provider", f);
          Intent share = new Intent(Intent.ACTION_SEND);
          share.setType("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
          share.putExtra(Intent.EXTRA_STREAM, uri);
          share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
          startActivity(Intent.createChooser(share, "Save / Share " + fileName));
        } catch (Exception e) { toast("Share failed: " + e.getMessage()); }
      }
      @Override public void onError(String m) { toast(m); }
    });
  }

  private void exportFilteredCsv() {
    try {
      StringBuilder sb = new StringBuilder("Title,Category,Status,Priority,Description\n");
      for (int i = 0; i < allComplaints.length(); i++) {
        JSONObject c = allComplaints.optJSONObject(i);
        if (c == null) continue;
        String status = c.optString("status", "Pending");
        String comp = UiKit.optName(c, "component", c.optString("componentName", ""));
        if (!"All".equals(filterStatus) && !status.equalsIgnoreCase(filterStatus)) continue;
        if (!"All".equals(filterCategory) && !comp.equalsIgnoreCase(filterCategory)) continue;
        sb.append(csvCell(c.optString("title", ""))).append(",")
            .append(csvCell(comp)).append(",")
            .append(csvCell(status)).append(",")
            .append(csvCell(c.optString("priority", "Medium"))).append(",")
            .append(csvCell(c.optString("description", ""))).append("\n");
      }
      java.io.File out = new java.io.File(getCacheDir(), "dnh_complaints_export.csv");
      try (java.io.FileWriter fw = new java.io.FileWriter(out)) { fw.write(sb.toString()); }
      Uri uri = androidx.core.content.FileProvider.getUriForFile(this, getPackageName() + ".provider", out);
      Intent share = new Intent(Intent.ACTION_SEND);
      share.setType("text/csv");
      share.putExtra(Intent.EXTRA_STREAM, uri);
      share.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
      startActivity(Intent.createChooser(share, "Export Filtered CSV"));
    } catch (Exception e) { toast("Export failed: " + e.getMessage()); }
  }

  private String csvCell(String s) { return "\"" + (s == null ? "" : s.replace("\"", "\"\"")) + "\""; }

  private void importCsvUri(Uri uri) {
    try (java.io.BufferedReader br = new java.io.BufferedReader(new java.io.InputStreamReader(getContentResolver().openInputStream(uri)))) {
      br.readLine();
      int count = 0;
      String line;
      while ((line = br.readLine()) != null) {
        if (line.trim().isEmpty()) continue;
        String[] cols = line.split(",(?=(?:[^\"]*\"[^\"]*\")*[^\"]*$)", -1);
        if (cols.length >= 2) {
          String title = cols[0].replaceAll("^\"|\"$", "").trim();
          String comp = cols[1].replaceAll("^\"|\"$", "").trim();
          String prio = cols.length > 3 ? cols[3].replaceAll("^\"|\"$", "").trim() : "Medium";
          String desc = cols.length > 4 ? cols[4].replaceAll("^\"|\"$", "").trim() : "";
          if (!title.isEmpty()) {
            JSONObject fields = new JSONObject().put("component", comp.isEmpty() ? "ICT Lab" : comp).put("title", title).put("priority", prio.isEmpty() ? "Medium" : prio).put("description", desc);
            api.uploadMultipart("POST", "/complaints", fields, null, null, new ApiClient.Callback() {
              @Override public void onSuccess(JSONObject d) {}
              @Override public void onError(String m) {}
            });
            count++;
          }
        }
      }
      toast("Imported " + count + " rows ✓");
      showComplaints();
    } catch (Exception e) { toast("Import failed: " + e.getMessage()); }
  }
}
