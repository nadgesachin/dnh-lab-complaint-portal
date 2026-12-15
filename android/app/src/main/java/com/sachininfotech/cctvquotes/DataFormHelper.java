package com.sachininfotech.cctvquotes;

import android.content.Context;
import android.text.InputType;
import android.view.View;
import android.widget.*;
import org.json.JSONArray;
import org.json.JSONObject;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.Locale;

/**
 * Full 7-section Sheet-Equivalent ICT Lab & Smart TV Data Form with dynamic rows,
 * exact dropdowns, validation error mapping, and offline sync fallback.
 */
public class DataFormHelper {
  public interface Host {
    void onSaved(String msg);
    void onError(String msg);
  }

  public static void render(Context ctx, LinearLayout page, ApiClient api, String schoolId, JSONObject existing, Host host) {
    JSONObject data = existing != null ? existing.optJSONObject("data") : null;
    if (data == null) data = new JSONObject();
    JSONObject school = data.optJSONObject("school") != null ? data.optJSONObject("school") : new JSONObject();
    JSONObject lab = data.optJSONObject("lab") != null ? data.optJSONObject("lab") : new JSONObject();
    JSONObject comp = data.optJSONObject("computers") != null ? data.optJSONObject("computers") : new JSONObject();
    JSONObject net = data.optJSONObject("internet") != null ? data.optJSONObject("internet") : new JSONObject();
    JSONObject st = data.optJSONObject("staff") != null ? data.optJSONObject("staff") : new JSONObject();
    JSONObject decl = data.optJSONObject("declaration") != null ? data.optJSONObject("declaration") : new JSONObject();
    String today = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());

    // Validation banner
    TextView errBox = UiKit.label(ctx, "", 12, UiKit.RED, false);
    errBox.setVisibility(View.GONE);
    errBox.setBackground(UiKit.stroke(ctx, android.graphics.Color.rgb(254, 226, 226), UiKit.RED, 10));
    UiKit.inset(ctx, errBox, 12, 10, 12, 10);
    page.addView(errBox);

    // A. School Info
    LinearLayout secA = UiKit.card(ctx);
    secA.addView(UiKit.label(ctx, "A. School Master Info", 15, UiKit.NAVY, true));
    UiKit.gap(ctx, secA, 8);
    EditText udiseIn = UiKit.addLabeledInput(ctx, secA, "UDISE+ Code (11 digits)", school.optString("udiseCode", ""), InputType.TYPE_CLASS_NUMBER);
    Spinner distSpin = UiKit.spinner(ctx, new String[]{"DNH", "DAMAN", "Diu"}, school.optString("district", "DNH"));
    Spinner blkSpin = UiKit.spinner(ctx, new String[]{"SILVASSA", "KHANVEL", "DAMAN", "DIU"}, school.optString("block", "SILVASSA"));
    Spinner catSpin = UiKit.spinner(ctx, new String[]{"Primary", "Primary with Upper Primary", "Upper Primary only", "Upper Pr. and Secondary", "Pr. Up Pr. and Secondary Only", "Secondary Only", "Secondary with Higher Secondary"}, school.optString("category", "Primary with Upper Primary"));
    secA.addView(UiKit.label(ctx, "District", 12, UiKit.MUTED, true)); secA.addView(distSpin); UiKit.gap(ctx, secA, 6);
    secA.addView(UiKit.label(ctx, "Block", 12, UiKit.MUTED, true)); secA.addView(blkSpin); UiKit.gap(ctx, secA, 6);
    secA.addView(UiKit.label(ctx, "School Category", 12, UiKit.MUTED, true)); secA.addView(catSpin); UiKit.gap(ctx, secA, 6);
    EditText headIn = UiKit.addLabeledInput(ctx, secA, "Head of School Name", school.optString("headName", ""), InputType.TYPE_CLASS_TEXT);
    EditText mobIn = UiKit.addLabeledInput(ctx, secA, "Head Mobile (10 digits)", school.optString("mobile", ""), InputType.TYPE_CLASS_PHONE);
    EditText mailIn = UiKit.addLabeledInput(ctx, secA, "Official Email", school.optString("email", ""), InputType.TYPE_TEXT_VARIATION_EMAIL_ADDRESS);
    page.addView(secA);
    UiKit.gap(ctx, page, 10);

