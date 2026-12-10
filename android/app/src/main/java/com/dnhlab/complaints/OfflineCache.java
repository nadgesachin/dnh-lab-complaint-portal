package com.dnhlab.complaints;
import android.content.Context;
public final class OfflineCache { private OfflineCache(){} public static void put(Context c,String key,String value){c.getSharedPreferences("offline_cache",Context.MODE_PRIVATE).edit().putString(key,value).apply();} public static String get(Context c,String key){return c.getSharedPreferences("offline_cache",Context.MODE_PRIVATE).getString(key,"");} }
