package com.sachininfotech.cctvquotes;

import android.content.Context;
import android.graphics.*;
import android.view.View;
import android.widget.LinearLayout;
import android.widget.TextView;

/** Lightweight native Canvas Doughnut & Horizontal Bar charts matching Web Chart.js palette. */
public class ChartView {
  public static LinearLayout doughnutCard(Context ctx, String title, String[] labels, int[] values, int[] colors) {
    LinearLayout card = UiKit.card(ctx);
    card.addView(UiKit.label(ctx, title, 15, UiKit.INK, true));
    UiKit.gap(ctx, card, 10);

    int total = 0;
    for (int v : values) total += Math.max(0, v);
    if (total == 0) {
      card.addView(UiKit.label(ctx, "No data reported yet.", 13, UiKit.MUTED, false));
      return card;
    }

    final int sum = total;
    View donut = new View(ctx) {
      @Override protected void onDraw(Canvas c) {
        super.onDraw(c);
        int size = Math.min(getWidth(), getHeight()) - UiKit.d(ctx, 12);
        float left = (getWidth() - size) / 2f;
        float top = (getHeight() - size) / 2f;
        RectF rect = new RectF(left, top, left + size, top + size);
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setStyle(Paint.Style.STROKE);
        p.setStrokeWidth(size * 0.22f);
        float start = -90f;
        for (int i = 0; i < values.length; i++) {
          if (values[i] <= 0) continue;
          float sweep = (values[i] * 360f) / sum;
          p.setColor(colors[i % colors.length]);
          c.drawArc(rect, start, sweep, false, p);
          start += sweep;
        }
        Paint tp = new Paint(Paint.ANTI_ALIAS_FLAG);
        tp.setColor(UiKit.INK);
        tp.setTextAlign(Paint.Align.CENTER);
        tp.setTextSize(UiKit.d(ctx, 16));
        tp.setFakeBoldText(true);
        c.drawText(String.valueOf(sum), getWidth() / 2f, getHeight() / 2f + UiKit.d(ctx, 6), tp);
      }
    };
    card.addView(donut, UiKit.lp(ctx, -1, 160));
    UiKit.gap(ctx, card, 10);

    for (int i = 0; i < labels.length; i++) {
      LinearLayout leg = UiKit.row(ctx);
      View dot = new View(ctx);
      dot.setBackground(UiKit.shape(ctx, colors[i % colors.length], 6));
      leg.addView(dot, UiKit.lp(ctx, 12, 12));
      leg.addView(new View(ctx), UiKit.lp(ctx, 8, 1));
      leg.addView(UiKit.label(ctx, labels[i], 12, UiKit.INK, false), new LinearLayout.LayoutParams(0, -2, 1));
      leg.addView(UiKit.label(ctx, String.valueOf(values[i]), 12, UiKit.NAVY, true));
      card.addView(leg);
      UiKit.gap(ctx, card, 4);
    }
    return card;
  }

  public static LinearLayout barCard(Context ctx, String title, String[] labels, int[] values, int[] colors) {
    LinearLayout card = UiKit.card(ctx);
    card.addView(UiKit.label(ctx, title, 15, UiKit.INK, true));
    UiKit.gap(ctx, card, 10);

    int max = 0;
    for (int v : values) if (v > max) max = v;
    if (max == 0) {
      card.addView(UiKit.label(ctx, "No data reported yet.", 13, UiKit.MUTED, false));
      return card;
    }

    for (int i = 0; i < labels.length; i++) {
      LinearLayout top = UiKit.row(ctx);
      top.addView(UiKit.label(ctx, labels[i], 12, UiKit.INK, false), new LinearLayout.LayoutParams(0, -2, 1));
      top.addView(UiKit.label(ctx, String.valueOf(values[i]), 12, UiKit.NAVY, true));
      card.addView(top);
      UiKit.gap(ctx, card, 3);

      LinearLayout track = UiKit.row(ctx);
      track.setBackground(UiKit.shape(ctx, Color.rgb(226, 232, 240), 6));
      float ratio = Math.max(0.02f, (float) values[i] / max);
      View fill = new View(ctx);
      fill.setBackground(UiKit.shape(ctx, colors[i % colors.length], 6));
      track.addView(fill, new LinearLayout.LayoutParams(0, UiKit.d(ctx, 10), values[i] > 0 ? ratio : 0.01f));
      if (ratio < 1f) track.addView(new View(ctx), new LinearLayout.LayoutParams(0, UiKit.d(ctx, 10), 1f - ratio));
      card.addView(track, UiKit.lp(ctx, -1, 10));
      UiKit.gap(ctx, card, 8);
    }
    return card;
  }
}
