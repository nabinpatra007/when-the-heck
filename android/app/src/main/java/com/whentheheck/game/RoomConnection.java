package com.whentheheck.game;

import android.os.Handler;
import android.os.Looper;
import io.socket.client.IO;
import io.socket.client.Socket;
import java.net.URI;
import org.json.*;

final class RoomConnection {
  static final String HOST = "https://when-the-heck-production.up.railway.app";

  interface Listener {
    void receive(String event, JSONObject data);
  }

  private final Socket socket;
  private final Handler ui = new Handler(Looper.getMainLooper());
  private final Listener listener;
  private final String action;
  private final JSONObject entry;
  String code = "", token = "";
  private boolean closed;
  private static final String[] EVENTS = {
    "room_created",
    "queued",
    "game_error",
    "room_updated",
    "player_joined",
    "match_found",
    "countdown_started",
    "round_started",
    "opponent_submitted",
    "submission_accepted",
    "round_ended",
    "scores_updated",
    "match_ended",
    "player_disconnected"
  };

  RoomConnection(String action, JSONObject entry, Listener listener) {
    this.action = action;
    this.entry = entry;
    this.listener = listener;
    IO.Options options = new IO.Options();
    options.forceNew = true;
    socket = IO.socket(URI.create(HOST), options);
    socket.on(
        Socket.EVENT_CONNECT,
        args ->
            post(
                () -> {
                  if (token.isEmpty()) send(this.action, this.entry);
                  else send("reconnect_player", data("code", code, "token", token));
                }));
    socket.on(Socket.EVENT_DISCONNECT, args -> notify("link_lost", new JSONObject()));
    socket.on(Socket.EVENT_CONNECT_ERROR, args -> notify("link_lost", new JSONObject()));
    for (String event : EVENTS)
      socket.on(
          event,
          args -> {
            JSONObject payload =
                args.length > 0 && args[0] instanceof JSONObject
                    ? (JSONObject) args[0]
                    : new JSONObject();
            notify(event, payload);
          });
  }

  void connect() {
    socket.connect();
  }

  private void post(Runnable callback) {
    ui.post(
        () -> {
          if (!closed) callback.run();
        });
  }

  private void notify(String event, JSONObject data) {
    post(
        () -> {
          if (event.equals("room_created")) {
            code = data.optString("code");
            token = data.optString("token");
          }
          listener.receive(event, data);
        });
  }

  boolean send(String event, JSONObject data) {
    if (!socket.connected() || closed) return false;
    socket.emit(event, data);
    return true;
  }

  void close() {
    send("leave_room", new JSONObject());
    disconnect();
  }

  void disconnect() {
    closed = true;
    socket.off();
    socket.disconnect();
  }

  static JSONObject data(Object... pairs) {
    JSONObject obj = new JSONObject();
    try {
      for (int i = 0; i < pairs.length; i += 2) obj.put((String) pairs[i], pairs[i + 1]);
    } catch (JSONException impossible) {
      throw new IllegalArgumentException(impossible);
    }
    return obj;
  }
}
