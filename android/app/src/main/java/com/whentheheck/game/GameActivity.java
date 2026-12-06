package com.whentheheck.game;

import android.animation.*;
import android.app.*;
import android.content.*;
import android.content.res.ColorStateList;
import android.graphics.Typeface;
import android.graphics.drawable.*;
import android.media.AudioManager;
import android.os.*;
import android.text.*;
import android.view.*;
import android.widget.*;
import java.io.IOException;
import java.util.*;
import org.json.*;

/** Native handset client for both the offline solo game and the live room protocol. */
public final class GameActivity extends Activity {
  static final int INK = 0xff24211d,
      PAPER = 0xfff5e6c8,
      GOLD = 0xfff4c542,
      CORAL = 0xffe76f35,
      TEAL = 0xff246655,
      WHITE = 0xfffcf3da;
  private final Handler clock = new Handler(Looper.getMainLooper());
  private final int[] choices = new int[4];
  private final TextView[] chips = new TextView[4], slots = new TextView[4];
  private String topic;
  private String pack, page = "home", waitMessage = "", lastVerdict = "";
  private final ArrayDeque<int[]> undoStack = new ArrayDeque<>();
  private TextView undo, reset;
  private boolean quickMode;
  private int selected;
  private static final String[] PRACTICE_TITLES = {
    "The original iPhone goes on sale", "The Eiffel Tower is inaugurated",
    "The Titanic sinks on its maiden voyage", "Mary Shelley’s Frankenstein is first published"
  };
  private static final int[] PRACTICE_BANK = {1818, 1889, 1912, 2007};
  private static final int[] PRACTICE_SOLUTION = {2007, 1889, 1912, 1818};
  private boolean muted, fxMuted, visible, submitting;
  private long pausedAt, onlineOffset;
  private SoloGame solo;
  private RoomConnection room;
  private JSONObject snapshot;
  private GameSound audio;
  private SharedPreferences prefs;
  private LinearLayout screen, body;
  private TextView mute, effectsToggle, lock, prompt, countdown;
  private CountdownRing ring;
  private FrameLayout frame;
  private AlertDialog leaveDialog;

  @Override
  public void onCreate(Bundle state) {
    super.onCreate(state);
    prefs = getSharedPreferences("native-game", MODE_PRIVATE);
    topic = prefs.getString("topic", "random");
    pack = prefs.getString("pack", "india");
    muted = prefs.getBoolean("muted", false);
    fxMuted = prefs.getBoolean("fxMuted", false);
    audio = new GameSound(this);
    setVolumeControlStream(AudioManager.STREAM_MUSIC);
    if (state != null) {
      solo = (SoloGame) state.getSerializable("solo");
      if (solo != null) pack = solo.pack;
      pausedAt = state.getLong("pausedAt");
      int[] saved = state.getIntArray("choices");
      if (saved != null) System.arraycopy(saved, 0, choices, 0, 4);
      selected = state.getInt("selected");
      lastVerdict = state.getString("verdict", "");
      Bundle history = state.getBundle("handHistory");
      if (history != null) {
        for (int i = 0; i < history.size(); i++)
          undoStack.addLast(history.getIntArray(String.valueOf(i)));
      }
      String savedPage = state.getString("screen", "");
      if (savedPage.startsWith("practice")) {
        showPractice(savedPage.equals("practiceResult"));
        return;
      }
      String token = state.getString("token", "");
      if (!token.isEmpty()) {
        openConnection("reconnect_player", new JSONObject(), state.getString("code", ""), token);
        return;
      }
    }
    if (solo == null) home();
    else renderSolo();
  }

  private int dp(float n) {
    return Math.round(n * getResources().getDisplayMetrics().density);
  }

  private static long now() {
    return SystemClock.elapsedRealtime();
  }

  private LinearLayout column() {
    LinearLayout layout = new LinearLayout(this);
    layout.setOrientation(LinearLayout.VERTICAL);
    return layout;
  }

  private LinearLayout row() {
    LinearLayout layout = new LinearLayout(this);
    layout.setGravity(Gravity.CENTER_VERTICAL);
    return layout;
  }

  private void pad(View view, int x, int y) {
    view.setPadding(dp(x), dp(y), dp(x), dp(y));
  }

  private GradientDrawable plate(int color, int radius, boolean stroke) {
    GradientDrawable bg = new GradientDrawable();
    bg.setColor(color);
    bg.setCornerRadius(dp(radius));
    if (stroke) bg.setStroke(dp(2), INK);
    return bg;
  }

  private Drawable shadow(int color, int radius, int offset) {
    int d = dp(offset);
    LayerDrawable layers =
        new LayerDrawable(new Drawable[] {plate(INK, radius, false), plate(color, radius, true)});
    layers.setLayerInset(0, d, d, 0, 0);
    layers.setLayerInset(1, 0, 0, d, d);
    return layers;
  }

  private ImageView art(int resource) {
    ImageView image = new ImageView(this);
    image.setImageResource(resource);
    image.setScaleType(ImageView.ScaleType.FIT_CENTER);
    image.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
    return image;
  }

  private TextView label(String text, int size, int color, String family, int style) {
    TextView view = new TextView(this);
    view.setText(text);
    view.setTextSize(size);
    view.setTextColor(color);
    int font =
        family.equals("serif")
            ? R.font.bungee
            : family.equals("sans-serif-condensed")
                ? R.font.space_mono
                : style == Typeface.BOLD ? R.font.space_grotesk_bold : R.font.space_grotesk;
    view.setTypeface(getResources().getFont(font));
    view.setIncludeFontPadding(false);
    return view;
  }

