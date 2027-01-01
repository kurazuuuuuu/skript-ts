package net.krz.skriptts;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/**
 * The scores one player is hearing, and the clock they share. Everything
 * begins and ends on the bar lines of that clock, which is what lets two
 * scores overlap in time with each other. Free of the server: it is told
 * when a tick passes and answers with the notes to send.
 */
final class ScoreDeck {
    /** How loud a fade-in begins, so that the first beat is heard. */
    static final double ENTRY = 0.35;
    /** Notes softer than this are not worth a packet. */
    static final double INAUDIBLE = 0.005;
    private static final Note[] SILENCE = {};

    /** What to send for one note. */
    record Note(String sound, String category, double pitch, double volume) {
    }

    /**
     * @param barTicks the length of a measure
     * @param bars all measures, the introduction included
     * @param intro the measures that are left out when the score repeats
     * @param hush whether the game's own music is stopped while it plays
     * @param notes the notes of each tick, null where there are none
     */
    record Score(String id, int barTicks, int bars, int intro, String category, boolean hush, Note[][] notes) {
        /** The tick within the score, for a tick counted from its start through all repeats. */
        int tickAt(long played) {
            long intro = (long) this.intro * barTicks;
            long length = (long) bars * barTicks;
            return (int) (played < length ? played : intro + (played - intro) % (length - intro));
        }
    }

    /** One score that sounds, or is about to. */
    private static final class Part {
        Score score;
        /** The tick of the clock on which its first note is due, and the tick of the score it begins with. */
        long start;
        int offset;
        /**
         * Whether the introduction has been played through at least
         * once. It cannot be read off {@code offset} after a reload
         * has rewritten it, so it is kept here (issue #298).
         */
        boolean pastIntro;
        /** Loudness: {@code base} until {@code rampStart}, then in a straight line to {@code target} at {@code rampEnd}. */
        double base;
        double target;
        long rampStart;
        long rampEnd;

        Part(Score score, long start, int offset) {
            this.score = score;
            this.start = start;
            this.offset = offset;
            pastIntro = offset >= (long) score.intro() * score.barTicks();
        }

        double level(long now) {
            if (now < rampStart) return base;
            if (now >= rampEnd) return target;
            return base + (target - base) * (now - rampStart) / (rampEnd - rampStart);
        }

        void ramp(double from, double to, long begin, long ticks) {
            base = from;
            target = to;
            rampStart = begin;
            rampEnd = begin + ticks;
        }

        int tick(long now) {
            return score.tickAt(offset + Math.max(0, now - start));
        }

        boolean isOver(long now) {
            return target == 0 && now >= rampEnd;
        }
    }

    private final Map<String, Part> parts = new LinkedHashMap<>();
    /** Ticks since the deck was made; {@link #tick} plays this one next. */
    private long now;
    /** A bar line of the clock, and the ticks between two of them. */
    private long line;
    private int barTicks = 1;

    boolean isEmpty() {
        return parts.isEmpty();
    }

    /** Whether a score is playing that wants the game's own music stopped. */
    boolean hushes() {
        for (Part part : parts.values()) if (part.score.hush()) return true;
        return false;
    }

    /** The next bar line: now, when this tick is one. */
    private long nextLine() {
        return now + Math.floorMod(line - now, (long) barTicks);
    }

    /**
     * Begin a score on the next bar line, or right away in silence. One
     * that is fading out becomes loud again from where it is.
     *
     * @param follow the id of a score to begin in step with, or null
     */
    void play(Score score, int fromBar, String follow, double fadeInBars, int delayBars) {
        long fade = Math.round(fadeInBars * score.barTicks());
        Part known = parts.get(score.id());
        if (known != null) {
            if (known.target == 0) {
                // Not begun yet: it only has to forget about the end.
                if (now < known.start) known.ramp(1, 1, known.start, 0);
                else known.ramp(known.level(now), 1, now, fade);
            }
            return;
        }
        long start = (parts.isEmpty() ? now : nextLine()) + (long) delayBars * score.barTicks();
        Part other = follow == null ? null : parts.get(follow);
        // In step means the same measure, in this score's own ticks: the
        // other's tick count says nothing here when the measures differ.
        int offset = other != null
                ? followedOffset(score, other.score.tickAt(other.offset + Math.max(0, start - other.start)),
                        other.score.barTicks(), false)
                : Math.floorMod(fromBar, score.bars()) * score.barTicks();
        Part part = new Part(score, start, offset);
        part.ramp(fade > 0 ? ENTRY : 1, 1, start, fade);
        parts.put(score.id(), part);
        // With measures of another length, the lines are from now on those of the newcomer.
        if (parts.size() == 1 || score.barTicks() != barTicks) {
            line = start;
            barTicks = score.barTicks();
        }
    }

