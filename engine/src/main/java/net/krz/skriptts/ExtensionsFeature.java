package net.krz.skriptts;

import net.krz.skriptts.Engine.Ctx;
import net.krz.skriptts.Engine.EventResults;
import org.bukkit.Location;
import org.bukkit.World;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static net.krz.skriptts.Texts.*;
import static net.krz.skriptts.Values.*;

/** Extensions: the handlers of its node kinds, and what only they use. */
final class ExtensionsFeature extends Feature {
    ExtensionsFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("extStmt", (stmt, ctx, cont) -> {
            String id = str(stmt.get("id"));
            net.krz.skriptts.api.StatementHandler h = engine.extensions == null ? null : engine.extensions.statement(id);
            if (h == null) {
                logger.warning("skript-ts: no handler for extension statement '" + id + "'");
            } else {
                try {
                    h.run(new ExtCall(id, stmt, ctx));
                } catch (RuntimeException e) {
                    logger.warning("skript-ts: extension statement '" + id + "' failed: " + e);
                }
            }
            cont.run();
        });
        on.condition("extCond", (cond, ctx) -> {
            String id = str(cond.get("id"));
            net.krz.skriptts.api.ConditionHandler h = engine.extensions == null ? null : engine.extensions.condition(id);
            if (h == null) {
                logger.warning("skript-ts: no handler for extension condition '" + id + "'");
                return false;
            }
            try {
                return h.test(new ExtCall(id, cond, ctx));
            } catch (RuntimeException e) {
                logger.warning("skript-ts: extension condition '" + id + "' failed: " + e);
                return false;
            }
        });
        on.expression("extExpr", (expr, ctx) -> evalExtension(expr, ctx));
    }

    // ------------------------------------------------------------------
    // Extensions (docs/extensions.md)
    // ------------------------------------------------------------------

    private Object evalExtension(Map<String, Object> expr, Ctx ctx) {
        String id = str(expr.get("id"));
        net.krz.skriptts.api.ExpressionHandler h = engine.extensions == null ? null : engine.extensions.expression(id);
        if (h == null) {
            logger.warning("skript-ts: no handler for extension expression '" + id + "'");
            return null;
        }
        Object value;
        try {
            value = h.eval(new ExtCall(id, expr, ctx));
        } catch (RuntimeException e) {
            logger.warning("skript-ts: extension expression '" + id + "' failed: " + e);
            return null;
        }
        // The engine's numbers are Doubles; any other Number from a
        // handler is normalized so comparisons and arithmetic work.
        if (value instanceof Number n && !(value instanceof Double)) return n.doubleValue();
        return value;
    }

    /** One evaluation of an extension node, handed to its handler. */
    private final class ExtCall implements net.krz.skriptts.api.Call {
        private final String id;
        private final Map<?, ?> args;
        private final Ctx ctx;

        ExtCall(String id, Map<String, Object> node, Ctx ctx) {
            this.id = id;
            this.args = node.get("args") instanceof Map<?, ?> m ? m : Map.of();
            this.ctx = ctx;
        }

        @Override
        public String id() {
            return id;
        }

        @Override
        public boolean has(String arg) {
            return args.containsKey(arg);
        }

        @Override
        public Object value(String arg) {
            Object raw = args.get(arg);
            if (raw instanceof Map<?, ?> m) {
                boolean text = "string".equals(m.get("kind")) || "format".equals(m.get("kind"));
                return text ? engine.renderForExtension(node(raw), ctx) : evalExpr(node(raw), ctx);
            }
            if (raw instanceof Number n) return n.doubleValue();
            return raw;
        }

        @Override
        public String text(String arg) {
            // The value as a text, through value() alone, so an
            // argument is evaluated once however it is read. A text
            // expression (a literal or a format) is rendered by
            // value() the way builtin text slots render it, codes at
            // the very end dropped (renderForExtension); any other
            // expression is its value as it stands, so a missing
            // value is "", not "<none>", and a value's own trailing
            // codes are kept whole (issue #235). Plugin text
            // arguments go through the same value() (PluginCall).
            Object v = value(arg);
            if (v != null) return stringify(v);
            return args.get(arg) instanceof Map<?, ?> ? "" : null;
        }

        @Override
        public Double number(String arg) {
            return value(arg) instanceof Number n ? n.doubleValue() : null;
        }

        @Override
        public Boolean bool(String arg) {
            return value(arg) instanceof Boolean b ? b : null;
        }

        @Override
        public Player player(String arg) {
            return value(arg) instanceof Player p ? p : null;
        }

        @Override
        public Entity entity(String arg) {
            return value(arg) instanceof Entity e ? e : null;
        }

        @Override
        public Location location(String arg) {
            return asLocation(value(arg));
        }

        @Override
        public ItemStack item(String arg) {
            // A bare item name materializes to its stack of one;
            // a stack passes through, anything else is no item.
            Object v = value(arg);
            return v instanceof ItemStack i ? i : v instanceof String s ? Items.itemNameStack(s) : null;
        }

        @Override
        public World world(String arg) {
            return value(arg) instanceof World w ? w : null;
        }

        @Override
        public List<String> textList(String arg) {
            if (!(args.get(arg) instanceof List<?> raw)) return null;
            List<String> out = new ArrayList<>();
            for (Object v : raw) {
                if (!(v instanceof String s)) return null;
                out.add(s);
            }
            return java.util.Collections.unmodifiableList(out);
        }

        @Override
        public net.krz.skriptts.api.Template template(String arg) {
            Object raw = args.get(arg);
            if (raw == null) return null;
            List<String> literals = new ArrayList<>();
            List<Object> values = new ArrayList<>();
            StringBuilder current = new StringBuilder();
            if (raw instanceof Map<?, ?> m && "format".equals(kind(node(m)))) {
                // Literal parts are the author's text; every
                // expression part becomes one hole (the dbExecute
                // rule, phase 8).
                for (Object part : list(m.get("parts"))) {
                    if (part instanceof String s) {
                        current.append(s);
                    } else if (part instanceof Map<?, ?>) {
                        literals.add(current.toString());
                        current.setLength(0);
                        values.add(evalExpr(node(part), ctx));
                    }
                }
            } else if (raw instanceof Map<?, ?> m && "string".equals(kind(node(m)))) {
                current.append(str(m.get("value")));
            } else if (raw instanceof Map<?, ?> m) {
                // Any other text expression supplies the text as a whole.
                current.append(stringify(evalExpr(node(m), ctx)));
            } else {
                current.append(String.valueOf(raw));
            }
            literals.add(current.toString());
            List<String> fixedLiterals = List.copyOf(literals);
            List<Object> fixedValues = java.util.Collections.unmodifiableList(values);
            return new net.krz.skriptts.api.Template() {
                @Override
                public String join(String hole) {
                    return String.join(hole, fixedLiterals);
                }

                @Override
                public List<Object> values() {
                    return fixedValues;
                }

                @Override
                public List<Object> parameters() {
                    List<Object> parameters = new ArrayList<>();
                    for (Object value : fixedValues) {
                        boolean asItIs = value == null || value instanceof String || value instanceof Number
                                || value instanceof Boolean;
                        parameters.add(asItIs ? value : stringify(value));
                    }
                    return parameters;
                }
            };
        }

        @Override
        public net.krz.skriptts.api.VariableRef variable(String arg) {
            if (!(args.get(arg) instanceof Map<?, ?> m) || !"variable".equals(kind(node(m)))) return null;
            String key = varKey(node(m), ctx);
            return new net.krz.skriptts.api.VariableRef() {
                @Override
                public String name() {
                    return key;
                }

                @Override
                public Object get() {
                    return engine.variables.get(key);
                }

                @Override
                public void set(Object value) {
                    engine.variables.set(key, stored(value));
                }

                @Override
                public void setWithEntries(Object value, Map<String, Object> entries) {
                    Map<String, Object> cells = new java.util.LinkedHashMap<>();
                    entries.forEach((name, entry) -> {
                        StringBuilder cell = new StringBuilder(key);
                        for (String index : name.split("::", -1)) cell.append("::").append(engine.indexSegment(index));
                        cells.put(cell.toString(), stored(entry));
                    });
                    engine.variables.removePrefix(key + "::");
                    engine.variables.setAll(cells);
                    set(value);
                }

                /** Scripts know one kind of number. */
                private static Object stored(Object value) {
                    return value instanceof Number n && !(value instanceof Double) ? n.doubleValue() : value;
                }
            };
        }

        @Override
        public Player eventPlayer() {
            return ctx.player;
        }

        @Override
        public Object eventValue(String key) {
            return ctx.extValues.get(key);
        }

        @Override
        public void setEventResult(String key, Object value) {
            EventResults r = ctx.extResults;
            if (r == null || !r.open || key == null) return;
            if (value == null) {
                r.map.remove(key);
            } else {
                r.map.put(key, value);
            }
        }
    }
}