  private TextView title(String text, int size) {
    return label(text, size, INK, "serif", Typeface.BOLD);
  }

  private TextView tag(String text) {
    TextView view = label(text, 11, INK, "sans-serif-condensed", Typeface.BOLD);
    view.setLetterSpacing(.09f);
    return view;
  }

  private TextView button(String text, int bg, Runnable action) {
    TextView b =
        label(
            text,
            15,
            bg == TEAL || bg == INK ? WHITE : INK,
            bg == GOLD ? "serif" : "sans-serif",
            Typeface.BOLD);
    b.setGravity(Gravity.CENTER);
    b.setMinHeight(dp(46));
    pad(b, 10, 8);
    b.setBackground(new RippleDrawable(ColorStateList.valueOf(0x33000000), shadow(bg, 4, 2), null));
    b.setFocusable(true);
    b.setOnClickListener(v -> action.run());
    return b;
  }

  private void block(LinearLayout parent, View view, int gap) {
    LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(-1, -2);
    p.topMargin = dp(gap);
    parent.addView(view, p);
  }

  private void half(LinearLayout parent, View view, int gap) {
    LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(0, -2, 1);
    p.leftMargin = dp(gap);
    parent.addView(view, p);
  }

  private void centered(TextView text) {
    text.setGravity(Gravity.CENTER);
  }

  private void begin(String destination, String barTitle) {
    page = destination;
    ring = null;
    countdown = null;
    frame = new FrameLayout(this);
    android.graphics.Bitmap tile =
        android.graphics.Bitmap.createBitmap(
            dp(4), dp(4), android.graphics.Bitmap.Config.ARGB_8888);
    tile.eraseColor(PAPER);
    android.graphics.Paint dot = new android.graphics.Paint(android.graphics.Paint.ANTI_ALIAS_FLAG);
    dot.setColor(0x2772552b);
    new android.graphics.Canvas(tile)
        .drawCircle(dp(2), dp(2), .6f * getResources().getDisplayMetrics().density, dot);
    BitmapDrawable paper = new BitmapDrawable(getResources(), tile);
    paper.setTileModeXY(
        android.graphics.Shader.TileMode.REPEAT, android.graphics.Shader.TileMode.REPEAT);
    frame.setBackground(paper);
    frame.setOnApplyWindowInsetsListener(
        (v, insets) -> {
          v.setPadding(
              insets.getSystemWindowInsetLeft(),
              insets.getSystemWindowInsetTop(),
              insets.getSystemWindowInsetRight(),
              insets.getSystemWindowInsetBottom());
          return insets.consumeSystemWindowInsets();
        });
    getWindow()
        .getDecorView()
        .setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    screen = column();
    frame.addView(screen);
    setContentView(frame);
    LinearLayout bar = row();
    bar.setBackgroundColor(WHITE);
    pad(bar, 8, 5);
    boolean landing = destination.equals("home");
    ImageView logo = art(R.drawable.brand_tv);
    bar.addView(logo, dp(28), dp(28));
    TextView name = title(landing ? "When the Heck?!" : barTitle, landing ? 13 : 12);
    half(bar, name, 5);
    if (landing) {
      TextView help = button("How to play", WHITE, this::startPractice);
      help.setTextSize(12);
      pad(help, 7, 4);
      bar.addView(help);
    }
    mute =
        button(
            "",
            WHITE,
            () -> {
              muted = !muted;
              prefs.edit().putBoolean("muted", muted).apply();
              muteLabel();
              soundtrack();
            });
    effectsToggle =
        button(
            "",
            WHITE,
            () -> {
              fxMuted = !fxMuted;
              prefs.edit().putBoolean("fxMuted", fxMuted).apply();
              muteLabel();
            });
    mute.setTextSize(13);
    effectsToggle.setTextSize(12);
    pad(mute, 5, 3);
    pad(effectsToggle, 5, 3);
    muteLabel();
    bar.addView(mute);
    bar.addView(effectsToggle);
    screen.addView(bar, -1, -2);
    View rule = new View(this);
    rule.setBackgroundColor(INK);
    screen.addView(rule, -1, dp(2));
    if (!landing) {
      LinearLayout panel = column();
      panel.setBackground(shadow(WHITE, 7, 4));
      pad(panel, 4, 5);
      LinearLayout.LayoutParams bounds = new LinearLayout.LayoutParams(-1, 0, 1);
      bounds.setMargins(dp(8), dp(9), dp(8), dp(9));
      screen.addView(panel, bounds);
      screen = panel;
    }
    body = column();
    pad(body, landing ? 14 : 10, 12);
  }

  private void muteLabel() {
    effectsToggle.setText(fxMuted ? "FX ×" : "FX");
    effectsToggle.setContentDescription(fxMuted ? "Unmute answer tones" : "Mute answer tones");
    mute.setText(page.equals("home") ? (muted ? "♫ ×" : "♫") : (muted ? "Music off" : "Music on"));
    mute.setContentDescription(muted ? "Unmute music" : "Mute music");
  }

  private void scrollBody() {
    ScrollView scroll = new ScrollView(this);
    scroll.setFillViewport(true);
    scroll.addView(body);
    screen.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
  }

  private String packName() {
    return pack.equals("india") ? "India" : "Rest of the World";
  }

  private int best() {
    return prefs.getInt("best_" + pack + (topic.equals("random") ? "" : "_" + topic), 0);
  }

