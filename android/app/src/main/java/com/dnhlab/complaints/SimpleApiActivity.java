package com.dnhlab.complaints;
import android.app.Activity; import android.os.Bundle; import android.widget.TextView; import java.util.Scanner;
public abstract class SimpleApiActivity extends Activity {
 protected abstract String path(); protected abstract String title();
 public void onCreate(Bundle b){super.onCreate(b);TextView view=new TextView(this);view.setTextSize(18);view.setText(title()+"\nLoading…");setContentView(view);load(view);}
 private void load(TextView view){new Thread(()->{try{Scanner s=new Scanner(ApiClient.open(this,path()).getInputStream()).useDelimiter("\\A");String value=s.hasNext()?s.next():"{}";OfflineCache.put(this,path(),value);runOnUiThread(()->view.setText(title()+"\n"+value));}catch(Exception e){String cached=OfflineCache.get(this,path());runOnUiThread(()->view.setText(title()+"\n"+(cached.isEmpty()?"Unable to load data offline":cached)));}}).start();}
}