    // B. ICT Lab
    LinearLayout secB = UiKit.card(ctx);
    secB.addView(UiKit.label(ctx, "B. ICT Lab Details", 15, UiKit.NAVY, true));
    UiKit.gap(ctx, secB, 8);
    Spinner labAvail = UiKit.spinner(ctx, new String[]{"Yes", "No"}, lab.optString("available", "Yes"));
    Spinner schemeSpin = UiKit.spinner(ctx, new String[]{"Under Samagra Shiksha", "Department of Education", "District Panchayat", "NGO"}, lab.optString("scheme", "Under Samagra Shiksha"));
    Spinner labStatus = UiKit.spinner(ctx, new String[]{"Functional", "Establishment in Progress", "NA"}, lab.optString("status", "Functional"));
    Spinner appYrSpin = UiKit.spinner(ctx, new String[]{"2024-2025", "2025-2026", "2023-2024", "2022-2023", "2021-2022", "2020-2021", "2018-2019", "2016-2017", "2005-2018", "0"}, lab.optString("approvalYear", "2024-2025"));
    Spinner roomAvail = UiKit.spinner(ctx, new String[]{"Yes", "No"}, lab.optString("roomAvailable", "Yes"));
    Spinner elecSpin = UiKit.spinner(ctx, new String[]{"Available", "Not Available", "Intermittent"}, lab.optString("electricity", "Available"));
    secB.addView(UiKit.label(ctx, "ICT Lab Available", 12, UiKit.MUTED, true)); secB.addView(labAvail); UiKit.gap(ctx, secB, 6);
    secB.addView(UiKit.label(ctx, "Scheme", 12, UiKit.MUTED, true)); secB.addView(schemeSpin); UiKit.gap(ctx, secB, 6);
    secB.addView(UiKit.label(ctx, "ICT Lab Status", 12, UiKit.MUTED, true)); secB.addView(labStatus); UiKit.gap(ctx, secB, 6);
    secB.addView(UiKit.label(ctx, "Year of Approval", 12, UiKit.MUTED, true)); secB.addView(appYrSpin); UiKit.gap(ctx, secB, 6);
    EditText estYrIn = UiKit.addLabeledInput(ctx, secB, "Year of Establishment (YYYY)", lab.optString("establishmentYear", "2024"), InputType.TYPE_CLASS_NUMBER);
    secB.addView(UiKit.label(ctx, "Lab Room Available", 12, UiKit.MUTED, true)); secB.addView(roomAvail); UiKit.gap(ctx, secB, 6);
    EditText upsIn = UiKit.addLabeledInput(ctx, secB, "Power Backup (UPS Count)", String.valueOf(lab.optInt("upsCount", 0)), InputType.TYPE_CLASS_NUMBER);
    secB.addView(UiKit.label(ctx, "Electricity", 12, UiKit.MUTED, true)); secB.addView(elecSpin); UiKit.gap(ctx, secB, 6);
    EditText labVerDate = UiKit.addLabeledInput(ctx, secB, "Lab Verification Date (YYYY-MM-DD)", lab.optString("verificationDate", today), InputType.TYPE_CLASS_TEXT);
    page.addView(secB);
    UiKit.gap(ctx, page, 10);