  private void home() {
    if (room != null) {
      room.close();
      room = null;
    }
    solo = null;
    snapshot = null;
    pausedAt = 0;
    lastVerdict = "";
    resetHand();
    begin("home", "WHEN THE HECK?!");
    scrollBody();
    ImageView poster = art(R.drawable.poster);
    poster.setAdjustViewBounds(true);
    poster.setMaxHeight(dp(300));
    poster.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_YES);
    poster.setContentDescription("On air. When the Heck?! Think Fast. Beat the Past.");
    block(body, poster, 0);
    LinearLayout section = row();
    block(body, section, 16);
    TextView star = label("✦", 22, 0xffd83a34, "sans-serif", 1);
    section.addView(star);
    TextView heading = title("Choose your mode", 21);
    pad(heading, 6, 0);
    section.addView(heading);
    View line = new View(this);
    line.setBackgroundColor(INK);
    section.addView(line, new LinearLayout.LayoutParams(0, dp(2), 1));
    block(body, label("Trivia category", 15, INK, "sans-serif", 1), 8);
    LinearLayout packs = row();
    block(body, packs, 5);
    for (String id : new String[] {"india", "world"}) {
      boolean active = id.equals(pack);
      TextView choice =
          button(
              id.equals("india") ? "India" : "Rest of the World",
              active ? GOLD : WHITE,
              () -> {
                pack = id;
                prefs.edit().putString("pack", pack).apply();
                home();
              });
      choice.setTypeface(getResources().getFont(R.font.space_grotesk_bold));
      choice.setSelected(active);
      half(packs, choice, id.equals("india") ? 0 : 8);
    }
    String[] topicIds = {"random", "cinema", "cricket"};
    String[] topicNames = {"Random", "Cinema & Music", "Cricket"};
    int selectedTopic = Math.max(0, Arrays.asList(topicIds).indexOf(topic));
    block(body, button("Topic · " + topicNames[selectedTopic], WHITE, () ->
        new AlertDialog.Builder(this).setTitle("Choose a topic")
            .setSingleChoiceItems(topicNames, selectedTopic, (dialog, which) -> {
              topic = topicIds[which];
              prefs.edit().putString("topic", topic).apply();
              dialog.dismiss(); home();
            }).show()), 8);
    modeCard(
        R.drawable.buddy,
        0xfff19979,
        "Beat Your Buddy",
        "Invite a friend to a private showdown.",
        "Play a friend",
        () -> {
          quickMode = false;
          onlineMenu();
        });
    modeCard(
        R.drawable.quick,
        0xfff7ce61,
        "Quick Clash",
        "Go head-to-head with a random rival.",
        "Find a rival",
        () -> {
          quickMode = true;
          onlineMenu();
        });
    modeCard(
        R.drawable.solo,
        0xff83b7a6,
        "Single Player",
        "Match the years and beat your personal best.",
        "Play solo",
        this::soloEntrance);
    TextView ticker = tag("★  5 ROUNDS  ✦  40 SECONDS PER ROUND  ✦  1–2 PLAYERS");
    ticker.setTextSize(9);
    centered(ticker);
    block(body, ticker, 13);
    soundtrack();
  }

  private void modeCard(
      int icon, int color, String name, String description, String action, Runnable open) {
    LinearLayout card = column();
    card.setBackground(shadow(WHITE, 6, 4));
    card.setPadding(dp(2), dp(2), dp(6), dp(6));
    block(body, card, 11);
    LinearLayout top = row();
    top.setBackground(plate(color, 3, false));
    pad(top, 10, 8);
    card.addView(top, -1, -2);
    top.addView(art(icon), dp(48), dp(43));
    LinearLayout copy = column();
    half(top, copy, 9);
    block(copy, title(name, 18), 0);
    block(copy, label(description, 13, INK, "sans-serif", 0), 1);
    View divider = new View(this);
    divider.setBackgroundColor(INK);
    card.addView(divider, -1, dp(2));
    LinearLayout foot = row();
    pad(foot, 12, 4);
    card.addView(foot, -1, -2);
    half(foot, tag(action.toUpperCase(Locale.ROOT)), 0);
    foot.addView(title("→", 16));
    card.setContentDescription(name + ". " + description + " " + action);
    card.setFocusable(true);
    card.setOnClickListener(v -> open.run());
  }

  private void soloEntrance() {
    begin("soloEntrance", "Contestant entrance");
    scrollBody();
    body.addView(art(R.drawable.solo), dp(62), dp(58));
    block(body, title("Single Player", 26), 8);
    block(
        body,
        label(packName() + " · Personal best: " + best() + "/20", 16, INK, "sans-serif", 0),
        10);
    block(body, button("Start solo run →", GOLD, this::startSolo), 18);
    block(body, button("Back to packs", WHITE, this::home), 9);
    soundtrack();
  }

  private void startSolo() {
    try {
      solo = new SoloGame(getAssets().open(topic.equals("random") ? "offline.tsv" : "offline-topics.tsv"), pack, topic, new Random());
    } catch (IOException error) {
      toast("Couldn’t read the offline questions.");
      return;
    }
    resetHand();
    lastVerdict = "";
    solo.deadline = now() + 3000;
    renderSolo();
  }

  private void resetHand() {
    undoStack.clear();
    Arrays.fill(choices, 0);
    selected = 0;
    submitting = false;
  }

  private void renderSolo() {
    switch (solo.phase) {
      case "countdown":
        countScreen(solo.round + 1);
        break;
      case "playing":
        {
          String[] titles = new String[4];
          for (int i = 0; i < 4; i++) titles[i] = solo.hands[solo.round][i].title;
          board(titles, solo.years(), solo.round + 1, solo.score + " / 20");
          break;
        }
      case "results":
        {
          String[] titles = new String[4];
          int[] years = new int[4];
          for (int i = 0; i < 4; i++) {
            titles[i] = solo.hands[solo.round][i].title;
            years[i] = solo.hands[solo.round][i].year;
          }
          results(titles, years, solo.lastScore, solo.round + 1, "Score  " + solo.score + " / 20");
          break;
        }
      case "final":
        {
          begin("final", "FINAL SCORE");
          scrollBody();
          block(body, tag(packName().toUpperCase(Locale.ROOT)), 22);
          block(body, title("That’s a wrap!", 36), 8);
          block(body, title(solo.score + " / 20", 54), 16);
          block(
              body,
              label("Personal best  " + best() + " / 20", 21, TEAL, "sans-serif-condensed", 1),
              10);
          block(body, button("Play again", CORAL, this::startSolo), 28);
          block(body, button("Choose a pack", WHITE, this::home), 10);
          break;
        }
    }
    tick();
  }

  private void countScreen(int round) {
    begin("countdown", "ROUND " + round + " OF 5");
    scrollBody();
    body.setGravity(Gravity.CENTER);
    block(body, tag(packName().toUpperCase(Locale.ROOT)), 0);
    TextView t = title("Get ready", 38);
    centered(t);
    block(body, t, 8);
    countdown = title("", 70);
    centered(countdown);
    block(body, countdown, 12);
    TextView help = label("Match each year to its event.", 18, INK, "sans-serif", 0);
    centered(help);
    block(body, help, 14);
  }

  private void board(String[] titles, int[] years, int round, String score) {
    begin("playing", "ROUND " + round + " OF 5");
    LinearLayout boardHead = column();
    pad(boardHead, 10, 8);
    screen.addView(boardHead, -1, -2);
    scoreStrip(boardHead, score);
    LinearLayout line = row();
    block(boardHead, line, 6);
    LinearLayout caption = column();
    half(line, caption, 0);
    block(caption, tag(packName().toUpperCase(Locale.ROOT)), 0);
    block(caption, title("Match the years", 25), 2);
    ring = new CountdownRing(this);
    line.addView(ring, dp(75), dp(34));
    yearBank(boardHead, years);
    pad(body, 10, 0);
    scrollBody();
    eventCards(titles);
    LinearLayout foot = column();
    pad(foot, 10, 8);
    screen.addView(foot, -1, -2);
    handControls(foot);
  }

  private void scoreStrip(LinearLayout parent, String score) {
    LinearLayout strip = row();
    strip.setBackground(plate(0xffaad4c0, 1, true));
    strip.setPadding(dp(2), dp(2), dp(2), dp(2));
    block(parent, strip, 0);
    if (solo != null) {
      scoreCell(strip, "Correct guesses", score, 0xffaad4c0);
      scoreCell(strip, "Personal best", best() + " / 20", 0xffaad4c0);
    } else {
      JSONArray players = snapshot.optJSONArray("players");
      for (int i = 0; i < players.length(); i++) {
        JSONObject player = players.optJSONObject(i);
        String side = player.optString("id").equals(snapshot.optString("you")) ? "You" : "Rival";
        scoreCell(
            strip,
            side + " · " + player.optString("name"),
            String.valueOf(player.optInt("score")),
            i == 0 ? 0xfff39a78 : 0xff91c5ba);
      }
    }
  }

  private void scoreCell(LinearLayout strip, String name, String score, int color) {
    LinearLayout cell = column();
    cell.setBackgroundColor(color);
    pad(cell, 7, 3);
    block(cell, label(name, 12, INK, "sans-serif", 1), 0);
    block(cell, label(score, 16, INK, "sans-serif-condensed", 1), 0);
    half(strip, cell, 0);
  }

  private void startPractice() {
    resetHand();
    lastVerdict = "";
    showPractice(false);
  }

  private void showPractice(boolean reveal) {
    begin(reveal ? "practiceResult" : "practice", "Practice reel");
    scrollBody();
    LinearLayout top = row();
    block(body, top, 0);
    half(top, title("How to play", 24), 0);
    TextView close = button("×", WHITE, this::home);
    close.setContentDescription("Close practice");
    top.addView(close);
    block(
        body,
        label(
            "Match four years to four events in 40 seconds. Drag a year onto an event, or tap the"
                + " year and then the event. In Single Player, every correct year earns one point"
                + " toward your best out of 20. In a duel, match all four to score; the final round"
                + " pays double.",
            15,
            INK,
            "sans-serif",
            0),
        10);
    if (reveal) {
      boolean right = Arrays.equals(PRACTICE_SOLUTION, choices);
      TextView badge = title(right ? "✓ Correct!" : "✕ Wrong!", 26);
      centered(badge);
      pad(badge, 6, 10);
      badge.setTextColor(WHITE);
      badge.setBackground(shadow(right ? TEAL : 0xffa52e22, 3, 3));
      block(body, badge, 16);
      pulseOnce(badge, right, 0);
      for (int year : PRACTICE_BANK) {
        for (int i = 0; i < 4; i++)
          if (PRACTICE_SOLUTION[i] == year) timelineRow(year, PRACTICE_TITLES[i]);
      }
      block(body, button("Got it!", GOLD, this::home), 14);
    } else {
      block(body, title("Match the years", 21), 15);
      yearBank(body, PRACTICE_BANK);
      eventCards(PRACTICE_TITLES);
      handControls(body);
    }
    soundtrack();
  }

  private void yearBank(LinearLayout boardHead, int[] years) {
    prompt = tag("");
    prompt.setLetterSpacing(.01f);
    block(boardHead, prompt, 5);
    LinearLayout bank = row();
    block(boardHead, bank, 7);
    for (int i = 0; i < 4; i++) {
      final int year = years[i];
      TextView chip =
          button(
              String.valueOf(year),
              WHITE,
              () -> {
                selected = selected == year ? 0 : year;
                paintHand();
              });
      chip.setTypeface(getResources().getFont(R.font.space_mono));
      chips[i] = chip;
      chip.setTag(year);
      half(bank, chip, i == 0 ? 0 : 5);
      chip.setOnLongClickListener(
          v -> {
            selected = year;
            paintHand();
            return v.startDragAndDrop(
                ClipData.newPlainText("Year", String.valueOf(year)),
                new View.DragShadowBuilder(v),
                year,
                0);
          });
    }
  }

  private void eventCards(String[] titles) {
    for (int i = 0; i < 4; i++) {
      final int pos = i;
      LinearLayout card = row();
      pad(card, 9, 9);
      card.setMinimumHeight(dp(51));
      card.setBackground(plate(WHITE, 9, true));
      block(body, card, 6);
      TextView key = tag(String.valueOf("ABCD".charAt(i)));
      key.setBackground(plate(PAPER, 1, true));
      pad(key, 4, 3);
      card.addView(key);
      TextView event = label(titles[i], 15, INK, "sans-serif", Typeface.BOLD);
      half(card, event, 7);
      TextView slot = label("", 16, TEAL, "sans-serif-condensed", 1);
      slot.setGravity(Gravity.CENTER);
      pad(slot, 4, 5);
      LinearLayout.LayoutParams p = new LinearLayout.LayoutParams(dp(59), -2);
      p.leftMargin = dp(8);
      card.addView(slot, p);
      slots[i] = slot;
      card.setFocusable(true);
      card.setOnClickListener(
          v -> {
            if (selected != 0) assign(pos, selected);
            else if (choices[pos] != 0) {
              rememberHand();
              selected = 0;
              choices[pos] = 0;
              paintHand();
            } else {
              prompt.setText("Choose a year above first.");
              prompt.announceForAccessibility(prompt.getText());
            }
          });
      card.setOnDragListener(
          (v, e) -> {
            if (!(e.getLocalState() instanceof Integer)) return false;
            if (e.getAction() == DragEvent.ACTION_DROP) assign(pos, (Integer) e.getLocalState());
            if (e.getAction() == DragEvent.ACTION_DRAG_ENTERED)
              v.setBackground(plate(GOLD, 9, true));
            if (e.getAction() == DragEvent.ACTION_DRAG_EXITED
                || e.getAction() == DragEvent.ACTION_DRAG_ENDED) cardStyle(pos);
            return true;
          });
    }
  }

  private void handControls(LinearLayout container) {
    LinearLayout controls = row();
    block(container, controls, 8);
    undo =
        button(
            "↶ Undo",
            WHITE,
            () -> {
              if (!editable() || undoStack.isEmpty()) return;
              System.arraycopy(undoStack.pop(), 0, choices, 0, 4);
              selected = 0;
              paintHand();
            });
    reset =
        button(
            "Reset",
            WHITE,
            () -> {
              if (!editable()) return;
              resetHand();
              paintHand();
            });
    lock = button("Lock it in!", GOLD, this::lockAnswer);
    undo.setTextSize(13);
    reset.setTextSize(13);
    lock.setTextSize(14);
    controls.addView(undo);
    controls.addView(reset);
    half(controls, lock, 4);
    paintHand();
  }

  private void cardStyle(int pos) {
    ((View) slots[pos].getParent())
        .setBackground(shadow(choices[pos] == 0 ? 0xfffff8e6 : 0xffa5d5c1, 4, 2));
  }

  private void rememberHand() {
    if (undoStack.size() == 64) undoStack.removeLast();
    undoStack.push(choices.clone());
  }

  private boolean editable() {
    return page.equals("practice") || (page.equals("playing") && !submitting && timeLeft() > 0);
  }

  private void assign(int pos, int year) {
    if (!editable()) return;
    if (choices[pos] != year) rememberHand();
    for (int i = 0; i < 4; i++) if (choices[i] == year) choices[i] = choices[pos];
    choices[pos] = year;
    selected = 0;
    paintHand();
  }

  private void paintHand() {
    int filled = 0;
    for (int i = 0; i < 4; i++) {
      int year = (Integer) chips[i].getTag();
      boolean used = false;
      for (int pick : choices) used |= pick == year;
      chips[i].setBackground(shadow(selected == year ? INK : (used ? 0xffcde4d8 : GOLD), 4, 2));
      chips[i].setTextColor(selected == year ? WHITE : INK);
      chips[i].setSelected(selected == year);
      slots[i].setText(choices[i] == 0 ? "Year" : String.valueOf(choices[i]));
      GradientDrawable slotStyle = plate(choices[i] == 0 ? 0xfffff8e6 : GOLD, 1, false);
      if (choices[i] == 0) slotStyle.setStroke(dp(1), INK, dp(3), dp(2));
      else slotStyle.setStroke(dp(2), INK);
      slots[i].setBackground(slotStyle);
      slots[i].setTextColor(INK);
      cardStyle(i);
      if (choices[i] != 0) filled++;
    }
    prompt.setText(
        (selected == 0 ? "Drag a year, or tap year → event" : "Tap the event for " + selected)
            + "   "
            + filled
            + " / 4");
    undo.setEnabled(!submitting && !undoStack.isEmpty());
    undo.setAlpha(undo.isEnabled() ? 1f : .54f);
    reset.setEnabled(!submitting && (filled != 0 || selected != 0));
    reset.setAlpha(reset.isEnabled() ? 1f : .54f);
    lock.setEnabled(filled == 4 && !submitting);
    lock.setAlpha(lock.isEnabled() ? 1f : .54f);
    lock.setText(submitting ? "Locking in…" : "Lock it in!");
  }

  private void lockAnswer() {
    if (!editable()) return;
    for (int pick : choices) if (pick == 0) return;
    if (page.equals("practice")) {
      showPractice(true);
      return;
    }
    if (solo != null) {
      finishSoloRound(true);
      return;
    }
    JSONArray ids = new JSONArray(),
        cards = snapshot.optJSONArray("cards"),
        years = snapshot.optJSONArray("years");
    for (int i = 0; i < 4; i++)
      for (int j = 0; j < 4; j++)
        if (choices[j] == years.optInt(i)) ids.put(cards.optJSONObject(j).optString("id"));
    submitting =
        room.send(
            "submit_answer", RoomConnection.data("round", snapshot.optInt("round"), "ids", ids));
    paintHand();
  }

  private void finishSoloRound(boolean locked) {
    if (!locked) Arrays.fill(choices, 0);
    solo.finishRound(choices, locked);
    solo.deadline = now() + 5000;
    renderSolo();
  }

  private void results(String[] titles, int[] years, int matches, int round, String score) {
    begin("results", "ROUND " + round + " RESULTS");
    scrollBody();
    body.setGravity(Gravity.CENTER_VERTICAL);
    boolean right = matches == 4;
    boolean partial = solo != null && matches > 0 && !right;
    TextView badge = title((right ? "✓ " : partial ? "★ " : "✕ ") + matches + " / 4 matched", 24);
    centered(badge);
    pad(badge, 8, 12);
    badge.setTextColor(partial ? INK : WHITE);
    badge.setBackground(shadow(right ? TEAL : partial ? GOLD : 0xffa52e22, 2, 3));
    block(body, badge, 4);
    pulseOnce(badge, right, round);
    TextView tally = tag(score);
    centered(tally);
    block(body, tally, 10);
    int[] ascending = years.clone();
    Arrays.sort(ascending);
    for (int year : ascending)
      for (int i = 0; i < 4; i++)
        if (years[i] == year) timelineRow(year, (choices[i] == year ? "✓ " : "✕ ") + titles[i]);
  }

  private void timelineRow(int year, String event) {
    LinearLayout item = row();
    item.setBackground(plate(0xfffff8e6, 3, true));
    pad(item, 8, 8);
    block(body, item, 6);
    TextView stamp = tag(String.valueOf(year));
    stamp.setTextColor(WHITE);
    stamp.setBackgroundColor(INK);
    pad(stamp, 4, 4);
    item.addView(stamp);
    half(item, label(event, 15, INK, "sans-serif", 1), 8);
  }

  private void pulseOnce(View view, boolean right, int round) {
    String key = (solo == null ? "online" : "solo") + round;
    if (key.equals(lastVerdict)) return;
    lastVerdict = key;
    if (visible && !fxMuted) audio.verdict(right);
    if (ValueAnimator.areAnimatorsEnabled()) {
      PropertyValuesHolder x =
          PropertyValuesHolder.ofFloat(View.SCALE_X, .96f, 1.035f, 1f, 1.025f, 1f);
      PropertyValuesHolder y =
          PropertyValuesHolder.ofFloat(View.SCALE_Y, .96f, 1.035f, 1f, 1.025f, 1f);
      ObjectAnimator.ofPropertyValuesHolder(view, x, y).setDuration(650).start();
    }
    view.announceForAccessibility(((TextView) view).getText());
  }

  private void onlineMenu() {
    if (room != null) {
      room.close();
      room = null;
    }
    snapshot = null;
    begin("onlineMenu", "Contestant entrance");
    scrollBody();
    body.addView(art(quickMode ? R.drawable.quick : R.drawable.buddy), dp(60), dp(56));
    block(body, title(quickMode ? "Quick Clash" : "Beat Your Buddy", 26), 12);
    block(body, tag("PACK  •  " + packName().toUpperCase(Locale.ROOT)), 8);
    EditText nick = input("Your nickname", prefs.getString("nickname", ""), 20);
    block(body, nick, 16);
    if (quickMode) {
      block(body, button("Find a rival →", GOLD, () -> enterRoom("find_match", nick, null)), 12);
    } else {
      block(
          body, button("Create private room", GOLD, () -> enterRoom("create_room", nick, null)), 8);
      EditText code = input("Room code", "", 6);
      code.setInputType(
          android.text.InputType.TYPE_CLASS_TEXT
              | android.text.InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS);
      block(body, code, 22);
      block(body, button("Join room", WHITE, () -> enterRoom("join_room", nick, code)), 8);
    }
    block(body, button("Back to packs", PAPER, this::home), 18);
    soundtrack();
  }

  private EditText input(String hint, String value, int length) {
    EditText edit = new EditText(this);
    edit.setTypeface(getResources().getFont(R.font.space_grotesk));
    edit.setSingleLine(true);
    edit.setHint(hint);
    edit.setText(value);
    edit.setTextColor(INK);
    edit.setFilters(new InputFilter[] {new InputFilter.LengthFilter(length)});
    edit.setBackground(plate(WHITE, 8, true));
    pad(edit, 12, 11);
    edit.setContentDescription(hint);
    return edit;
  }

  private void enterRoom(String command, EditText nick, EditText code) {
    String name = nick.getText().toString().trim();
    if (!name.matches("[\\p{L}\\p{M}\\p{N} ._'\\-]{1,20}")) {
      nick.setError("Enter a nickname using letters, numbers or simple punctuation.");
      nick.requestFocus();
      return;
    }
    String invite = code == null ? "" : code.getText().toString().trim().toUpperCase(Locale.ROOT);
    if (code != null && !invite.matches("[A-Z2-9]{6}")) {
      code.setError("Enter the six-character room code.");
      return;
    }
    prefs.edit().putString("nickname", name).apply();
    JSONObject payload =
        code == null
            ? RoomConnection.data("name", name, "pack", pack, "topic", topic)
            : RoomConnection.data("name", name, "code", invite);
    openConnection(command, payload, "", "");
  }

  private void openConnection(String command, JSONObject payload, String code, String token) {
    room = new RoomConnection(command, payload, this::receive);
    room.code = code;
    room.token = token;
    waiting("Connecting to the studio…");
    room.connect();
  }

  private void waiting(String message) {
    waitMessage = message;
    begin("waiting", "ONLINE MULTIPLAYER");
    scrollBody();
    body.setGravity(Gravity.CENTER_VERTICAL);
    block(body, title(message, 28), 8);
    block(body, button("Leave", WHITE, this::onlineMenu), 18);
    soundtrack();
  }

  private void receive(String event, JSONObject data) {
    if (event.equals("room_created")) return;
    if (event.equals("queued")) {
      waiting("Waiting for another player…");
      return;
    }
    if (event.equals("link_lost")) {
      if (!page.equals("waiting") || !waitMessage.startsWith("Reconnecting"))
        waiting("Reconnecting… Check your connection.");
      return;
    }
    if (event.equals("game_error")) {
      String message = data.optString("message", "Please try again.");
      if (snapshot == null || data.optBoolean("expired")) onlineMenu();
      else if (page.equals("playing")) {
        submitting = false;
        paintHand();
      }
      toast(message);
      return;
    }
    String phase = data.optString("phase");
    boolean newHand =
        snapshot == null
            || data.optInt("round") != snapshot.optInt("round")
            || !data.optString("code").equals(snapshot.optString("code"));
    if (newHand) {
      resetHand();
      lastVerdict = "";
    }
    snapshot = data;
    pack = data.optString("pack", "world");
    onlineOffset = now() - data.optLong("now");
    switch (phase) {
      case "lobby":
        lobby();
        break;
      case "countdown":
        countScreen(data.optInt("round"));
        break;
      case "playing":
        onlineBoard(newHand);
        break;
      case "results":
        onlineResults();
        break;
      case "final":
        onlineFinal();
        break;
    }
    tick();
  }

  private JSONObject me() {
    JSONArray players = snapshot.optJSONArray("players");
    for (int i = 0; i < players.length(); i++) {
      JSONObject p = players.optJSONObject(i);
      if (p.optString("id").equals(snapshot.optString("you"))) return p;
    }
    return new JSONObject();
  }

  private void playerList(boolean ready) {
    JSONArray players = snapshot.optJSONArray("players");
    for (int i = 0; i < players.length(); i++) {
      JSONObject p = players.optJSONObject(i);
      String status =
          !p.optBoolean("online")
              ? "Disconnected"
              : ready
                  ? (p.optBoolean("ready") ? "Ready" : "In lobby")
                  : p.optInt("score") + " points";
      block(body, label(p.optString("name") + "   ·   " + status, 19, INK, "sans-serif", 1), 12);
    }
  }

  private void lobby() {
    begin("lobby", "PRIVATE ROOM");
    scrollBody();
    String code = snapshot.optString("code");
    block(body, tag("ROOM CODE"), 18);
    block(body, title(code, 44), 6);
    block(
        body,
        button(
            "Share room code",
            WHITE,
            () -> {
              Intent invite =
                  new Intent(Intent.ACTION_SEND)
                      .setType("text/plain")
                      .putExtra(
                          Intent.EXTRA_TEXT,
                          "Play When the Heck?! with me. Room "
                              + code
                              + " — "
                              + RoomConnection.HOST
                              + "/?room="
                              + code);
              startActivity(Intent.createChooser(invite, "Invite a player"));
            }),
        8);
    playerList(true);
    if (snapshot.optJSONArray("players").length() == 1)
      block(body, tag("WAITING FOR A SECOND PLAYER"), 14);
    if (!me().optBoolean("ready"))
      block(body, button("I’m ready", TEAL, () -> room.send("player_ready", new JSONObject())), 20);
    block(body, button("Leave room", PAPER, this::onlineMenu), 10);
  }

  private void onlineBoard(boolean newHand) {
    if (!snapshot.isNull("ownCorrect")) {
      if (page.equals("locked")) return;
      boolean right = snapshot.optBoolean("ownCorrect");
      begin("locked", "ANSWER LOCKED");
      scrollBody();
      body.setGravity(Gravity.CENTER);
      TextView verdict = title(right ? "✓  Correct!" : "✕  Wrong!", 40);
      centered(verdict);
      block(body, verdict, 0);
      pulseOnce(verdict, right, snapshot.optInt("round"));
      TextView wait = tag("WAITING FOR THE OTHER PLAYER");
      centered(wait);
      block(body, wait, 16);
      return;
    }
    if (page.equals("playing") && !newHand) return;
    String[] titles = new String[4];
    int[] years = new int[4];
    for (int i = 0; i < 4; i++) {
      titles[i] = snapshot.optJSONArray("cards").optJSONObject(i).optString("title");
      years[i] = snapshot.optJSONArray("years").optInt(i);
    }
    board(titles, years, snapshot.optInt("round"), me().optInt("score") + " pts");
  }

  private void onlineResults() {
    JSONArray history = snapshot.optJSONArray("history");
    JSONObject result = history.optJSONObject(history.length() - 1);
    JSONArray cards = result.optJSONArray("cards"),
        entries = result.optJSONArray("results"),
        order = new JSONArray();
    for (int i = 0; i < entries.length(); i++)
      if (entries.optJSONObject(i).optString("id").equals(snapshot.optString("you")))
        order = entries.optJSONObject(i).optJSONArray("order");
    String[] titles = new String[4];
    int[] years = new int[4];
    int matches = 0;
    Arrays.fill(choices, 0);
    for (int i = 0; i < 4; i++) {
      JSONObject c = cards.optJSONObject(i);
      int pos = c.optInt("initialPosition");
      titles[pos] = c.optString("title");
      years[pos] = c.optInt("year");
      for (int j = 0; j < order.length(); j++)
        if (c.optString("id").equals(order.optString(j)))
          choices[pos] = cards.optJSONObject(j).optInt("year");
      if (choices[pos] == years[pos]) matches++;
    }
    results(
        titles,
        years,
        matches,
        snapshot.optInt("round"),
        "Score   " + me().optInt("score") + " points");
  }

  private void onlineFinal() {
    begin("final", "FINAL SCORE");
    scrollBody();
    String title =
        snapshot.isNull("winner")
            ? "It’s a tie!"
            : snapshot.optString("winner").equals(snapshot.optString("you"))
                ? "You win!"
                : "Opponent wins";
    block(body, title(title, 39), 22);
    playerList(false);
    if (snapshot.optBoolean("forfeit")) block(body, tag("MATCH ENDED BY FORFEIT"), 14);
    else if (!me().optBoolean("ready"))
      block(
          body,
          button("Play a rematch", TEAL, () -> room.send("request_rematch", new JSONObject())),
          20);
    else block(body, tag("REMATCH REQUESTED"), 16);
    block(body, button("Back to packs", WHITE, this::home), 12);
  }

  private long timeLeft() {
    if (solo != null) return solo.deadline - (pausedAt == 0 ? now() : pausedAt);
    if (snapshot == null) return 0;
    return snapshot.optLong(page.equals("countdown") ? "start" : "deadline") + onlineOffset - now();
  }

  private void tick() {
    clock.removeCallbacks(ticker);
    if (!visible) return;
    boolean timed = page.equals("playing") || page.equals("countdown") || page.equals("results");
    long remain = timeLeft();
    if (solo != null && timed && remain <= 0) {
      if (solo.phase.equals("countdown")) {
        solo.phase = "playing";
        solo.deadline = now() + 40000;
        renderSolo();
      } else if (solo.phase.equals("playing")) finishSoloRound(false);
      else if (solo.round == 4) {
        solo.phase = "final";
        prefs.edit().putInt("best_" + solo.pack + (topic.equals("random") ? "" : "_" + topic), Math.max(best(), solo.score)).apply();
        renderSolo();
      } else {
        solo.round++;
        resetHand();
        solo.phase = "countdown";
        solo.deadline = now() + 3000;
        renderSolo();
      }
      return;
    }
    int sec = (int) Math.max(0, (remain + 999) / 1000);
    if (ring != null) ring.seconds(Math.min(40, sec));
    if (countdown != null) countdown.setText(String.valueOf(Math.min(3, sec)));
    soundtrack();
    if (timed)
      clock.postDelayed(ticker, Math.max(16, Math.min(1000, (Math.max(1, remain) - 1) % 1000 + 1)));
  }

  private final Runnable ticker = this::tick;

  private void soundtrack() {
    String track = "";
    if (visible && !muted) {
      if (page.equals("home")) track = "on-air";
      if (page.equals("playing") && timeLeft() > 0)
        track = timeLeft() > 10000 ? "thinking" : "final-ten";
    }
    audio.track(track);
  }

  private void toast(String msg) {
    Toast.makeText(this, msg, Toast.LENGTH_LONG).show();
  }

  @Override
  protected void onResume() {
    super.onResume();
    visible = true;
    if (solo != null && pausedAt != 0) solo.deadline += now() - pausedAt;
    pausedAt = 0;
    tick();
  }

  @Override
  protected void onPause() {
    visible = false;
    if (solo != null) pausedAt = now();
    clock.removeCallbacks(ticker);
    audio.stop();
    super.onPause();
  }

  @Override
  protected void onSaveInstanceState(Bundle state) {
    super.onSaveInstanceState(state);
    state.putString("screen", page);
    Bundle history = new Bundle();
    for (int[] prior : undoStack) history.putIntArray(String.valueOf(history.size()), prior);
    state.putBundle("handHistory", history);
    state.putSerializable("solo", solo);
    state.putLong("pausedAt", pausedAt == 0 ? now() : pausedAt);
    state.putIntArray("choices", choices);
    state.putInt("selected", selected);
    state.putString("verdict", lastVerdict);
    if (room != null) {
      state.putString("token", room.token);
      state.putString("code", room.code);
    }
  }

  @Override
  public void onBackPressed() {
    if (page.equals("home")) {
      super.onBackPressed();
      return;
    }
    if (page.equals("final")
        || page.startsWith("practice")
        || page.equals("soloEntrance")
        || page.equals("onlineMenu")
        || page.equals("waiting")
        || page.equals("lobby")) {
      home();
      return;
    }
    if (leaveDialog != null && leaveDialog.isShowing()) return;
    leaveDialog =
        new AlertDialog.Builder(this)
            .setTitle("Leave this game?")
            .setMessage(
                solo == null
                    ? "Leaving ends your part in this match."
                    : "This run won’t count toward your personal best.")
            .setNegativeButton("Keep playing", null)
            .setPositiveButton("Leave game", (d, w) -> home())
            .show();
  }

  @Override
  protected void onDestroy() {
    if (room != null) {
      if (isChangingConfigurations()) room.disconnect();
      else room.close();
    }
    clock.removeCallbacks(ticker);
    audio.close();
    super.onDestroy();
  }
}
