package net.krz.skriptts;

import org.bukkit.Location;
import org.bukkit.Material;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static net.krz.skriptts.Values.*;

/** Paint: the handlers of its node kinds, and what only they use. */
final class PaintFeature extends Feature {
    PaintFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("paint", (stmt, ctx, cont) -> {
            // Bulk-write a shape with a fill's materials
            // (world paint family). Shape and fill are
            // runtime-only values; a missing value on either
            // side — or a replace item that resolves to no
            // material — makes the statement a no-op, so a
            // restricted paint never degrades into an
            // unrestricted one.
            Object shape = evalExpr(node(stmt.get("shape")), ctx);
            Object fill = evalExpr(node(stmt.get("fill")), ctx);
            boolean hasReplace = stmt.get("replace") != null;
            Material replaceOnly =
                    hasReplace ? engine.materialOf(evalExpr(node(stmt.get("replace")), ctx)) : null;
            if (shape instanceof Paint.Shape s
                    && fill instanceof Paint.Fill f
                    && (!hasReplace || replaceOnly != null)) {
                Paint.apply(s, f, replaceOnly);
            }
            cont.run();
        });
        // A corner or center with no world makes the shape
        // valueless: painting writes in the anchor's world, so a
        // worldless corner would otherwise borrow it (issue #283).
        on.expression("cuboidShape", (expr, ctx) -> {
            Object a = evalExpr(node(expr.get("from")), ctx);
            Object b = evalExpr(node(expr.get("to")), ctx);
            return a instanceof Location la && la.getWorld() != null
                    && b instanceof Location lb && lb.getWorld() != null
                    ? new Paint.Cuboid(la, lb)
                    : null;
        });
        on.expression("sphereShape", (expr, ctx) -> {
            Object c = evalExpr(node(expr.get("center")), ctx);
            Object r = evalExpr(node(expr.get("radius")), ctx);
            return c instanceof Location lc && lc.getWorld() != null && r instanceof Number rn
                    ? new Paint.Sphere(lc, rn.doubleValue())
                    : null;
        });
        on.expression("cylinderShape", (expr, ctx) -> {
            Object c = evalExpr(node(expr.get("center")), ctx);
            Object r = evalExpr(node(expr.get("radius")), ctx);
            Object h = evalExpr(node(expr.get("height")), ctx);
            return c instanceof Location lc && lc.getWorld() != null && r instanceof Number rn && h instanceof Number hn
                    ? new Paint.Cylinder(lc, rn.doubleValue(), hn.doubleValue())
                    : null;
        });
        on.expression("lineShape", (expr, ctx) -> {
            Object a = evalExpr(node(expr.get("from")), ctx);
            Object b = evalExpr(node(expr.get("to")), ctx);
            return a instanceof Location la && la.getWorld() != null
                    && b instanceof Location lb && lb.getWorld() != null
                    ? new Paint.Line(la, lb)
                    : null;
        });
        on.expression("uniformFill", (expr, ctx) -> new Paint.Uniform(engine.materialOf(evalExpr(node(expr.get("item")), ctx))));
        on.expression("mixFill", (expr, ctx) -> {
            // Entries whose item resolves to no material are
            // dropped; with none left the fill has no value.
            List<Paint.Mix.Part> parts = new ArrayList<>();
            for (Object entryObj : list(expr.get("entries"))) {
                Map<String, Object> entry = node(entryObj);
                Material m = engine.materialOf(evalExpr(node(entry.get("item")), ctx));
                double w = entry.get("weight") instanceof Number wn ? wn.doubleValue() : 0;
                if (m != null && w > 0) parts.add(new Paint.Mix.Part(m, w));
            }
            return parts.isEmpty()
                    ? null
                    : new Paint.Mix(parts, seedOf(expr.get("seed")));
        });
        on.expression("noiseFill", (expr, ctx) -> {
            Material base = engine.materialOf(evalExpr(node(expr.get("base")), ctx));
            Material spot = engine.materialOf(evalExpr(node(expr.get("spot")), ctx));
            double scale = expr.get("scale") instanceof Number sn ? sn.doubleValue() : 4;
            double amount = expr.get("amount") instanceof Number an ? an.doubleValue() : 0.5;
            return base == null && spot == null
                    ? null
                    : new Paint.Noise(base, spot, scale, amount, seedOf(expr.get("seed")));
        });
    }

    /** A fill seed from an IR number field, truncated to a long (world paint family). */
    private static long seedOf(Object value) {
        return value instanceof Number n ? (long) n.doubleValue() : 0;
    }
}
