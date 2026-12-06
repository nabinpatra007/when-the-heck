package com.whentheheck.game;

import java.io.*;
import java.util.*;

/** Device-only solo match. Online rooms always draw and score on the server. */
final class SoloGame implements Serializable {
  private static final long serialVersionUID = 1L;
  static final int ROUNDS = 5, HAND = 4;

  static final class Event implements Serializable {
    private static final long serialVersionUID = 1L;
    final String title;
    final int year;

    Event(String title, int year) {
      this.title = title;
      this.year = year;
    }
  }

  final String pack;
  final Event[][] hands = new Event[ROUNDS][HAND];
  int round, score, lastScore;
  String phase = "countdown";
  long deadline;

  SoloGame(InputStream source, String pack, Random random) throws IOException {
    this(source,pack,"random",random);
  }

  SoloGame(InputStream source, String pack, String topic, Random random) throws IOException {
    this.pack = pack;
    List<Event> available = new ArrayList<>();
    try (BufferedReader reader = new BufferedReader(new InputStreamReader(source, "UTF-8"))) {
      String line;
      while ((line = reader.readLine()) != null) {
        String[] fields = line.split("\t", 4);
        if (pack.equals(fields[0]) && (topic.equals("random") || (fields.length == 4 && fields[3].equals(topic))))
          available.add(new Event(fields[2], Integer.parseInt(fields[1])));
      }
    }
    Collections.shuffle(available, random);
    for (Event[] hand : hands) {
      Set<Integer> years = new HashSet<>();
      Iterator<Event> candidates = available.iterator();
      for (int i = 0; i < HAND && candidates.hasNext(); ) {
        Event event = candidates.next();
        if (years.add(event.year)) {
          hand[i++] = event;
          candidates.remove();
        }
      }
      if (years.size() != HAND) throw new IOException("Insufficient distinct years");
      boolean sorted = true;
      for (int i = 1; i < HAND; i++) sorted &= hand[i - 1].year < hand[i].year;
      if (sorted) Collections.swap(Arrays.asList(hand), 0, 1);
    }
  }

  int[] years() {
    int[] values = new int[HAND];
    for (int i = 0; i < HAND; i++) values[i] = hands[round][i].year;
    Arrays.sort(values);
    return values;
  }

  void finishRound(int[] choices, boolean locked) {
    if (!phase.equals("playing")) return;
    lastScore = 0;
    for (int i = 0; i < HAND; i++) if (locked && choices[i] == hands[round][i].year) lastScore++;
    score += lastScore;
    phase = "results";
  }
}
