package com.whentheheck.game;

import android.content.Context;
import android.graphics.*;
import android.view.View;

final class CountdownRing extends View {
  private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
  private int seconds = -1;

  CountdownRing(Context context) {
    super(context);
  }

  void seconds(int value) {
    if (value == seconds) return;
    seconds = value;
    setContentDescription(value + " seconds left");
    invalidate();
  }

  @Override
  protected void onDraw(Canvas canvas) {
    float half = Math.min(getWidth(), getHeight()) / 2f, x = getWidth() / 2f, y = getHeight() / 2f;
    float radius = half * .87f, weight = half * .20f;
    paint.setStyle(Paint.Style.FILL);
    paint.setColor(GameActivity.INK);
    canvas.drawCircle(x, y, half, paint);
    paint.setStyle(Paint.Style.STROKE);
    paint.setStrokeWidth(weight);
    paint.setColor(seconds > 10 ? GameActivity.GOLD : GameActivity.CORAL);
    canvas.drawArc(
        x - radius, y - radius, x + radius, y + radius, -90, 360 * seconds / 40f, false, paint);
    paint.setStyle(Paint.Style.FILL);
    paint.setColor(GameActivity.PAPER);
    paint.setTypeface(Typeface.create("sans-serif-condensed", Typeface.BOLD));
    paint.setTextAlign(Paint.Align.CENTER);
    paint.setTextSize(half * .98f);
    canvas.drawText(
        Integer.toString(seconds), x, y - (paint.ascent() + paint.descent()) / 2, paint);
  }
}
