package net.krz.skriptts;

import net.krz.skriptts.Engine.Ctx;
import net.krz.skriptts.Engine.Store;
import org.bukkit.Location;
import org.bukkit.block.Block;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;

import static net.krz.skriptts.Engine.*;
import static net.krz.skriptts.Values.*;

/** Functions: the handlers of its node kinds, and what only they use. */
final class FunctionsFeature extends Feature {
    FunctionsFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("return", (stmt, ctx, cont) -> {
            // Exits the function at once: the continuation is
            // deliberately not run, so every enclosing block
            // and loop unwinds. The value is type-checked by
            // the invoker against the declared return type.
            ctx.frame.returnValue = evalExpr(node(stmt.get("value")), ctx);
            ctx.frame.returned = true;
        });
        on.statement("callStmt", (stmt, ctx, cont) -> {
            invokeFunction(str(stmt.get("name")), evalArgs(list(stmt.get("args")), ctx), ctx);
            cont.run();
        });
        on.expression("functionCall", (expr, ctx) ->
            invokeFunction(str(expr.get("name")), evalArgs(list(expr.get("args")), ctx), ctx));
    }

    // ------------------------------------------------------------------
    // Custom functions (phase 13)
    //
    // Semantics probed against the real Skript 2.17.1 (six rounds of
    // hand-written probe scripts; see the development log):
    //
    // - Calls resolve by signature. Skript resolves statically at
    //   parse time (wrong arity or a wrongly-typed literal is a
    //   parse error; an overload called through an untyped variable
    //   is rejected as ambiguous). The engine resolves at runtime
    //   by the argument values' types, preferring exact-type
    //   parameters over `object` and earlier declarations on ties —
    //   the same observable behavior for every program Skript
    //   accepts with statically-known argument types.
    // - A value whose runtime type does not match its parameter is
    //   not converted: the parameter is simply left unset and the
    //   body still runs. A missing value passed explicitly does the
    //   same and does NOT trigger the default; defaults apply only
    //   to omitted arguments, are evaluated at call time before any
    //   parameter is bound (they can read globals, never the
    //   arguments), in the callee's fresh frame.
    // - Function bodies have no event context (under Skript,
    //   `player` inside a function is a parse error), so the call
    //   frame starts from a blank Ctx.
    // - A wait inside the body detaches the call: the invocation
    //   completes synchronously only when the body finishes without
    //   suspending. When a wait suspends it, the caller resumes
    //   with no value; the detached remainder keeps running through
    //   the delay host, and a return it eventually reaches is
    //   dropped. Under Skript a return after a delay is a load
    //   ERROR ("A return statement after a delay is useless, as
    //   the calling trigger will resume when the delay starts"),
    //   so loadable programs never contain one; the engine accepts
    //   the shape and drops the value, the same net semantics.
    // ------------------------------------------------------------------

    private List<Object> evalArgs(List<Object> argNodes, Ctx ctx) {
        List<Object> out = new ArrayList<>();
        for (Object arg : argNodes) {
            out.add(evalExpr(node(arg), ctx));
        }
        return out;
    }

    /**
     * Invoke a custom function and return its return value (null
     * for no value: a void function, a missing return, a return
     * type mismatch, or a body that suspended at a wait).
     */
    private Object invokeFunction(String name, List<Object> argValues, Ctx callerCtx) {
        Map<String, Object> fn = selectFunction(engine.functions.getOrDefault(name, List.of()), argValues);
        if (fn == null) {
            logger.warning("skript-ts: call to unknown function '" + name + "' or with unmatched arguments");
            return null;
        }
        List<Object> params = list(fn.get("params"));
        // A fresh frame with no event context; parameters become
        // the frame's locals, bound by (lowercased) name.
        Ctx ctx = new Ctx();
        Store locals = localStore(ctx);
        // Defaults are evaluated BEFORE any parameter is bound
        // (probed: a default referencing a parameter does not see
        // the passed value, but globals are readable).
        Map<String, Object> defaults = new LinkedHashMap<>();
        for (int i = 0; i < params.size(); i++) {
            Map<String, Object> p = node(params.get(i));
            if (i >= argValues.size() && p.get("default") instanceof Map<?, ?>) {
                defaults.put(str(p.get("name")), evalExpr(node(p.get("default")), ctx));
            }
        }
        for (int i = 0; i < params.size(); i++) {
            Map<String, Object> p = node(params.get(i));
            String pname = str(p.get("name")).toLowerCase(Locale.ROOT);
            String ptype = str(p.get("type"));
            if (isPluralTypeName(ptype)) {
                // The plural parameter collects every remaining
                // argument value (lists spread); elements of the
                // wrong type are dropped, as a mismatched singular
                // argument leaves its parameter unset.
                List<Object> collected = new ArrayList<>();
                for (int j = i; j < argValues.size(); j++) {
                    spreadInto(collected, argValues.get(j));
                }
                String elementType = baseTypeName(ptype);
                collected.removeIf(v -> !typeMatches(elementType, v));
                engine.assignList(locals, str(p.get("name")), collected.isEmpty() ? null : collected);
            } else if (i < argValues.size()) {
                bindParameter(locals, pname, ptype, argValues.get(i));
            } else if (defaults.containsKey(str(p.get("name")))) {
                bindParameter(locals, pname, ptype, defaults.get(str(p.get("name"))));
            }
            // Otherwise the parameter stays unset.
        }
        boolean[] finished = { false };
        engine.execRange(list(fn.get("body")), 0, ctx, () -> finished[0] = true);
        if (ctx.frame.returned) {
            return checkedReturn(fn, ctx.frame.returnValue);
        }
        // The body either ran to completion without returning, or
        // suspended at a wait (finished stays false and the
        // detached remainder continues on its own): both give the
        // caller no value.
        return null;
    }

    /** Bind one singular parameter: a mismatched or missing value leaves it unset (no conversion). */
    private void bindParameter(Store locals, String pname, String ptype, Object value) {
        Object scalar = scalarValue(value);
        if (scalar != null && typeMatches(ptype, scalar)) {
            locals.set(pname, scalar);
        }
    }

    /**
     * Pick the overload to call: arity must fit (a trailing plural
     * parameter absorbs any number of extra values but needs at
     * least one argument landing on it, and every parameter past
     * the supplied arguments must have a default — both probed:
     * calling with too few or too many arguments is "the function
     * does not exist" under Skript). Among the fitting candidates
     * the best type score wins: exact-type parameters beat
     * `object`, a missing value is neutral (it binds as unset
     * against anything), a mismatch counts against the candidate.
     */
    private Map<String, Object> selectFunction(List<Map<String, Object>> candidates, List<Object> argValues) {
        Map<String, Object> best = null;
        int bestScore = Integer.MIN_VALUE;
        for (Map<String, Object> fn : candidates) {
            Integer score = matchScore(fn, argValues);
            if (score != null && score > bestScore) {
                bestScore = score;
                best = fn;
            }
        }
        return best;
    }

    private Integer matchScore(Map<String, Object> fn, List<Object> argValues) {
        List<Object> params = list(fn.get("params"));
        int n = params.size();
        boolean pluralLast = n > 0 && isPluralTypeName(str(node(params.get(n - 1)).get("type")));
        if (!pluralLast && argValues.size() > n) return null; // too many arguments
        int score = 0;
        for (int i = 0; i < n; i++) {
            Map<String, Object> p = node(params.get(i));
            boolean plural = isPluralTypeName(str(p.get("type")));
            if (i < argValues.size()) {
                if (plural) {
                    for (int j = i; j < argValues.size(); j++) {
                        score += spreadScore(str(p.get("type")), argValues.get(j));
                    }
                } else {
                    score += valueScore(str(p.get("type")), argValues.get(i));
                }
            } else {
                // Nothing lands on this parameter: it needs a
                // default — a plural parameter too (probed: a
                // zero-argument call to a plural-parameter function
                // does not resolve, even though the list could be
                // empty).
                if (!defaultsCover(p, plural)) return null;
            }
        }
        return score;
    }

    private boolean defaultsCover(Map<String, Object> param, boolean plural) {
        return !plural && param.get("default") instanceof Map<?, ?>;
    }

    /** Score one argument value against a singular parameter type: exact 3, object 1, missing 0, mismatch -10. */
    private static int valueScore(String ptype, Object value) {
        if (value == null) return 0;
        if (value instanceof List<?> l) {
            if (l.size() != 1) return -10;
            value = l.get(0);
        }
        if ("object".equals(ptype)) return 1;
        return typeMatches(ptype, value) ? 3 : -10;
    }

    /** Score one argument value against a plural parameter: its elements score against the element type. */
    private static int spreadScore(String ptype, Object value) {
        if (value == null) return 0;
        String elementType = baseTypeName(ptype);
        List<Object> elements = new ArrayList<>();
        spreadInto(elements, value);
        int worst = 3;
        for (Object element : elements) {
            worst = Math.min(worst, valueScore(elementType, element));
        }
        return elements.isEmpty() ? 1 : worst;
    }

    /**
     * Type-check a returned value against the declared return
     * type (probed: a runtime mismatch means the call yields no
     * value). A plural return type wraps a single value into a
     * one-element list and drops mismatched elements; a singular
     * type rejects a multi-value result outright.
     */
    private Object checkedReturn(Map<String, Object> fn, Object value) {
        String rt = str(fn.get("returnType"));
        if (rt == null || value == null) return null;
        if (isPluralTypeName(rt)) {
            List<Object> values = new ArrayList<>();
            spreadInto(values, value);
            String elementType = baseTypeName(rt);
            values.removeIf(v -> !typeMatches(elementType, v));
            return values.isEmpty() ? null : values;
        }
        if (value instanceof List) return null;
        return typeMatches(rt, value) ? value : null;
    }

    private static final Set<String> PLURAL_TYPE_NAMES =
            Set.of("numbers", "texts", "booleans", "players", "locations", "objects", "timespans", "dates");

    private static boolean isPluralTypeName(String type) {
        return type != null && PLURAL_TYPE_NAMES.contains(type);
    }

    /** The singular element type of a function type name ("numbers" -> "number", "number" -> "number"). */
    private static String baseTypeName(String type) {
        return isPluralTypeName(type) ? type.substring(0, type.length() - 1) : type;
    }

    /**
     * Does a runtime value have the given (singular) Skript type?
     * Probed: there are no conversions between the subset's types —
     * a number is not a text, a text is not a number, a boolean is
     * not either; only `object` accepts anything.
     */
    private static boolean typeMatches(String singularType, Object value) {
        if (value == null) return false;
        return switch (singularType) {
            case "number" -> value instanceof Number;
            case "text" -> value instanceof String;
            case "boolean" -> value instanceof Boolean;
            case "player" -> value instanceof Player;
            case "location" -> value instanceof Location;
            case "block" -> value instanceof Block;
            case "item" -> value instanceof ItemStack;
            case "entity" -> value instanceof Entity;
            case "timespan" -> value instanceof Timespan;
            case "date" -> value instanceof SkriptDate;
            default -> true; // object, and any type outside the subset's checks
        };
    }
}
