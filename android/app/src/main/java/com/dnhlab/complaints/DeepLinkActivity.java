package com.dnhlab.complaints;
import android.app.Activity; import android.os.Bundle; import android.content.Intent; import android.widget.TextView;
public final class DeepLinkActivity extends Activity { public void onCreate(Bundle b){super.onCreate(b);Intent i=new Intent(this,DashboardActivity.class);i.setData(getIntent().getData());startActivity(i);finish();}}
