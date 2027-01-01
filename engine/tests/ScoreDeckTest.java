package net.krz.skriptts;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Collectors;

/** Unit checks for the clock, the fades and the hand-over of scores, run by engine/test.sh. */
public final class ScoreDeckTest {
    private static int failures = 0;

    /** A score with one note on the first tick of every measure, whose pitch is the number of the measure. */
    private static ScoreDeck.Score score(String id, int barTicks, int bars, int intro) {
        ScoreDeck.Note[][] notes = new ScoreDeck.Note[barTicks * bars][];
        for (int bar = 0; bar < bars; bar++) {
            notes[bar * barTicks] = new ScoreDeck.Note[] {new ScoreDeck.Note(id, "music", bar, 1)};
        }
        return new ScoreDeck.Score(id, barTicks, bars, intro, "music", true, notes);
    }

    /** A score with the same note on every tick. */
    private static ScoreDeck.Score drone(String id, String sound, double volume) {
        ScoreDeck.Note[][] notes = new ScoreDeck.Note[40][];
        for (int tick = 0; tick < notes.length; tick++) {
            notes[tick] = new ScoreDeck.Note[] {new ScoreDeck.Note(sound, "music", 1, volume)};
        }
        return new ScoreDeck.Score(id, 10, 4, 0, "music", true, notes);
    }

    /** What the next ticks send, as "tick:sound pitch volume". */
    private static String run(ScoreDeck deck, int ticks) {
        List<String> heard = new ArrayList<>();
        for (int tick = 0; tick < ticks; tick++) {
            for (ScoreDeck.Note n : deck.tick()) {
                heard.add(String.format(Locale.ROOT, "%d:%s%.0f@%.2f", tick, n.sound(), n.pitch(), n.volume()));
            }
        }
        return String.join(" ", heard);
    }

    private static void expect(String what, Object got, Object want) {
        if (want.equals(got)) return;
        failures++;
        System.out.println("FAIL " + what + "\n  want " + want + "\n  got  " + got);
    }

