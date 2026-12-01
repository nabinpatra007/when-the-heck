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
  static final int INK = 0xff28251f,
      PAPER = 0xffffedd0,
      GOLD = 0xfff4b638,
      CORAL = 0xffed774e,
      TEAL = 0xff155c57,
      WHITE = 0xfffff7e6;
  private final Handler clock = new Handler(Looper.getMainLooper());
  private final int[] choices = new int[4];
  private final TextView[] chips = new TextView[4], slots = new TextView[4];
  private String pack, page = "home", waitMessage = "", lastVerdict = "";
  private int selected;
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

  private TextView label(String text, int size, int color, String family, int style) {
    TextView view = new TextView(this);
    view.setText(text);
    view.setTextSize(size);
    view.setTextColor(color);
    view.setTypeface(Typeface.create(family, style));
    view.setIncludeFontPadding(false);
    return view;
  }

  private TextView title(String text, int size) {
    return label(text, size, INK, "serif", Typeface.BOLD);
  }

  private TextView tag(String text) {
    TextView view = label(text, 13, TEAL, "sans-serif-condensed", Typeface.BOLD);
    view.setLetterSpacing(.09f);
    return view;
  }

  private TextView button(String text, int bg, Runnable action) {
    TextView b =
        label(
            text, 17, bg == TEAL || bg == INK ? WHITE : INK, "sans-serif-condensed", Typeface.BOLD);
    b.setGravity(Gravity.CENTER);
    b.setMinHeight(dp(46));
    pad(b, 10, 8);
    b.setBackground(
        new RippleDrawable(ColorStateList.valueOf(0x33000000), plate(bg, 9, true), null));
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
    frame.setBackgroundColor(PAPER);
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
    bar.setBackgroundColor(INK);
    pad(bar, 14, 3);
    TextView name = label(barTitle, 16, GOLD, "sans-serif-condensed", Typeface.BOLD);
    name.setLetterSpacing(.07f);
    half(bar, name, 0);
    mute =
        button(
            "",
            INK,
            () -> {
              muted = !muted;
              prefs.edit().putBoolean("muted", muted).apply();
              muteLabel();
              soundtrack();
            });
    effectsToggle =
        button(
            "",
            INK,
            () -> {
              fxMuted = !fxMuted;
              prefs.edit().putBoolean("fxMuted", fxMuted).apply();
              muteLabel();
            });
    muteLabel();
    bar.addView(mute);
    bar.addView(effectsToggle);
    screen.addView(bar, -1, -2);
    body = column();
    pad(body, 16, 12);
  }

  private void muteLabel() {
    effectsToggle.setText(fxMuted ? "FX off" : "FX on");
    effectsToggle.setContentDescription(fxMuted ? "Unmute answer tones" : "Mute answer tones");
    mute.setText(muted ? "Music off" : "Music on");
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
    return prefs.getInt("best_" + pack, 0);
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
    LinearLayout poster = column();
    pad(poster, 16, 16);
    poster.setGravity(Gravity.CENTER);
    poster.setBackground(plate(GOLD, 18, true));
    block(body, poster, 0);
    ImageView host = new ImageView(this);
    host.setImageResource(com.whentheheck.game.R.drawable.host);
    host.setScaleType(ImageView.ScaleType.FIT_CENTER);
    host.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
    poster.addView(host, -1, dp(128));
    TextView masthead = title("When the Heck?!", 36);
    centered(masthead);
    block(poster, masthead, 4);
    TextView strap = tag("THINK FAST. BEAT THE PAST.");
    centered(strap);
    block(poster, strap, 5);
    block(body, tag("SINGLE PLAYER"), 18);
    block(body, title("Pick your trivia pack", 25), 4);
    LinearLayout packs = row();
    block(body, packs, 10);
    for (String id : new String[] {"india", "world"}) {
      boolean active = id.equals(pack);
      TextView choice =
          button(
              id.equals("india") ? "India" : "Rest of the World",
              active ? TEAL : WHITE,
              () -> {
                pack = id;
                prefs.edit().putString("pack", pack).apply();
                home();
              });
      choice.setSelected(active);
      half(packs, choice, id.equals("india") ? 0 : 8);
    }
    block(
        body,
        label("5 rounds  •  40 seconds each  •  Best " + best() + "/20", 16, INK, "sans-serif", 0),
        12);
    block(body, button("Play solo", CORAL, this::startSolo), 12);
    block(body, button("Play with others online", WHITE, this::onlineMenu), 10);
    soundtrack();
  }

  private void startSolo() {
    try {
      solo = new SoloGame(getAssets().open("offline.tsv"), pack, new Random());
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
    pad(boardHead, 14, 8);
    screen.addView(boardHead, -1, -2);
    LinearLayout line = row();
    block(boardHead, line, 0);
    LinearLayout caption = column();
    half(line, caption, 0);
    block(caption, tag(packName().toUpperCase(Locale.ROOT) + "   •   " + score), 0);
    block(caption, title("Match the years", 25), 2);
    ring = new CountdownRing(this);
    line.addView(ring, dp(58), dp(58));
    prompt = label("", 15, INK, "sans-serif", 0);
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
    pad(body, 14, 0);
    scrollBody();
    for (int i = 0; i < 4; i++) {
      final int pos = i;
      LinearLayout card = row();
      pad(card, 9, 9);
      card.setMinimumHeight(dp(64));
      card.setBackground(plate(WHITE, 9, true));
      block(body, card, 6);
      TextView event = label(titles[i], 17, INK, "sans-serif", Typeface.BOLD);
      half(card, event, 0);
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
              selected = choices[pos];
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
                || e.getAction() == DragEvent.ACTION_DRAG_ENDED)
              v.setBackground(plate(WHITE, 9, true));
            return true;
          });
    }
    LinearLayout foot = column();
    pad(foot, 14, 8);
    screen.addView(foot, -1, -2);
    lock = button("Lock it in", TEAL, this::lockAnswer);
    block(foot, lock, 0);
    paintHand();
  }

  private void assign(int pos, int year) {
    if (!page.equals("playing") || submitting || timeLeft() <= 0) return;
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
      chips[i].setBackground(plate(selected == year ? GOLD : (used ? 0xffe0d5bf : WHITE), 8, true));
      chips[i].setSelected(selected == year);
      slots[i].setText(choices[i] == 0 ? "＋" : String.valueOf(choices[i]));
      slots[i].setBackground(plate(choices[i] == 0 ? PAPER : GOLD, 7, false));
      if (choices[i] != 0) filled++;
    }
    prompt.setText(
        selected == 0
            ? "Hold and drag a year, or tap a year and an event."
            : "Tap the event for " + selected + ".");
    lock.setEnabled(filled == 4 && !submitting);
    lock.setAlpha(lock.isEnabled() ? 1f : .58f);
    lock.setText(
        submitting
            ? "Locking in…"
            : filled == 4 ? "Lock it in" : "Lock it in   ·   " + filled + "/4");
  }

  private void lockAnswer() {
    if (!page.equals("playing") || submitting || timeLeft() <= 0) return;
    for (int pick : choices) if (pick == 0) return;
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
    TextView badge =
        label(
            right ? "✓  All correct!" : "✕  " + matches + " of 4 correct",
            29,
            right ? WHITE : INK,
            "sans-serif-condensed",
            1);
    centered(badge);
    pad(badge, 8, 14);
    badge.setBackground(plate(right ? TEAL : CORAL, 12, true));
    block(body, badge, 4);
    pulseOnce(badge, right, round);
    TextView tally = tag(score);
    centered(tally);
    block(body, tally, 10);
    for (int i = 0; i < 4; i++) {
      TextView answer =
          label(
              (choices[i] == years[i] ? "✓  " : "✕  ") + years[i] + "   " + titles[i],
              16,
              INK,
              "sans-serif",
              0);
      pad(answer, 10, 9);
      answer.setBackground(plate(WHITE, 8, true));
      block(body, answer, 6);
    }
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
    begin("onlineMenu", "ONLINE MULTIPLAYER");
    scrollBody();
    block(body, title("Play a duel", 32), 12);
    block(body, tag("PACK  •  " + packName().toUpperCase(Locale.ROOT)), 8);
    EditText nick = input("Your nickname", prefs.getString("nickname", ""), 20);
    block(body, nick, 16);
    block(body, button("Find a player", CORAL, () -> enterRoom("find_match", nick, null)), 10);
    block(body, button("Create private room", TEAL, () -> enterRoom("create_room", nick, null)), 8);
    EditText code = input("Room code", "", 6);
    code.setInputType(
        android.text.InputType.TYPE_CLASS_TEXT
            | android.text.InputType.TYPE_TEXT_FLAG_CAP_CHARACTERS);
    block(body, code, 22);
    block(body, button("Join room", WHITE, () -> enterRoom("join_room", nick, code)), 8);
    block(body, button("Back to packs", PAPER, this::home), 18);
    soundtrack();
  }

  private EditText input(String hint, String value, int length) {
    EditText edit = new EditText(this);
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
            ? RoomConnection.data("name", name, "pack", pack)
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
        prefs.edit().putInt("best_" + solo.pack, Math.max(best(), solo.score)).apply();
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
