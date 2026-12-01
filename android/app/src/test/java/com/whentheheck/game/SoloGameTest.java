package com.whentheheck.game;

import static org.junit.Assert.*;

import java.io.*;
import java.util.*;
import org.junit.Test;

public class SoloGameTest {
  private SoloGame game(String pack, int seed) throws IOException {
    return new SoloGame(new FileInputStream("src/main/assets/offline.tsv"), pack, new Random(seed));
  }

  @Test
  public void bothPacksDealFiveNonRepeatingHandsWithDistinctYears() throws Exception {
    for (String pack : Arrays.asList("india", "world")) {
      for (int seed = 0; seed < 40; seed++) {
        SoloGame match = game(pack, seed);
        Set<String> titles = new HashSet<>();
        for (SoloGame.Event[] hand : match.hands) {
          Set<Integer> years = new HashSet<>();
          for (SoloGame.Event event : hand) {
            assertTrue(titles.add(event.title));
            assertTrue(years.add(event.year));
          }
        }
        assertEquals(20, titles.size());
      }
    }
  }

  @Test
  public void aLockScoresOnlyCorrectMatchesAndCannotScoreTwice() throws Exception {
    SoloGame match = game("india", 0);
    match.phase = "playing";
    int[] choices = Arrays.stream(match.hands[0]).mapToInt(event -> event.year).toArray();
    int first = choices[0];
    choices[0] = choices[1];
    choices[1] = first;
    match.finishRound(choices, true);
    match.finishRound(choices, true);
    assertEquals(2, match.score);
    match.round++;
    match.phase = "playing";
    match.finishRound(choices, false);
    assertEquals(0, match.lastScore);
    assertEquals(2, match.score);
  }

  @Test
  public void aPerfectGameScoresTwentyAndSurvivesRecreation() throws Exception {
    SoloGame match = game("world", 1);
    for (int i = 0; i < 5; i++) {
      match.round = i;
      match.phase = "playing";
      int[] choices = Arrays.stream(match.hands[i]).mapToInt(event -> event.year).toArray();
      match.finishRound(choices, true);
    }
    ByteArrayOutputStream out = new ByteArrayOutputStream();
    new ObjectOutputStream(out).writeObject(match);
    SoloGame restored =
        (SoloGame) new ObjectInputStream(new ByteArrayInputStream(out.toByteArray())).readObject();
    assertEquals(20, restored.score);
    assertEquals("world", restored.pack);
    assertArrayEquals(match.years(), restored.years());
  }
}