    public static void main(String[] args) {
        ScoreDeck.Score a = score("a", 10, 4, 1);
        ScoreDeck.Score b = score("b", 10, 4, 0);

        ScoreDeck deck = new ScoreDeck();
        deck.play(a, 0, null, 0, 0);
        expect("starts at once in silence, and leaves the introduction out when it repeats",
                run(deck, 75), "0:a0@1.00 10:a1@1.00 20:a2@1.00 30:a3@1.00 40:a1@1.00 50:a2@1.00 60:a3@1.00 70:a1@1.00");
        // Five ticks into a's measure 1.
        deck.play(b, 0, null, 2, 0);
        deck.stop("a", 2, false);
        expect("hands over on the bar line", run(deck, 40),
                "5:a2@1.00 5:b0@0.35 15:a3@0.50 15:b1@0.68 25:b2@1.00 35:b3@1.00");
        expect("the old one is gone", deck.bar("a"), -1);
        expect("where the new one is", deck.bar("b"), 3);

        deck.play(a, 2, null, 2, 0);
        deck.stop("b", 2, false);
        expect("begins where it is told", run(deck, 10), "5:b0@1.00 5:a2@0.35");
        deck.play(b, 0, null, 2, 0);
        deck.stop("a", 2, false);
        expect("turns back in the middle of the fade, without beginning again", run(deck, 30),
                "5:b1@0.81 5:a3@0.51 15:b2@0.94 15:a1@0.26 25:b3@1.00");

        deck.play(a, 0, null, 0, 1);
        deck.stop("b", 1, false);
        expect("one after the other", run(deck, 30), "5:b0@1.00 15:a0@1.00 25:a1@1.00");

        deck.play(b, 0, null, 0, 0);
        deck.stop("b", 2, false);
        expect("one that has not begun never does", run(deck, 10), "5:a2@1.00");
        deck.stop("a", 0, true);
        expect("stops right away", run(deck, 20), "");
        expect("is empty then", deck.isEmpty(), true);

        deck = new ScoreDeck();
        deck.play(a, 3, null, 0, 0);
        run(deck, 3);
        deck.play(b, 0, "a", 0, 0);
        expect("in step with the other, through its repeat", run(deck, 20), "7:a1@1.00 7:b0@1.00 17:a2@1.00 17:b1@1.00"
                .replace("b0", "b1").replace("17:a2@1.00 17:b1", "17:a2@1.00 17:b2"));

        deck = new ScoreDeck();
        deck.play(drone("x", "pad", 0.5), 0, null, 0, 0);
        deck.play(drone("y", "pad", 0.5), 0, "x", 2, 0);
        deck.stop("x", 2, false);
        List<Double> volumes = new ArrayList<>();
        for (int tick = 0; tick < 30; tick++) {
            List<ScoreDeck.Note> due = deck.tick();
            expect("a common note is sent once", due.size(), 1);
            volumes.add(due.get(0).volume());
        }
        expect("and stays as loud as it was", volumes.stream().distinct().collect(Collectors.toList()), List.of(0.5));

        deck = new ScoreDeck();
        deck.play(a, 0, null, 0, 0);
        run(deck, 15);
        Map<String, ScoreDeck.Score> next = Map.of("a", score("a", 10, 8, 0));
        deck.replaceScores(next::get);
        expect("a reload goes on from the same place", run(deck, 20), "5:a2@1.00 15:a3@1.00");
        deck.replaceScores(Map.of("a", score("a", 12, 8, 0))::get);
        expect("but not with measures of another length", deck.isEmpty(), true);

        // A reload in the middle of the introduction stays in the
        // introduction: it has not been played through yet (issue #298).
        deck = new ScoreDeck();
        deck.play(score("a", 10, 8, 4), 0, null, 0, 0);
        run(deck, 15);
        deck.replaceScores(Map.of("a", score("a", 10, 8, 4))::get);
        expect("a reload in the introduction stays there", run(deck, 20), "5:a2@1.00 15:a3@1.00");
        deck.replaceScores(Map.of("a", score("a", 10, 8, 4))::get);
        expect("and a second one does too, up to the repeat", run(deck, 20), "5:a4@1.00 15:a5@1.00");

        // A part that has not begun yet (here: waiting out a delayed
        // start, in a score with no introduction) keeps its measure when
        // a reload gives the score an introduction: it has played nothing,
        // so the introduction is not skipped.
        deck = new ScoreDeck();
        deck.play(score("a", 10, 8, 0), 0, null, 0, 1);
        run(deck, 5);
        deck.replaceScores(Map.of("a", score("a", 10, 8, 4))::get);
        expect("a part that has not begun keeps its introduction", run(deck, 10), "5:a0@1.00");

        // Following a score of another measure length: the same measure
        // number, in the new score's own ticks.
        deck = new ScoreDeck();
        deck.play(score("a", 10, 4, 0), 0, null, 0, 0);
        run(deck, 25);
        deck.play(score("b", 5, 4, 0), 0, "a", 0, 0);
        deck.stop("a", 0, false);
        expect("in the same measure, whatever the tempo", run(deck, 12), "5:b3@1.00 10:b0@1.00");

        // A reload that changes the number of measures, or where the
        // introduction ends, after some repeats: the same place goes on.
        deck = new ScoreDeck();
        deck.play(a, 0, null, 0, 0);
        run(deck, 85);
        deck.replaceScores(Map.of("a", score("a", 10, 9, 0))::get);
        expect("more measures after repeats: the same place", run(deck, 20), "5:a3@1.00 15:a4@1.00");

        deck = new ScoreDeck();
        deck.play(a, 0, null, 0, 0);
        run(deck, 105);
        deck.replaceScores(Map.of("a", score("a", 10, 4, 2))::get);
        expect("a longer introduction after repeats: the same place", run(deck, 20),
                "5:a2@1.00 15:a3@1.00");

        // The lines were shifted by a score of another length in between:
        // following keeps the tick in the measure, not only the measure.
        deck = new ScoreDeck();
        deck.play(score("a", 10, 4, 0), 0, null, 0, 0);
        deck.play(score("c", 7, 4, 0), 0, null, 0, 0);
        run(deck, 25);
        deck.play(score("b", 10, 4, 0), 0, "a", 0, 0);
        deck.stop("a", 0, true);
        deck.stop("c", 0, true);
        expect("in step to the tick when the lines were shifted", run(deck, 20),
                "5:b3@1.00 15:b0@1.00");

        // Past the end of the new score: into its repeating part, never
        // back into the introduction (which is played once only).
        deck = new ScoreDeck();
        deck.play(score("a", 10, 8, 0), 0, null, 0, 0);
        run(deck, 35);
        deck.play(score("b", 10, 4, 1), 0, "a", 0, 0);
        deck.stop("a", 0, true);
        expect("past the end wraps into the repeat, not the introduction", run(deck, 16),
                "5:b1@1.00 15:b2@1.00");

        deck = new ScoreDeck();
        deck.play(score("a", 10, 8, 0), 0, null, 0, 0);
        run(deck, 40);
        deck.replaceScores(Map.of("a", score("a", 10, 4, 1))::get);
        expect("shrinking past the playing measure stays in the repeat", run(deck, 25),
                "0:a1@1.00 10:a2@1.00 20:a3@1.00");

        // A longer introduction on reload, in the second repeat: the
        // introduction does not play again.
        deck = new ScoreDeck();
        deck.play(score("a", 10, 4, 0), 0, null, 0, 0);
        run(deck, 40);
        deck.replaceScores(Map.of("a", score("a", 10, 4, 2))::get);
        expect("a new introduction is not played again on a reload", run(deck, 25),
                "0:a2@1.00 10:a3@1.00 20:a2@1.00");

        deck = new ScoreDeck();
        deck.play(a, 0, null, 0, 0);
        deck.play(score("c", 7, 4, 0), 0, null, 0, 0);
        run(deck, 1);
        deck.stop("a", 0, false);
        expect("the lines are those of the newest measures", run(deck, 20), "6:c1@1.00 13:c2@1.00");

        if (failures > 0) {
            System.out.println(failures + " ScoreDeck checks failed");
            System.exit(1);
        }
        System.out.println("ScoreDeckTest: all checks passed");
    }
}
