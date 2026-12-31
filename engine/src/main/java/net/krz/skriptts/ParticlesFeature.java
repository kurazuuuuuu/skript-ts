package net.krz.skriptts;

import org.bukkit.Color;
import org.bukkit.FireworkEffect;
import org.bukkit.Location;
import org.bukkit.Particle;
import org.bukkit.entity.Firework;
import org.bukkit.inventory.meta.FireworkMeta;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static net.krz.skriptts.Values.*;

/** Particles: the handlers of its node kinds, and what only they use. */
final class ParticlesFeature extends Feature {
    ParticlesFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("spawnParticle", (stmt, ctx, cont) -> {
            // Engine builtin (particles & fireworks,
            // feedback D): world.spawnParticle with the
            // Bukkit Particle named by the builder-validated
            // string. The name resolves through
            // Particle.valueOf inside a guard: an unknown
            // name (or a particle this call form cannot
            // spawn) logs a warning and does nothing — a
            // visual effect must never crash the script.
            // The count defaults to 1; a count of 0 or less
            // is a no-op. A "DUST" spawn always carries
            // Particle.DustOptions: Paper rejects a data-less
            // DUST spawn ("missing required data class
            // Particle$DustOptions", probed on the sandbox), so
            // dustColor (builder-validated "#RRGGBB", default
            // white) and dustSize (default 1) are supplied even
            // when the script gave neither. They are ignored
            // for every other particle. particleSpeed (Bukkit's
            // `extra`) and particleSpread (the per-axis offset)
            // ride along when given; absent, the plain 3-arg call
            // keeps Bukkit's defaults (extra 1, no spread) exactly
            // as spawnParticle always behaved — probed by packet
            // on the sandbox (velocityOffset 1 plain, 0 shaped).
            Location loc = asLocation(evalExpr(node(stmt.get("location")), ctx));
            int count = stmt.get("count") == null ? 1 : (int) num(stmt.get("count"));
            if (loc != null && loc.getWorld() != null && count > 0) {
                String name = str(stmt.get("particle"));
                try {
                    Particle particle = Particle.valueOf(name);
                    String dustColor = str(stmt.get("dustColor"));
                    double speed = stmt.get("particleSpeed") == null
                            ? 0 : num(stmt.get("particleSpeed"));
                    double spread = stmt.get("particleSpread") == null
                            ? 0 : num(stmt.get("particleSpread"));
                    boolean hasMotion = stmt.get("particleSpeed") != null
                            || stmt.get("particleSpread") != null;
                    if (particle == Particle.DUST) {
                        Color color = dustColor == null ? Color.WHITE : parseHexColor(dustColor);
                        if (color == null) color = Color.WHITE;
                        double size = stmt.get("dustSize") == null ? 1 : num(stmt.get("dustSize"));
                        loc.getWorld().spawnParticle(particle, loc, count, spread, spread, spread,
                                speed, new Particle.DustOptions(color, (float) size));
                    } else if (hasMotion) {
                        // The builder fills a missing speed with 1
                        // (the plain-call default); belt and braces
                        // for hand-written IR.
                        double plainSpeed = stmt.get("particleSpeed") == null
                                ? 1 : speed;
                        loc.getWorld().spawnParticle(particle, loc, count, spread, spread, spread,
                                plainSpeed, null);
                    } else {
                        loc.getWorld().spawnParticle(particle, loc, count);
                    }
                } catch (RuntimeException e) {
                    logger.warning("skript-ts: cannot spawn particle '" + name + "': " + e.getMessage());
                }
            }
            cont.run();
        });
        on.statement("spawnParticles", (stmt, ctx, cont) -> {
            // One frame of a shape: the centre is evaluated ONCE
            // (the whole frame shares it, so a moving player cannot
            // tear the shape mid-frame), then one spawnParticle
            // call per baked point offset — the same packets, in
            // the same order, the one-statement-per-particle form
            // sent. Points are [x, y, z] builder literals; dust,
            // when present, aligns with them (white size-1 dust
            // where an entry is missing, and for every point when
            // no dust was given — Paper rejects data-less DUST).
            // Speed/spread absent keep the plain-call defaults
            // (speed 1, or 0 for DUST; spread 0); the shape
            // builders always send both (0 unless asked).
            Location center = asLocation(evalExpr(node(stmt.get("location")), ctx));
            int count = stmt.get("count") == null ? 1 : (int) num(stmt.get("count"));
            if (center != null && center.getWorld() != null && count > 0) {
                String name = str(stmt.get("particle"));
                try {
                    Particle particle = Particle.valueOf(name);
                    double speed = stmt.get("particleSpeed") == null
                            ? (particle == Particle.DUST ? 0 : 1)
                            : num(stmt.get("particleSpeed"));
                    double spread = stmt.get("particleSpread") == null
                            ? 0 : num(stmt.get("particleSpread"));
                    List<Object> dusts = list(stmt.get("dust"));
                    List<Object> points = list(stmt.get("points"));
                    for (int index = 0; index < points.size(); index++) {
                        List<Object> point = list(points.get(index));
                        if (point.size() < 3) continue;
                        Location at = center.clone().add(
                                num(point.get(0)), num(point.get(1)), num(point.get(2)));
                        if (particle == Particle.DUST) {
                            Color color = Color.WHITE;
                            double size = 1;
                            if (index < dusts.size()
                                    && dusts.get(index) instanceof Map) {
                                Map<String, Object> dust = node(dusts.get(index));
                                Color parsed = parseHexColor(str(dust.get("color")));
                                if (parsed != null) color = parsed;
                                if (dust.get("size") != null) size = num(dust.get("size"));
                            }
                            center.getWorld().spawnParticle(particle, at, count,
                                    spread, spread, spread, speed,
                                    new Particle.DustOptions(color, (float) size));
                        } else {
                            center.getWorld().spawnParticle(particle, at, count,
                                    spread, spread, spread, speed, null);
                        }
                    }
                } catch (RuntimeException e) {
                    logger.warning("skript-ts: cannot spawn particles '" + name + "': " + e.getMessage());
                }
            }
            cont.run();
        });
        on.statement("launchFirework", (stmt, ctx, cont) -> {
            // Engine builtin (particles & fireworks,
            // feedback D): spawn a Firework at the location
            // and apply one FireworkEffect built from the
            // builder-level options. Colors are "#RRGGBB"
            // hex strings; an unparseable color is skipped
            // and no colors at all falls back to a default
            // white. The type defaults to BALL, the flight
            // power defaults to 1 and is clamped to >= 0
            // (and to Bukkit's 255 maximum, which setPower
            // enforces with an exception).
            Location loc = asLocation(evalExpr(node(stmt.get("location")), ctx));
            if (loc != null && loc.getWorld() != null) {
                List<Color> colors = new ArrayList<>();
                for (Object entry : list(stmt.get("colors"))) {
                    if (entry instanceof String s) {
                        Color color = parseHexColor(s);
                        if (color != null) colors.add(color);
                    }
                }
                if (colors.isEmpty()) colors.add(Color.WHITE);
                FireworkEffect.Type type = FireworkEffect.Type.BALL;
                String typeName = str(stmt.get("type"));
                if (typeName != null) {
                    try {
                        type = FireworkEffect.Type.valueOf(typeName);
                    } catch (IllegalArgumentException e) {
                        logger.warning("skript-ts: unknown firework type '" + typeName + "', using BALL");
                    }
                }
                FireworkEffect effect = FireworkEffect.builder()
                        .withColor(colors)
                        .with(type)
                        .flicker(Boolean.TRUE.equals(stmt.get("flicker")))
                        .trail(Boolean.TRUE.equals(stmt.get("trail")))
                        .build();
                int power = stmt.get("power") == null
                        ? 1
                        : Math.max(0, Math.min(255, (int) num(stmt.get("power"))));
                Firework firework = loc.getWorld().spawn(loc, Firework.class);
                FireworkMeta meta = firework.getFireworkMeta();
                meta.addEffect(effect);
                meta.setPower(power);
                firework.setFireworkMeta(meta);
            }
            cont.run();
        });
    }

    /**
     * A "#RRGGBB" hex string as a Bukkit Color (firework
     * effects, feedback D), or null when the string does not
     * parse — the caller skips unparseable colors rather than
     * failing the whole effect.
     */
    private static Color parseHexColor(String s) {
        if (s.length() != 7 || s.charAt(0) != '#') return null;
        try {
            return Color.fromRGB(Integer.parseInt(s.substring(1), 16));
        } catch (NumberFormatException e) {
            return null;
        }
    }
}
