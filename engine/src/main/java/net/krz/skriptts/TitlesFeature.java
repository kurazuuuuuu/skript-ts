package net.krz.skriptts;

import net.krz.skriptts.Engine.Ctx;
import net.kyori.adventure.title.Title;
import net.kyori.adventure.title.TitlePart;
import org.bukkit.entity.Player;

import java.time.Duration;

import static net.krz.skriptts.Texts.*;
import static net.krz.skriptts.Values.*;

/** Titles: the handlers of its node kinds, and what only they use. */
final class TitlesFeature extends Feature {
    TitlesFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("sendTitle", (stmt, ctx, cont) -> {
            // Display effects (phase 21): the parts go out
            // in the original's packet order — times,
            // subtitle, title (all probed raw). Timing
            // parts (phase 27, probed on the wire): a part
            // counts only when it evaluates to an actual
            // Timespan (see titleTimingTicks), and if ANY
            // specified part does not, the whole statement
            // sends nothing at all — no times packet and
            // no text parts. When every specified part
            // counts, unspecified parts take the defaults
            // 10 / 70 / 20 ticks the original fills in. A
            // timing-only statement (no title or subtitle
            // part — the original cannot express one) also
            // sends nothing.
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Player target) {
                Long fadeIn = titleTimingTicks(stmt.get("fadeIn"), ctx);
                Long stay = titleTimingTicks(stmt.get("stay"), ctx);
                Long fadeOut = titleTimingTicks(stmt.get("fadeOut"), ctx);
                boolean abort = (stmt.get("fadeIn") != null && fadeIn == null)
                        || (stmt.get("stay") != null && stay == null)
                        || (stmt.get("fadeOut") != null && fadeOut == null);
                if (!abort && (fadeIn != null || stay != null || fadeOut != null)
                        && (stmt.get("title") != null || stmt.get("subtitle") != null)) {
                    long fi = fadeIn != null ? fadeIn : 10;
                    long st = stay != null ? stay : 70;
                    long fo = fadeOut != null ? fadeOut : 20;
                    target.sendTitlePart(TitlePart.TIMES, Title.Times.times(
                            Duration.ofMillis(fi * 50),
                            Duration.ofMillis(st * 50),
                            Duration.ofMillis(fo * 50)));
                }
                if (!abort && stmt.get("subtitle") != null) {
                    target.sendTitlePart(TitlePart.SUBTITLE,
                            LEGACY.deserialize(renderText(node(stmt.get("subtitle")), ctx)));
                }
                if (!abort && stmt.get("title") != null) {
                    target.sendTitlePart(TitlePart.TITLE,
                            LEGACY.deserialize(renderText(node(stmt.get("title")), ctx)));
                }
            }
            cont.run();
        });
        on.statement("sendActionBar", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Player target) {
                target.sendActionBar(LEGACY.deserialize(renderText(node(stmt.get("message")), ctx)));
            }
            cont.run();
        });
        on.statement("clearTitle", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Player target) {
                if (Boolean.TRUE.equals(stmt.get("reset"))) target.resetTitle();
                else target.clearTitle();
            }
            cont.run();
        });
    }

    /**
     * One title timing part as a tick count (phase 27), or
     * null when the part is absent or does not count. Probed
     * against the original: a part counts only when it
     * evaluates to an actual Timespan — a number does NOT
     * count as ticks here (unlike waitFor, where that rule
     * was probed separately), and a valueless part does not
     * count either; the sendTitle case distinguishes the two
     * nulls (an absent part is default-filled, a specified
     * part that does not count aborts the whole statement)
     * and sends a times packet only when at least one part
     * counts. The conversion rounds half DOWN (25 ms → 0
     * ticks, 75 ms → 1 tick, measured on the wire), unlike
     * {@link Timespan#toTicks()} — which rounds half up and
     * serves wait / fishing — so it is computed here from
     * the timespan's fields.
     */
    private Long titleTimingTicks(Object timingNode, Ctx ctx) {
        if (timingNode == null) return null;
        Object value = evalExpr(node(timingNode), ctx);
        if (value instanceof Timespan ts) {
            if (ts.eternal) return Long.MAX_VALUE / 4;
            long ticks = ts.ms / 50;
            long remainder = ts.ms % 50;
            return remainder > 25 ? ticks + 1 : ticks;
        }
        return null;
    }
}
