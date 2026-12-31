package net.krz.skriptts;

import org.bukkit.event.entity.EntityDamageEvent;

import java.util.Locale;

import static net.krz.skriptts.Values.*;

/** Combat events: the handlers of its node kinds, and what only they use. */
final class CombatEventsFeature extends Feature {
    CombatEventsFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("setDamage", (stmt, ctx, cont) -> {
            // The damage expression is settable in Skript; the
            // write lands on the live event, so later reads of
            // damageAmount() in the same handler see it and the
            // victim takes the rewritten amount.
            Object v = evalExpr(node(stmt.get("value")), ctx);
            if (ctx.damageEvent != null && v instanceof Number n) {
                ctx.damageEvent.setDamage(n.doubleValue());
            }
            cont.run();
        });
        on.expression("victim", (expr, ctx) -> ctx.victim);
        on.expression("attacker", (expr, ctx) -> ctx.attacker);
        on.expression("damageAmount", (expr, ctx) -> ctx.damageEvent == null ? null : ctx.damageEvent.getDamage());
        on.expression("damageCause", (expr, ctx) -> ctx.damageEvent == null
                ? null
                : damageCauseName(ctx.damageEvent.getCause()));
    }

    /**
     * A damage cause in Skript's printed form. Most causes read
     * as their lowercase name ("fall", "lava", "drowning"), but
     * Skript's names are not a mechanical transform of Bukkit's:
     * ENTITY_ATTACK prints as "attack" (verified live against the
     * real Skript 2.17.1) and FIRE_TICK as "burning" (the form
     * Skript's own documentation examples use). Only "attack" is
     * pinned by a behavior test in this subset.
     */
    private static String damageCauseName(EntityDamageEvent.DamageCause cause) {
        return switch (cause) {
            case ENTITY_ATTACK -> "attack";
            case FIRE_TICK -> "burning";
            default -> cause.name().toLowerCase(Locale.ROOT).replace('_', ' ');
        };
    }
}