    /**
     * Where in {@code score} the place {@code tick} of a score with measures
     * of {@code otherBarTicks} is: the same measure, and the same tick in
     * it in proportion. A measure number past the end wraps into the
     * repeating part, never back into the introduction, which is played
     * once only. With {@code intoRepeat} (a reload of a part that has
     * already been through its introduction) the result is in the
     * repeating part even within the new introduction's measures.
     */
    private static int followedOffset(Score score, int tick, int otherBarTicks, boolean intoRepeat) {
        int bar = tick / otherBarTicks;
        int bars = score.bars();
        int mapped;
        if (intoRepeat && score.intro() < bars) {
            // Already past the introduction once: stay in the repeating
            // part, whatever the new introduction is.
            mapped = score.intro() + Math.floorMod(bar - score.intro(), bars - score.intro());
        } else if (bar < bars) {
            mapped = bar;
        } else if (score.intro() < bars) {
            mapped = score.intro() + Math.floorMod(bar - score.intro(), bars - score.intro());
        } else {
            mapped = Math.floorMod(bar, bars);
        }
        int within = score.barTicks() == otherBarTicks
                ? tick % otherBarTicks
                : (tick % otherBarTicks) * score.barTicks() / otherBarTicks;
        return mapped * score.barTicks() + within;
    }

    /** End a score: from the next bar line on over some measures, or right now. */
    void stop(String id, double fadeOutBars, boolean atOnce) {
        Part part = parts.get(id);
        if (part == null) return;
        if (atOnce || now < part.start) {
            parts.remove(id);
            return;
        }
        if (part.target == 0) return; // it is ending already
        part.ramp(part.level(now), 0, nextLine(), Math.round(fadeOutBars * part.score.barTicks()));
    }

    /** The measure a score is in, or will begin with; -1 when it does not play. */
    int bar(String id) {
        Part part = parts.get(id);
        return part == null ? -1 : part.tick(now) / part.score.barTicks();
    }

    /**
     * Go on with the scores of a new program: each from the same place, if
     * it still has measures of that length, otherwise it ends.
     */
    void replaceScores(Function<String, Score> scores) {
        parts.values().removeIf(part -> {
            Score next = scores.apply(part.score.id());
            if (next == null || next.barTicks() != part.score.barTicks()) return true;
            // From the same measure, and tick in it, whatever the measures
            // and the introduction became: the count of ticks played would
            // land elsewhere once it wraps the new cycle. A part still in
            // its first introduction stays there; only one that has been
            // through it is kept in the repeating part (issue #298).
            boolean begun = now >= part.start;
            long played = part.offset + Math.max(0, now - part.start);
            // A part that has not begun has played nothing yet, whatever
            // it begins with: it keeps its measure number in the new
            // score, introduction included.
            boolean intoRepeat = begun && (part.pastIntro
                    || played >= (long) part.score.intro() * part.score.barTicks());
            int there = followedOffset(next, part.tick(now), part.score.barTicks(), intoRepeat);
            part.score = next;
            part.offset = there;
            part.pastIntro = intoRepeat || there >= (long) next.intro() * next.barTicks();
            if (begun) part.start = now;
            return false;
        });
    }

    /**
     * Let one tick pass: the notes that are due. A note that several scores
     * play at once (the same sound at the same pitch) is sent once, with
     * their loudness added up to at most that of one: what two variations
     * of a piece have in common goes on evenly while they change over.
     */
    List<Note> tick() {
        parts.values().removeIf(part -> part.isOver(now));
        List<Note> due = new ArrayList<>();
        if (parts.size() == 1) {
            for (Part part : parts.values()) collect(part, due);
        } else {
            Map<List<Object>, double[]> merged = new LinkedHashMap<>();
            for (Part part : parts.values()) merge(part, merged);
            merged.forEach((key, sums) -> add(due, (String) key.get(0), (String) key.get(1), (Double) key.get(2),
                    Math.min(sums[0], sums[1])));
        }
        now++;
        return due;
    }

    private Note[] notesNow(Part part) {
        Note[] notes = now < part.start ? null : part.score.notes()[part.tick(now)];
        return notes == null ? SILENCE : notes;
    }

    private void collect(Part part, List<Note> due) {
        double level = part.level(now);
        for (Note n : notesNow(part)) add(due, n.sound(), n.category(), n.pitch(), n.volume() * level);
    }

    /** Add up each note: [0] as loud as it is now, [1] as loud as the score that has it loudest would play it. */
    private void merge(Part part, Map<List<Object>, double[]> merged) {
        double level = part.level(now);
        Map<List<Object>, Double> own = new LinkedHashMap<>();
        for (Note n : notesNow(part)) own.merge(List.of(n.sound(), n.category(), n.pitch()), n.volume(), Double::sum);
        own.forEach((key, volume) -> {
            double[] sums = merged.computeIfAbsent(key, k -> new double[2]);
            sums[0] += volume * level;
            sums[1] = Math.max(sums[1], volume);
        });
    }

    private static void add(List<Note> due, String sound, String category, double pitch, double volume) {
        if (volume >= INAUDIBLE) due.add(new Note(sound, category, pitch, volume));
    }
}