    // C. Computers, Tablets & Laptops
    LinearLayout secC = UiKit.card(ctx);
    secC.addView(UiKit.label(ctx, "C. Computers, Tablets & Laptops", 15, UiKit.NAVY, true));
    UiKit.gap(ctx, secC, 8);
    EditText cTot = UiKit.addLabeledInput(ctx, secC, "Total Computers", String.valueOf(comp.optInt("total", 0)), InputType.TYPE_CLASS_NUMBER);
    EditText cWork = UiKit.addLabeledInput(ctx, secC, "Working Computers", String.valueOf(comp.optInt("working", 0)), InputType.TYPE_CLASS_NUMBER);
    EditText cNot = UiKit.addLabeledInput(ctx, secC, "Not Working Computers", String.valueOf(comp.optInt("notWorking", 0)), InputType.TYPE_CLASS_NUMBER);
    EditText cRep = UiKit.addLabeledInput(ctx, secC, "Under Repair Computers", String.valueOf(comp.optInt("underRepair", 0)), InputType.TYPE_CLASS_NUMBER);
    EditText cUnu = UiKit.addLabeledInput(ctx, secC, "Unused / Stored Computers", String.valueOf(comp.optInt("unused", 0)), InputType.TYPE_CLASS_NUMBER);
    EditText tTot = UiKit.addLabeledInput(ctx, secC, "Total Tablets", String.valueOf(comp.optInt("tablet", 0)), InputType.TYPE_CLASS_NUMBER);
    EditText tWork = UiKit.addLabeledInput(ctx, secC, "Working Tablets", String.valueOf(comp.optInt("tabletWorking", 0)), InputType.TYPE_CLASS_NUMBER);
    EditText lTot = UiKit.addLabeledInput(ctx, secC, "Total Laptops", String.valueOf(comp.optInt("laptop", 0)), InputType.TYPE_CLASS_NUMBER);
    EditText lWork = UiKit.addLabeledInput(ctx, secC, "Working Laptops", String.valueOf(comp.optInt("laptopWorking", 0)), InputType.TYPE_CLASS_NUMBER);
    page.addView(secC);
    UiKit.gap(ctx, page, 10);

    // D. Smart TV & IFP (Multiple Rows)
    LinearLayout secD = UiKit.card(ctx);
    secD.addView(UiKit.label(ctx, "D. Smart TV & Interactive Flat Panel (IFP)", 15, UiKit.NAVY, true));
    UiKit.gap(ctx, secD, 6);
    LinearLayout devList = UiKit.col(ctx);
    secD.addView(devList);
    ArrayList<View[]> devRows = new ArrayList<>();
    Runnable addDevRow = () -> {};
    JSONArray existingDevs = data.optJSONArray("devices");
    if (existingDevs == null || existingDevs.length() == 0) {
      addDeviceRow(ctx, devList, devRows, new JSONObject(), today);
    } else {
      for (int i = 0; i < existingDevs.length(); i++) addDeviceRow(ctx, devList, devRows, existingDevs.optJSONObject(i), today);
    }
    secD.addView(UiKit.outlineBtn(ctx, "+ Add Smart TV / IFP Row", v -> addDeviceRow(ctx, devList, devRows, new JSONObject(), today)));
    page.addView(secD);
    UiKit.gap(ctx, page, 10);

    // E. Internet Connections (Multiple Rows)
    LinearLayout secE = UiKit.card(ctx);
    secE.addView(UiKit.label(ctx, "E. Internet Connections", 15, UiKit.NAVY, true));
    UiKit.gap(ctx, secE, 6);
    Spinner netAvail = UiKit.spinner(ctx, new String[]{"Yes", "No"}, net.optString("available", "Yes"));
    Spinner wifiSpin = UiKit.spinner(ctx, new String[]{"Yes", "No"}, net.optString("wifi", "Yes"));
    secE.addView(UiKit.label(ctx, "Internet Available", 12, UiKit.MUTED, true)); secE.addView(netAvail); UiKit.gap(ctx, secE, 6);
    secE.addView(UiKit.label(ctx, "Wi-Fi Available", 12, UiKit.MUTED, true)); secE.addView(wifiSpin); UiKit.gap(ctx, secE, 6);
    LinearLayout netList = UiKit.col(ctx);
    secE.addView(netList);
    ArrayList<View[]> netRows = new ArrayList<>();
    JSONArray existingNets = net.optJSONArray("connections");
    if (existingNets == null || existingNets.length() == 0) addNetRow(ctx, netList, netRows, new JSONObject());
    else for (int i = 0; i < existingNets.length(); i++) addNetRow(ctx, netList, netRows, existingNets.optJSONObject(i));
    secE.addView(UiKit.outlineBtn(ctx, "+ Add Connection Row", v -> addNetRow(ctx, netList, netRows, new JSONObject())));
    page.addView(secE);
    UiKit.gap(ctx, page, 10);

