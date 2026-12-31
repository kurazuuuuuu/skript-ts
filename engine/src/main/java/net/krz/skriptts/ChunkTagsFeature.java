package net.krz.skriptts;

import static net.krz.skriptts.Values.*;

/** Chunk tags: the handlers of its node kinds, and what only they use. */
final class ChunkTagsFeature extends Feature {
    ChunkTagsFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("setChunkTag", (stmt, ctx, cont) -> {
            // Write a hidden tag into the PersistentData-
            // Container of the chunk containing the target
            // (ext-console U2, engine-only, mirroring
            // setItemTag). ChunkTags.chunkOf resolves a
            // location / block target without force-loading
            // its chunk; an unloaded chunk, a non-location
            // target, an invalid key, or a value that is
            // not text / number / boolean is a no-op.
            org.bukkit.Chunk chunk = ChunkTags.chunkOf(evalExpr(node(stmt.get("target")), ctx));
            if (chunk != null) {
                Object value = evalExpr(node(stmt.get("value")), ctx);
                ChunkTags.set(chunk, str(stmt.get("key")), value);
            }
            cont.run();
        });
        on.statement("deleteChunkTag", (stmt, ctx, cont) -> {
            // Remove a hidden chunk tag (ext-console U2,
            // engine-only): same target resolution as
            // setChunkTag; a missing tag is a no-op.
            org.bukkit.Chunk chunk = ChunkTags.chunkOf(evalExpr(node(stmt.get("target")), ctx));
            if (chunk != null) ChunkTags.remove(chunk, str(stmt.get("key")));
            cont.run();
        });
        on.condition("hasChunkTag", (cond, ctx) -> {
            // Chunk tags (ext-console U2, engine-only):
            // false for a missing tag, a non-location
            // target, and an unloaded chunk.
            org.bukkit.Chunk chunk = ChunkTags.chunkOf(evalExpr(node(cond.get("target")), ctx));
            return chunk != null && ChunkTags.has(chunk, str(cond.get("key")));
        });
        on.expression("chunkTag", (expr, ctx) -> {
            // Chunk tags (ext-console U2, engine-only): the
            // tag value from the PDC of the chunk containing
            // the target — or no value when the tag is
            // missing, the target is not location-like, or
            // the chunk is not loaded (chunkOf never loads).
            org.bukkit.Chunk chunk = ChunkTags.chunkOf(evalExpr(node(expr.get("target")), ctx));
            return chunk == null ? null : ChunkTags.get(chunk, str(expr.get("key")));
        });
    }
}
