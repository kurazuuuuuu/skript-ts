package net.krz.skriptts;

import net.krz.skriptts.Engine.Ctx;
import org.bukkit.Location;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Interaction;

import java.util.List;
import java.util.Map;

import static net.krz.skriptts.Entities.*;
import static net.krz.skriptts.Texts.*;
import static net.krz.skriptts.Values.*;

/** Interaction entities: the boxes players click. The clicks themselves are the right click and damage events. */
final class InteractionsFeature extends Feature {
    InteractionsFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("spawnInteraction", (stmt, ctx, cont) -> {
            Location at = asLocation(evalExpr(node(stmt.get("at")), ctx));
            // Without a location the original has no last spawned entity afterwards.
            engine.lastSpawned = at == null || at.getWorld() == null
                    ? null
                    : at.getWorld().spawn(at, Interaction.class);
            apply(list(stmt.get("props")), only(Interaction.class, engine.lastSpawned), ctx);
            cont.run();
        });
        on.statement("setInteraction", (stmt, ctx, cont) -> {
            apply(list(stmt.get("props")), targets(stmt, ctx), ctx);
            cont.run();
        });
        on.statement("removeInteraction", (stmt, ctx, cont) -> {
            targets(stmt, ctx).forEach(Entity::remove);
            cont.run();
        });
        on.expression("interactionsTagged", (expr, ctx) -> {
            List<Interaction> found = tagged(Interaction.class, evalExpr(node(expr.get("tag")), ctx));
            return found.isEmpty() ? null : found;
        });
        on.expression("interactionTagged", (expr, ctx) -> {
            List<Interaction> found = tagged(Interaction.class, evalExpr(node(expr.get("tag")), ctx));
            return found.isEmpty() ? null : found.get(0);
        });
    }

    private List<Interaction> targets(Map<String, Object> stmt, Ctx ctx) {
        return only(Interaction.class, evalExpr(node(stmt.get("target")), ctx));
    }

    private void apply(List<Object> props, List<Interaction> boxes, Ctx ctx) {
        for (Object o : props) {
            Map<String, Object> prop = node(o);
            switch (str(prop.get("prop"))) {
                case "width" -> {
                    Float width = length(prop, ctx);
                    if (width != null) for (Interaction box : boxes) box.setInteractionWidth(width);
                }
                case "height" -> {
                    Float height = length(prop, ctx);
                    if (height != null) for (Interaction box : boxes) box.setInteractionHeight(height);
                }
                case "responsive" -> {
                    boolean responsive = Boolean.TRUE.equals(prop.get("value"));
                    for (Interaction box : boxes) box.setResponsive(responsive);
                }
                case "persistent" -> {
                    boolean persistent = Boolean.TRUE.equals(prop.get("value"));
                    for (Interaction box : boxes) box.setPersistent(persistent);
                }
                case "tag" -> {
                    if (evalExpr(node(prop.get("value")), ctx) instanceof String tag) {
                        for (Interaction box : boxes) box.addScoreboardTag(tag);
                    }
                }
                default -> logger.warning("skript-ts: unknown interaction property '" + prop.get("prop") + "'");
            }
        }
    }

    /** At least 0, or null for what is no number; NaN and infinity are kept (measured on Skript 2.17.1). */
    private Float length(Map<String, Object> prop, Ctx ctx) {
        return evalExpr(node(prop.get("value")), ctx) instanceof Number n ? Math.max(0f, n.floatValue()) : null;
    }
}