    // F. Staff Details (Multiple Rows)
    LinearLayout secF = UiKit.card(ctx);
    secF.addView(UiKit.label(ctx, "F. ICT Staff Details", 15, UiKit.NAVY, true));
    UiKit.gap(ctx, secF, 6);
    LinearLayout staffList = UiKit.col(ctx);
    secF.addView(staffList);
    ArrayList<View[]> staffRows = new ArrayList<>();
    JSONArray existingStaff = st.optJSONArray("members");
    if (existingStaff == null || existingStaff.length() == 0) addStaffRow(ctx, staffList, staffRows, new JSONObject());
    else for (int i = 0; i < existingStaff.length(); i++) addStaffRow(ctx, staffList, staffRows, existingStaff.optJSONObject(i));
    secF.addView(UiKit.outlineBtn(ctx, "+ Add Staff Row", v -> addStaffRow(ctx, staffList, staffRows, new JSONObject())));
    page.addView(secF);
    UiKit.gap(ctx, page, 10);

    // G. Declaration & Save / Submit
    LinearLayout secG = UiKit.card(ctx);
    secG.addView(UiKit.label(ctx, "G. Declaration & Submission", 15, UiKit.NAVY, true));
    UiKit.gap(ctx, secG, 6);
    EditText declName = UiKit.addLabeledInput(ctx, secG, "Verified By Name", decl.optString("name", school.optString("headName", "")), InputType.TYPE_CLASS_TEXT);
    EditText declDesig = UiKit.addLabeledInput(ctx, secG, "Designation (e.g. Principal / HM)", decl.optString("designation", "Head of School"), InputType.TYPE_CLASS_TEXT);
    CheckBox declCheck = new CheckBox(ctx);
    declCheck.setText("I confirm all ICT Lab & Smart TV counts are physically verified.");
    declCheck.setChecked(true);
    secG.addView(declCheck);
    page.addView(secG);
    UiKit.gap(ctx, page, 12);

