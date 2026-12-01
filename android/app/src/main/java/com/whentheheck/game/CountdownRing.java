package com.whentheheck.game;

import android.content.Context;
import android.graphics.*;
import android.view.View;

final class CountdownRing extends View {
  private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
  private int seconds = 0;
  private final Path outline = new Path(), segment = new Path();
  private final PathMeasure measure = new PathMeasure();

  CountdownRing(Context context) {
    super(context);
    paint.setTypeface(getResources().getFont(R.font.space_mono));
    paint.setTextAlign(Paint.Align.CENTER);
  }

  void seconds(int value) {
    if (value == seconds) return;
    seconds = value;
    setContentDescription(value + " seconds left");
    invalidate();
  }

  @Override
  protected void onDraw(Canvas canvas) {
    canvas.save();
    canvas.scale(getWidth() / 88f, getHeight() / 40f);
    paint.setStyle(Paint.Style.STROKE);
    paint.setStrokeWidth(6);
    paint.setColor(seconds > 10 ? 0xff287f79 : 0xffd83a34);
    outline.reset();
    outline.addRoundRect(3, 3, 85, 37, 9, 9, Path.Direction.CW);
    measure.setPath(outline, true);
    segment.reset();
    measure.getSegment(0, measure.getLength() * seconds / 40f, segment, true);
    canvas.drawPath(segment, paint);
    paint.setStyle(Paint.Style.FILL);
    paint.setColor(GameActivity.INK);
    paint.setTextSize(18);
    canvas.drawText(seconds + "s", 44, 20 - (paint.ascent() + paint.descent()) / 2, paint);
    canvas.restore();
  }
}
