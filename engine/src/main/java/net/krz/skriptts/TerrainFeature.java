package net.krz.skriptts;

import org.bukkit.Bukkit;
import org.bukkit.HeightMap;
import org.bukkit.Location;
import org.bukkit.NamespacedKey;
import org.bukkit.World;

import java.util.List;
import java.util.Map;

import static net.krz.skriptts.Values.*;

/** Reading the terrain: the height of the ground and the biome, never loading a chunk. */
final class TerrainFeature extends Feature {
    /** The biomes that Skript 2.17.1 does not call by their Minecraft name (measured for all of 1.21.11). */
    private static final Map<String, String> BIOME_NAMES = Map.of(
            "badlands", "mesa",
            "dark_forest", "roofed forest",
            "ice_spikes", "ice plains spikes",
            "mushroom_fields", "mushroom island",
            "snowy_beach", "cold beach",
            "snowy_taiga", "cold taiga",
            "swamp", "swampland",
            "the_end", "sky",
            "the_void", "void");

    TerrainFeature(Engine engine) {
        super(engine);
    }

    /** The height to stand at in a column, the leaves counted or not. */
    private Double surfaceY(java.util.Map<String, Object> expr, Engine.Ctx ctx, HeightMap heightMap) {
        if (!(evalExpr(node(expr.get("x")), ctx) instanceof Number nx)
                || !(evalExpr(node(expr.get("z")), ctx) instanceof Number nz)) {
            return null;
        }
        World world;
        if (expr.get("world") == null) {
            List<World> worlds = Bukkit.getWorlds();
            world = worlds.isEmpty() ? null : worlds.get(0);
        } else {
            world = evalExpr(node(expr.get("world")), ctx) instanceof World w ? w : null;
        }
        if (world == null) return null;
        int x = Location.locToBlock(nx.doubleValue());
        int z = Location.locToBlock(nz.doubleValue());
        if (!world.isChunkLoaded(x >> 4, z >> 4)) return null;
        return (double) world.getHighestBlockYAt(x, z, heightMap) + 1;
    }

    @Override
    void register(Kinds on) {
        on.expression("surfaceY", (expr, ctx) -> surfaceY(expr, ctx, HeightMap.MOTION_BLOCKING));
        on.expression("surfaceYNoLeaves", (expr, ctx) -> surfaceY(expr, ctx, HeightMap.MOTION_BLOCKING_NO_LEAVES));
        on.expression("biomeOf", (expr, ctx) -> {
            Location at = asLocation(evalExpr(node(expr.get("target")), ctx));
            if (at == null || !at.isWorldLoaded()) return null;
            // The server works out the biome of a chunk that is not loaded.
            NamespacedKey key = at.getWorld().getBiome(at).getKey();
            if (!key.getNamespace().equals(NamespacedKey.MINECRAFT)) return key.toString();
            String name = key.getKey();
            return BIOME_NAMES.getOrDefault(name, name.replace('_', ' '));
        });
    }
}
