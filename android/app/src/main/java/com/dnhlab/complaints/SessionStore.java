package com.dnhlab.complaints;
import android.content.Context;
public final class SessionStore {
  private SessionStore() {}
  public static String token(Context c) { return c.getSharedPreferences("session", Context.MODE_PRIVATE).getString("token", ""); }
  public static void save(Context c, String token) { c.getSharedPreferences("session", Context.MODE_PRIVATE).edit().putString("token", token).apply(); }
  public static void saveRole(Context c, String role) { c.getSharedPreferences("session", Context.MODE_PRIVATE).edit().putString("role", role).apply(); }
  public static String role(Context c) { return c.getSharedPreferences("session", Context.MODE_PRIVATE).getString("role", ""); }
  public static void clear(Context c) { c.getSharedPreferences("session", Context.MODE_PRIVATE).edit().clear().apply(); }
}
