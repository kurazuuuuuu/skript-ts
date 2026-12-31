package net.krz.skriptts;

import org.bukkit.Color;
import org.bukkit.FireworkEffect;
import org.bukkit.Location;
import org.bukkit.Particle;
import org.bukkit.entity.Firework;
import org.bukkit.inventory.meta.FireworkMeta;

import java.util.ArrayList;
import java.util.List;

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
