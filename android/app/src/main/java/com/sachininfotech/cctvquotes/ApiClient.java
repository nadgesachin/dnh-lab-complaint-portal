package com.sachininfotech.cctvquotes;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Lightweight native HTTP client with JWT session, multipart upload, and offline sync queue.
 */
public class ApiClient {
  public static final String DEFAULT_BASE_URL = "https://dnh-lab-complaints-api.onrender.com/api";
  private static final String PREF = "dnh_ict_prefs";
  private final Context ctx;
  private final ExecutorService pool = Executors.newCachedThreadPool();
  private final Handler main = new Handler(Looper.getMainLooper());

  public interface Callback {
    void onSuccess(JSONObject data);
    void onError(String message);
  }

  public interface BitmapCallback {
    void onLoaded(android.graphics.Bitmap bmp);
  }

  public void loadBitmap(String path, BitmapCallback cb) {
    pool.execute(() -> {
      HttpURLConnection conn = null;
      try {
        URL url = new URL(getBaseUrl() + path);
        conn = (HttpURLConnection) url.openConnection();
        conn.setRequestMethod("GET");
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(20000);
        String token = getToken();
        if (!token.isEmpty()) conn.setRequestProperty("Authorization", "Bearer " + token);
        if (conn.getResponseCode() == 200) {
          try (InputStream is = conn.getInputStream()) {
            android.graphics.Bitmap bmp = android.graphics.BitmapFactory.decodeStream(is);
            if (bmp != null) main.post(() -> cb.onLoaded(bmp));
          }
        }
      } catch (Exception ignored) {
      } finally {
        if (conn != null) conn.disconnect();
      }
    });
  }

  public ApiClient(Context ctx) {
    this.ctx = ctx.getApplicationContext();
  }

  private SharedPreferences prefs() {
    return ctx.getSharedPreferences(PREF, Context.MODE_PRIVATE);
  }

  public String getBaseUrl() {
    return prefs().getString("base_url", DEFAULT_BASE_URL);
  }

  public void setBaseUrl(String url) {
    String clean = url == null ? DEFAULT_BASE_URL : url.trim().replaceAll("/+$", "");
    if (clean.isEmpty()) clean = DEFAULT_BASE_URL;
    prefs().edit().putString("base_url", clean).apply();
  }

  public String getToken() { return prefs().getString("token", ""); }

  public JSONObject getUser() {
    try { return new JSONObject(prefs().getString("user", "{}")); }
    catch (Exception e) { return new JSONObject(); }
  }

  public void saveSession(String token, JSONObject user) {
    prefs().edit()
        .putString("token", token == null ? "" : token)
        .putString("user", user == null ? "{}" : user.toString())
        .apply();
  }

  public void clearSession() {
    prefs().edit().remove("token").remove("user").apply();
  }

  /* ---------- Offline Sync Queue ---------- */
  public JSONArray getOfflineQueue() {
    try { return new JSONArray(prefs().getString("offline_queue", "[]")); }
    catch (Exception e) { return new JSONArray(); }
  }

  public void enqueueOffline(String method, String path, JSONObject body) {
    try {
      JSONArray q = getOfflineQueue();
      q.put(new JSONObject().put("method", method).put("path", path).put("body", body == null ? new JSONObject() : body));
      prefs().edit().putString("offline_queue", q.toString()).apply();
    } catch (Exception ignored) {}
  }

  public void clearOfflineQueue() {
    prefs().edit().putString("offline_queue", "[]").apply();
  }

  public void syncOfflineQueue(Callback cb) {
    JSONArray q = getOfflineQueue();
    if (q.length() == 0) { cb.onSuccess(new JSONObject()); return; }
    syncNext(q, 0, new JSONArray(), cb);
  }

