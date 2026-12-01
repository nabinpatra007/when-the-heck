package com.whentheheck.game;

import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.ToneGenerator;
import android.util.Log;
import java.io.IOException;

final class GameSound {
  private final Context context;
  private MediaPlayer music;
  private ToneGenerator effects;
  private String current = "";

  GameSound(Context context) {
    this.context = context;
  }

  void track(String name) {
    if (current.equals(name)) return;
    stop();
    if (name.isEmpty()) return;
    try (AssetFileDescriptor file = context.getAssets().openFd(name + ".mp3")) {
      music = new MediaPlayer();
      music.setAudioAttributes(
          new AudioAttributes.Builder()
              .setUsage(AudioAttributes.USAGE_GAME)
              .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
              .build());
      music.setDataSource(file.getFileDescriptor(), file.getStartOffset(), file.getLength());
      music.setLooping(!name.equals("on-air"));
      music.setVolume(.23f, .23f);
      music.prepare();
      music.start();
      current = name;
    } catch (IOException | RuntimeException error) {
      stop();
      Log.w("GameSound", "Unable to play music", error);
    }
  }

  void verdict(boolean right) {
    try {
      if (effects == null) effects = new ToneGenerator(AudioManager.STREAM_MUSIC, 50);
      effects.startTone(right ? ToneGenerator.TONE_PROP_ACK : ToneGenerator.TONE_PROP_NACK, 220);
    } catch (RuntimeException error) {
      Log.w("GameSound", "Unable to play cue", error);
    }
  }

  void stop() {
    current = "";
    if (music != null) {
      music.release();
      music = null;
    }
  }

  void close() {
    stop();
    if (effects != null) {
      effects.release();
      effects = null;
    }
  }
}
