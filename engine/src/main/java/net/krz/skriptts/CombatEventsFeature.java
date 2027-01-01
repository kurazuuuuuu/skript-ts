package net.krz.skriptts;

import org.bukkit.entity.Entity;
import org.bukkit.entity.Player;
import org.bukkit.entity.Projectile;
import org.bukkit.event.EventHandler;
import org.bukkit.event.EventPriority;
import org.bukkit.event.Listener;
import org.bukkit.event.entity.EntityDamageByEntityEvent;
import org.bukkit.event.entity.EntityDamageEvent;
import org.bukkit.event.entity.EntityDamageEvent.DamageModifier;
import org.bukkit.event.entity.EntityDeathEvent;
import org.bukkit.event.entity.ProjectileHitEvent;

import java.util.Locale;
import java.util.Map;
import java.util.WeakHashMap;

import static net.krz.skriptts.Values.*;

/** Combat events: the handlers of its node kinds, the server events it fires, and what only they use. */
final class CombatEventsFeature extends Feature implements Listener {
    /** What setFinalDamage wants the running damage events to take, in the server's points. */
    private final Map<EntityDamageEvent, Double> finalDamage = new WeakHashMap<>();

    CombatEventsFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("setDamage", (stmt, ctx, cont) -> {
            // In hearts, like all health in Skript: half the server's
            // points (probed). The damage expression is settable; the
            // write lands on the live event, so later reads of
            // damageAmount() in the same handler see it and the
            // victim takes the rewritten amount.
            Object v = evalExpr(node(stmt.get("value")), ctx);
            if (ctx.damageEvent != null && v instanceof Number n) {
                ctx.damageEvent.setDamage(n.doubleValue() * 2.0);
            }
            cont.run();
        });
        on.expression("victim", (expr, ctx) -> ctx.victim);
        on.expression("attacker", (expr, ctx) -> ctx.attacker);
        on.expression("damageAmount", (expr, ctx) -> ctx.damageEvent == null
                ? null
                : ctx.damageEvent.getDamage() / 2.0);
        on.expression("finalDamage", (expr, ctx) -> {
            if (ctx.damageEvent == null) return null;
            Double wanted = finalDamage.get(ctx.damageEvent);
            return (wanted == null ? ctx.damageEvent.getFinalDamage() : wanted) / 2.0;
        });
        on.statement("setFinalDamage", (stmt, ctx, cont) -> {
            Object v = evalExpr(node(stmt.get("value")), ctx);
            if (ctx.damageEvent != null && v instanceof Number n && Double.isFinite(n.doubleValue())) {
                finalDamage.put(ctx.damageEvent, Math.max(0, n.doubleValue() * 2.0));
            }
            cont.run();
        });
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

    /**
     * The attacker of a by-entity damage event, in the original's
     * semantics: a projectile damager resolves to its shooter when
     * the shooter is an entity — verified live against the real
     * Skript 2.17.1 (a snow golem's snowballs and a skeleton's
     * arrows both read the shooter as the attacker, the damage
     * "by" filter matches the shooter, and a death by projectile
     * credits the shooter). A projectile from a non-entity source
     * (a dispenser) keeps the projectile itself as the attacker,
     * and any other damager stands as itself.
     */
    private static Entity resolveAttacker(Entity damager) {
        if (damager instanceof Projectile projectile
                && projectile.getShooter() instanceof Entity shooter) {
            return shooter;
        }
        return damager;
    }

    @EventHandler
    public void onDeath(EntityDeathEvent event) {
        // Generalized in phase 22: Skript's death event covers
        // EVERY living entity (the v0 listener took only player
        // deaths). PlayerDeathEvent extends EntityDeathEvent,
        // so this one handler receives both. The victim is the
        // dead entity; the attacker is the damager of its last
        // damage cause when that cause was an entity attack —
        // any entity, matching the original (verified live: a
        // zombie killed by an iron golem read attacker "iron
        // golem"; a command kill read no attacker). A projectile
        // killing blow resolves to the shooter via
        // resolveAttacker (a snow golem shot dead by a skeleton
        // read attacker "skeleton"). The event
        // is not cancellable in Bukkit, so no cancellable is
        // packed (a cancel in a handler is the established
        // no-op, as in the original). For a player victim the
        // player values are set as well, so handlers written
        // against the v0 form keep working.
        org.bukkit.entity.LivingEntity entity = event.getEntity();
        Engine.Ctx ctx = entity instanceof Player player ? baseCtx(player) : new Engine.Ctx();
        ctx.victim = entity;
        if (entity.getLastDamageCause() instanceof EntityDamageByEntityEvent byEntity) {
            ctx.attacker = resolveAttacker(byEntity.getDamager());
        }
        engine.fireEvent("death", ctx, false);
    }

    @EventHandler
    public void onDamage(EntityDamageEvent event) {
        // The bare player / event-player stay unset on purpose:
        // Skript has no player value in a damage event ("There's
        // no player in an on damage event" is a parse error there),
        // so scripts address the participants through the victim
        // and attacker expressions instead.
        Engine.Ctx ctx = new Engine.Ctx();
        ctx.victim = event.getEntity();
        if (event instanceof EntityDamageByEntityEvent byEntity) {
            ctx.attacker = resolveAttacker(byEntity.getDamager());
        }
        ctx.damageEvent = event;
        ctx.cancellable = event;
        engine.fireEvent("damage", ctx, false);
    }

    /**
     * Lets the event take what setFinalDamage asked for, after the
     * handlers of the scripts and nearly all of other plugins. The
     * difference goes into the part for enchantments and the like: armor
     * wears by other parts, and absorption is used up by its own.
     */
    @SuppressWarnings("deprecation") // the parts of the damage have no successor
    @EventHandler(priority = EventPriority.HIGHEST, ignoreCancelled = true)
    public void applyFinalDamage(EntityDamageEvent event) {
        Double wanted = finalDamage.get(event);
        if (wanted == null) return;
        // /kill deals more than the sum below can be exact for.
        if (event.getDamage() > 1e6) event.setDamage(1e6);
        DamageModifier part = event.isApplicable(DamageModifier.MAGIC) ? DamageModifier.MAGIC : DamageModifier.BASE;
        event.setDamage(part, event.getDamage(part) + wanted - event.getFinalDamage());
    }

    @EventHandler
    public void onProjectileHit(ProjectileHitEvent event) {
        // Like the damage listener, the bare player values stay
        // unset: the participants travel as attacker (the
        // shooter, when it is an entity) and victim (the hit
        // entity), and the hit block as the event-block. A block
        // hit has no victim; an entity hit has no block. The
        // Bukkit event is NOT cancellable, so no cancellable is
        // packed — a cancel in a handler is the established
        // no-op, as with respawn.
        Engine.Ctx ctx = new Engine.Ctx();
        if (event.getEntity().getShooter() instanceof Entity shooter) {
            ctx.attacker = shooter;
        }
        ctx.victim = event.getHitEntity();
        ctx.eventBlock = event.getHitBlock();
        engine.fireEvent("projectileHit", ctx, false);
    }
}