  private void syncNext(JSONArray q, int idx, JSONArray remaining, Callback cb) {
    if (idx >= q.length()) {
      prefs().edit().putString("offline_queue", remaining.toString()).apply();
      try {
        cb.onSuccess(new JSONObject().put("remaining", remaining.length()));
      } catch (Exception e) { cb.onSuccess(new JSONObject()); }
      return;
    }
    JSONObject item = q.optJSONObject(idx);
    if (item == null) { syncNext(q, idx + 1, remaining, cb); return; }
    int retries = item.optInt("retries", 0);
    request(item.optString("method", "POST"), item.optString("path", "/"), item.optJSONObject("body"), new Callback() {
      @Override public void onSuccess(JSONObject data) { syncNext(q, idx + 1, remaining, cb); }
      @Override public void onError(String message) {
        if (retries < 3) {
          try { item.put("retries", retries + 1); } catch (Exception ignored) {}
          remaining.put(item);
        }
        syncNext(q, idx + 1, remaining, cb);
      }
    });
  }

  /* ---------- HTTP Requests ---------- */
  public void request(String method, String path, JSONObject body, Callback cb) {
    pool.execute(() -> {
      HttpURLConnection conn = null;
      try {
        URL url = new URL(getBaseUrl() + path);
        conn = (HttpURLConnection) url.openConnection();
        conn.setRequestMethod(method);
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(25000);
        conn.setRequestProperty("Accept", "application/json");
        String token = getToken();
        if (!token.isEmpty()) conn.setRequestProperty("Authorization", "Bearer " + token);

        if (body != null && !"GET".equalsIgnoreCase(method)) {
          conn.setDoOutput(true);
          conn.setRequestProperty("Content-Type", "application/json; charset=UTF-8");
          try (OutputStream os = conn.getOutputStream()) {
            os.write(body.toString().getBytes(StandardCharsets.UTF_8));
          }
        }

        int code = conn.getResponseCode();
        InputStream is = code >= 200 && code < 300 ? conn.getInputStream() : conn.getErrorStream();
        String raw = readAll(is).trim();
        JSONObject json;
        if (raw.startsWith("{")) json = new JSONObject(raw);
        else if (raw.startsWith("[")) json = new JSONObject().put("items", new JSONArray(raw));
        else json = new JSONObject().put("raw", raw);

        if (code >= 200 && code < 300) {
          main.post(() -> cb.onSuccess(json));
        } else {
          String msg = formatError(json, code);
          main.post(() -> cb.onError(msg));
        }
      } catch (Exception e) {
        String msg = e.getMessage() != null ? e.getMessage() : "Network error";
        main.post(() -> cb.onError(msg));
      } finally {
        if (conn != null) conn.disconnect();
      }
    });
  }

  public void uploadMultipart(String method, String path, JSONObject fields, String fileField, Uri fileUri, Callback cb) {
    pool.execute(() -> {
      HttpURLConnection conn = null;
      String boundary = "----DNHBoundary" + System.currentTimeMillis();
      try {
        URL url = new URL(getBaseUrl() + path);
        conn = (HttpURLConnection) url.openConnection();
        conn.setRequestMethod(method);
        conn.setDoOutput(true);
        conn.setConnectTimeout(20000);
        conn.setReadTimeout(30000);
        conn.setRequestProperty("Content-Type", "multipart/form-data; boundary=" + boundary);
        String token = getToken();
        if (!token.isEmpty()) conn.setRequestProperty("Authorization", "Bearer " + token);

        try (DataOutputStream out = new DataOutputStream(conn.getOutputStream())) {
          if (fields != null) {
            Iterator<String> keys = fields.keys();
            while (keys.hasNext()) {
              String k = keys.next();
              writeFormField(out, boundary, k, fields.optString(k, ""));
            }
          }
          if (fileUri != null && fileField != null) {
            try (InputStream is = ctx.getContentResolver().openInputStream(fileUri)) {
              if (is != null) {
                out.writeBytes("--" + boundary + "\r\n");
                out.writeBytes("Content-Disposition: form-data; name=\"" + fileField + "\"; filename=\"upload.jpg\"\r\n");
                out.writeBytes("Content-Type: image/jpeg\r\n\r\n");
                byte[] buf = new byte[4096];
                int n;
                while ((n = is.read(buf)) != -1) out.write(buf, 0, n);
                out.writeBytes("\r\n");
              }
            }
          }
          out.writeBytes("--" + boundary + "--\r\n");
        }

        int code = conn.getResponseCode();
        InputStream is = code >= 200 && code < 300 ? conn.getInputStream() : conn.getErrorStream();
        String raw = readAll(is).trim();
        JSONObject json = raw.startsWith("{") ? new JSONObject(raw) : new JSONObject();
        if (code >= 200 && code < 300) {
          main.post(() -> cb.onSuccess(json));
        } else {
          String msg = formatError(json, code);
          main.post(() -> cb.onError(msg));
        }
      } catch (Exception e) {
        String msg = e.getMessage() != null ? e.getMessage() : "Upload error";
        main.post(() -> cb.onError(msg));
      } finally {
        if (conn != null) conn.disconnect();
      }
    });
  }