    View.OnClickListener saveAction = v -> {
      boolean isSubmit = v.getTag() != null && "submit".equals(v.getTag());
      try {
        int ct = UiKit.parseInt(cTot), cw = UiKit.parseInt(cWork), cn = UiKit.parseInt(cNot), cr = UiKit.parseInt(cRep), cu = UiKit.parseInt(cUnu);
        if (cw + cn + cr + cu != ct) {
          errBox.setText("Computer counts mismatch: Working (" + cw + ") + Not Working (" + cn + ") + Repair (" + cr + ") + Unused (" + cu + ") must equal Total (" + ct + ").");
          errBox.setVisibility(View.VISIBLE);
          return;
        }
        errBox.setVisibility(View.GONE);

        JSONObject payload = new JSONObject();
        payload.put("school", new JSONObject()
            .put("udiseCode", udiseIn.getText().toString().trim())
            .put("district", distSpin.getSelectedItem().toString())
            .put("block", blkSpin.getSelectedItem().toString())
            .put("category", catSpin.getSelectedItem().toString())
            .put("management", "Department of Education")
            .put("headName", headIn.getText().toString().trim())
            .put("mobile", mobIn.getText().toString().trim())
            .put("email", mailIn.getText().toString().trim()));
        payload.put("lab", new JSONObject()
            .put("available", labAvail.getSelectedItem().toString())
            .put("scheme", schemeSpin.getSelectedItem().toString())
            .put("status", labStatus.getSelectedItem().toString())
            .put("approvalYear", appYrSpin.getSelectedItem().toString())
            .put("establishmentYear", estYrIn.getText().toString().trim())
            .put("roomAvailable", roomAvail.getSelectedItem().toString())
            .put("upsCount", UiKit.parseInt(upsIn))
            .put("electricity", elecSpin.getSelectedItem().toString())
            .put("verificationDate", labVerDate.getText().toString().trim()));
        payload.put("computers", new JSONObject()
            .put("total", ct).put("working", cw).put("notWorking", cn)
            .put("tablet", UiKit.parseInt(tTot)).put("tabletWorking", UiKit.parseInt(tWork))
            .put("tabletNotWorking", Math.max(0, UiKit.parseInt(tTot) - UiKit.parseInt(tWork)))
            .put("laptop", UiKit.parseInt(lTot)).put("laptopWorking", UiKit.parseInt(lWork))
            .put("laptopNotWorking", Math.max(0, UiKit.parseInt(lTot) - UiKit.parseInt(lWork)))
            .put("underRepair", cr).put("unused", cu));

        JSONArray devs = new JSONArray();
        for (View[] r : devRows) {
          if (((View) r[7]).getVisibility() == View.GONE) continue;
          int dt = UiKit.parseInt((EditText) r[1]);
          int dw = UiKit.parseInt((EditText) r[2]);
          if (dt > 0) {
            devs.put(new JSONObject()
                .put("category", ((Spinner) r[0]).getSelectedItem().toString())
                .put("totalInstalled", dt).put("working", dw).put("notWorking", Math.max(0, dt - dw))
                .put("underRepair", 0)
                .put("make", ((EditText) r[3]).getText().toString().trim())
                .put("model", ((EditText) r[4]).getText().toString().trim())
                .put("installationYear", ((EditText) r[5]).getText().toString().trim())
                .put("warrantyEnd", ((EditText) r[6]).getText().toString().trim())
                .put("verificationDate", labVerDate.getText().toString().trim()));
          }
        }
        payload.put("devices", devs);

        JSONArray conns = new JSONArray();
        for (View[] r : netRows) {
          conns.put(new JSONObject()
              .put("type", ((Spinner) r[0]).getSelectedItem().toString())
              .put("provider", ((Spinner) r[1]).getSelectedItem().toString())
              .put("status", ((Spinner) r[2]).getSelectedItem().toString())
              .put("count", UiKit.parseInt((EditText) r[3]))
              .put("speedMbps", UiKit.parseInt((EditText) r[4])));
        }
        payload.put("internet", new JSONObject()
            .put("available", netAvail.getSelectedItem().toString())
            .put("wifi", wifiSpin.getSelectedItem().toString())
            .put("verifiedDate", labVerDate.getText().toString().trim())
            .put("connections", conns));

        JSONArray members = new JSONArray();
        for (View[] r : staffRows) {
          String nm = ((EditText) r[0]).getText().toString().trim();
          if (!nm.isEmpty()) {
            members.put(new JSONObject()
                .put("name", nm)
                .put("role", ((Spinner) r[1]).getSelectedItem().toString())
                .put("engagementType", ((Spinner) r[2]).getSelectedItem().toString())
                .put("employmentStatus", "In Position")
                .put("mobile", ((EditText) r[3]).getText().toString().trim()));
          }
        }
        payload.put("staff", new JSONObject().put("verifiedDate", labVerDate.getText().toString().trim()).put("members", members));
        payload.put("declaration", new JSONObject().put("name", declName.getText().toString().trim()).put("designation", declDesig.getText().toString().trim()).put("accepted", declCheck.isChecked()));

        String sid = (schoolId == null || schoolId.isEmpty()) ? "me" : schoolId;
        String path = isSubmit ? "/submissions/school/" + sid + "/submit" : "/submissions/school/" + sid;
        String method = isSubmit ? "POST" : "PUT";
        JSONObject reqBody = new JSONObject().put("data", payload);

        api.request(method, path, reqBody, new ApiClient.Callback() {
          @Override public void onSuccess(JSONObject res) {
            errBox.setVisibility(View.GONE);
            host.onSaved(isSubmit ? "Submitted for Verification ✓" : "Draft Saved ✓");
          }
          @Override public void onError(String message) {
            if (message.toLowerCase(Locale.US).contains("network") || message.toLowerCase(Locale.US).contains("connect")) {
              api.enqueueOffline(method, path, reqBody);
              host.onSaved("Offline: Queued for Auto-Sync ✓");
            } else {
              errBox.setText(message);
              errBox.setVisibility(View.VISIBLE);
              host.onError(message);
            }
          }
        });
      } catch (Exception e) {
        host.onError("Invalid form data");
      }
    };

