package com.dnhlab.complaints;
import android.content.Context;
import java.net.HttpURLConnection;
import java.net.URL;
public final class ApiClient {
  public static final String BASE = "https://dnh-lab-complaints-api.onrender.com/api";
  private ApiClient() {}
  public static HttpURLConnection open(Context c, String path) throws Exception {
    HttpURLConnection h=(HttpURLConnection)new URL(BASE+path).openConnection(); h.setConnectTimeout(15000); h.setReadTimeout(30000); String t=SessionStore.token(c); if(!t.isEmpty()) h.setRequestProperty("Authorization","Bearer "+t); return h;
  }
}