  private String formatError(JSONObject json, int code) {
    if (code == 429) return "Server busy (429). Please wait a few seconds and tap ↻ Refresh.";
    JSONArray errs = json.optJSONArray("errors");
    if (errs != null && errs.length() > 0) {
      StringBuilder sb = new StringBuilder();
      for (int i = 0; i < Math.min(errs.length(), 4); i++) {
        JSONObject e = errs.optJSONObject(i);
        if (e != null) sb.append("• ").append(e.optString("message", "")).append("\n");
      }
      if (sb.length() > 0) return sb.toString().trim();
    }
    return json.optString("message", "Request failed (" + code + ")");
  }

  private void writeFormField(DataOutputStream out, String boundary, String name, String value) throws IOException {
    out.writeBytes("--" + boundary + "\r\n");
    out.writeBytes("Content-Disposition: form-data; name=\"" + name + "\"\r\n\r\n");
    out.write(value == null ? new byte[0] : value.getBytes(StandardCharsets.UTF_8));
    out.writeBytes("\r\n");
  }

  private String readAll(InputStream is) throws IOException {
    if (is == null) return "";
    BufferedReader br = new BufferedReader(new InputStreamReader(is, StandardCharsets.UTF_8));
    StringBuilder sb = new StringBuilder();
    String line;
    while ((line = br.readLine()) != null) sb.append(line);
    return sb.toString();
  }

  public void downloadToCache(String path, String fileName, Callback cb) {
    pool.execute(() -> {
      HttpURLConnection conn = null;
      try {
        URL url = new URL(getBaseUrl() + path);
        conn = (HttpURLConnection) url.openConnection();
        conn.setRequestMethod("GET");
        conn.setConnectTimeout(15000);
        conn.setReadTimeout(30000);
        String token = getToken();
        if (!token.isEmpty()) conn.setRequestProperty("Authorization", "Bearer " + token);
        int code = conn.getResponseCode();
        if (code >= 200 && code < 300) {
          File out = new File(ctx.getCacheDir(), fileName);
          try (InputStream is = conn.getInputStream(); FileOutputStream fos = new FileOutputStream(out)) {
            byte[] buf = new byte[4096];
            int n;
            while ((n = is.read(buf)) != -1) fos.write(buf, 0, n);
          }
          JSONObject res = new JSONObject().put("path", out.getAbsolutePath());
          main.post(() -> cb.onSuccess(res));
        } else {
          String err = readAll(conn.getErrorStream());
          main.post(() -> cb.onError("Download failed (" + code + "): " + err));
        }
      } catch (Exception e) {
        main.post(() -> cb.onError(e.getMessage() != null ? e.getMessage() : "Download error"));
      } finally {
        if (conn != null) conn.disconnect();
      }
    });
  }
}