    Button draftBtn = UiKit.outlineBtn(ctx, "Save Draft", saveAction);
    draftBtn.setTag("draft");
    Button subBtn = UiKit.primaryBtn(ctx, "Submit for Verification", saveAction);
    subBtn.setTag("submit");
    LinearLayout btnRow = UiKit.row(ctx);
    btnRow.addView(draftBtn, new LinearLayout.LayoutParams(0, UiKit.d(ctx, 48), 1));
    btnRow.addView(new View(ctx), UiKit.lp(ctx, 10, 1));
    btnRow.addView(subBtn, new LinearLayout.LayoutParams(0, UiKit.d(ctx, 48), 1));
    page.addView(btnRow);
  }

  private static void addDeviceRow(Context ctx, LinearLayout host, ArrayList<View[]> rows, JSONObject d, String today) {
    LinearLayout box = UiKit.col(ctx);
    box.setBackground(UiKit.stroke(ctx, UiKit.BG, UiKit.BORDER, 10));
    UiKit.inset(ctx, box, 10, 10, 10, 10);
    Spinner cat = UiKit.spinner(ctx, new String[]{"Smart TV", "Interactive Flat Panel"}, d != null ? d.optString("category", "Smart TV") : "Smart TV");
    box.addView(UiKit.label(ctx, "Device Category", 12, UiKit.MUTED, true));
    box.addView(cat); UiKit.gap(ctx, box, 6);
    EditText tot = UiKit.addLabeledInput(ctx, box, "Total Installed", d != null ? String.valueOf(d.optInt("totalInstalled", 0)) : "0", InputType.TYPE_CLASS_NUMBER);
    EditText wrk = UiKit.addLabeledInput(ctx, box, "Working", d != null ? String.valueOf(d.optInt("working", 0)) : "0", InputType.TYPE_CLASS_NUMBER);
    EditText make = UiKit.addLabeledInput(ctx, box, "Make / Brand", d != null ? d.optString("make", "") : "", InputType.TYPE_CLASS_TEXT);
    EditText model = UiKit.addLabeledInput(ctx, box, "Model", d != null ? d.optString("model", "") : "", InputType.TYPE_CLASS_TEXT);
    EditText instYr = UiKit.addLabeledInput(ctx, box, "Installation Year (YYYY)", d != null ? d.optString("installationYear", "") : "", InputType.TYPE_CLASS_NUMBER);
    EditText warEnd = UiKit.addLabeledInput(ctx, box, "Warranty End (YYYY-MM-DD)", d != null ? d.optString("warrantyEnd", "") : "", InputType.TYPE_CLASS_TEXT);
    Button rem = UiKit.outlineBtn(ctx, "Remove Row", v -> { box.setVisibility(View.GONE); });
    box.addView(rem);
    View[] entry = new View[]{cat, tot, wrk, make, model, instYr, warEnd, box};
    rows.add(entry);
    host.addView(box);
    UiKit.gap(ctx, host, 8);
  }

  private static void addNetRow(Context ctx, LinearLayout host, ArrayList<View[]> rows, JSONObject n) {
    LinearLayout box = UiKit.col(ctx);
    box.setBackground(UiKit.stroke(ctx, UiKit.BG, UiKit.BORDER, 10));
    UiKit.inset(ctx, box, 10, 10, 10, 10);
    Spinner type = UiKit.spinner(ctx, new String[]{"1-Broadband/Leased Line", "2-USB Modem/dongle/Portable Hotspot", "3-Telephone line with modem", "4-Mobile phone Internet", "5-Any Other type of connection"}, n != null ? n.optString("type", "1-Broadband/Leased Line") : "1-Broadband/Leased Line");
    Spinner isp = UiKit.spinner(ctx, new String[]{"BSNL", "Jio", "Airtel", "Other", "Not Known"}, n != null ? n.optString("provider", "BSNL") : "BSNL");
    Spinner st = UiKit.spinner(ctx, new String[]{"Working", "Not Working", "Intermittent", "Temporarily Disconnected"}, n != null ? n.optString("status", "Working") : "Working");
    box.addView(UiKit.label(ctx, "Connection Type", 12, UiKit.MUTED, true)); box.addView(type); UiKit.gap(ctx, box, 6);
    box.addView(UiKit.label(ctx, "Internet Service Provider (ISP)", 12, UiKit.MUTED, true)); box.addView(isp); UiKit.gap(ctx, box, 6);
    box.addView(UiKit.label(ctx, "Connection Status", 12, UiKit.MUTED, true)); box.addView(st); UiKit.gap(ctx, box, 6);
    EditText cnt = UiKit.addLabeledInput(ctx, box, "No. of Connections", n != null ? String.valueOf(n.optInt("count", 1)) : "1", InputType.TYPE_CLASS_NUMBER);
    EditText spd = UiKit.addLabeledInput(ctx, box, "Plan Speed (Mbps)", n != null ? String.valueOf(n.optInt("speedMbps", 50)) : "50", InputType.TYPE_CLASS_NUMBER);
    rows.add(new View[]{type, isp, st, cnt, spd});
    host.addView(box);
    UiKit.gap(ctx, host, 8);
  }

  private static void addStaffRow(Context ctx, LinearLayout host, ArrayList<View[]> rows, JSONObject s) {
    LinearLayout box = UiKit.col(ctx);
    box.setBackground(UiKit.stroke(ctx, UiKit.BG, UiKit.BORDER, 10));
    UiKit.inset(ctx, box, 10, 10, 10, 10);
    EditText name = UiKit.addLabeledInput(ctx, box, "Instructor / Teacher Name", s != null ? s.optString("name", "") : "", InputType.TYPE_CLASS_TEXT);
    Spinner role = UiKit.spinner(ctx, new String[]{"ICT Instructor Samagra Shiksha", "Computer Instructor Outsource", "Part Time Computer Instructor", "Computer Teacher"}, s != null ? s.optString("role", "ICT Instructor Samagra Shiksha") : "ICT Instructor Samagra Shiksha");
    Spinner eng = UiKit.spinner(ctx, new String[]{"Contractual", "Guest faculty / Part Time", "Regular"}, s != null ? s.optString("engagementType", "Contractual") : "Contractual");
    box.addView(UiKit.label(ctx, "Role / Designation", 12, UiKit.MUTED, true)); box.addView(role); UiKit.gap(ctx, box, 6);
    box.addView(UiKit.label(ctx, "Engagement Type", 12, UiKit.MUTED, true)); box.addView(eng); UiKit.gap(ctx, box, 6);
    EditText mob = UiKit.addLabeledInput(ctx, box, "Official Mobile Number", s != null ? s.optString("mobile", "") : "", InputType.TYPE_CLASS_PHONE);
    rows.add(new View[]{name, role, eng, mob});
    host.addView(box);
    UiKit.gap(ctx, host, 8);
  }
}
