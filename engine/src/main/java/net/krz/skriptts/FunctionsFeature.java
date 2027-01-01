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
            ctx.frame.returnKind = argKind(node(stmt.get("value")), ctx);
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
    // - A bare item name (`item("stone pickaxe")`) is a string at
    //   runtime, so the argument node's kind tells it from a text
    //   literal at binding, scoring and return: the name binds to
    //   an `item` parameter as a stack of one (a bare `air` as the
    //   empty stack), a text literal never does, and neither binds
    //   across the item/text overloads (all probed). A string from
    //   any other expression binds by shape — a variable holding a
    //   material name binds as an item, as it reads as one
    //   elsewhere; the engine keeps no item/text tag on a string.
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

    /** The evaluated arguments with the node kind of each: a bare item name and a text are one
     *  runtime string, so the kind is what tells them apart at the boundary (probed). */
    private record Args(List<Object> values, List<String> kinds) {
    }

    private Args evalArgs(List<Object> argNodes, Ctx ctx) {
        List<Object> values = new ArrayList<>();
        List<String> kinds = new ArrayList<>();
        for (Object arg : argNodes) {
            values.add(evalExpr(node(arg), ctx));
            kinds.add(argKind(node(arg), ctx));
        }
        return new Args(values, kinds);
    }

    /**
     * An argument node's kind for the item/text checks, read after
     * the argument evaluated: an `otherwise` reports the kind of
     * the branch it actually took (recorded by its handler), so a
     * fallback text literal is no item and a fallback bare name is.
     */
    private static String argKind(Map<String, Object> argNode, Ctx ctx) {
        return "otherwise".equals(kind(argNode)) ? ctx.otherwiseKind : kind(argNode);
    }

    /**
     * Invoke a custom function and return its return value (null
     * for no value: a void function, a missing return, a return
     * type mismatch, or a body that suspended at a wait).
     */
    private Object invokeFunction(String name, Args args, Ctx callerCtx) {
        List<Object> argValues = args.values();
        Map<String, Object> fn = selectFunction(engine.functions.getOrDefault(name, List.of()), args);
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
        Map<String, String> defaultKinds = new LinkedHashMap<>();
        for (int i = 0; i < params.size(); i++) {
            Map<String, Object> p = node(params.get(i));
            if (i >= argValues.size() && p.get("default") instanceof Map<?, ?> d) {
                defaults.put(str(p.get("name")), evalExpr(node(d), ctx));
                defaultKinds.put(str(p.get("name")), argKind(node(d), ctx));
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
                String elementType = baseTypeName(ptype);
                for (int j = i; j < argValues.size(); j++) {
                    // A single value's node kind still speaks for
                    // its element (a bare item name is no text
                    // element); a list's elements stand on their own.
                    List<Object> part = new ArrayList<>();
                    spreadInto(part, argValues.get(j));
                    String k = argValues.get(j) instanceof List ? null : args.kinds().get(j);
                    part.removeIf(v -> !matchesSingular(elementType, v, k));
                    collected.addAll(part);
                }
                engine.assignList(locals, str(p.get("name")), collected.isEmpty() ? null : collected);
            } else if (i < argValues.size()) {
                bindParameter(locals, pname, ptype, argValues.get(i), args.kinds().get(i));
            } else if (defaults.containsKey(str(p.get("name")))) {
                bindParameter(locals, pname, ptype, defaults.get(str(p.get("name"))),
                        defaultKinds.get(str(p.get("name"))));
            }
            // Otherwise the parameter stays unset.
        }
        boolean[] finished = { false };
        engine.execRange(list(fn.get("body")), 0, ctx, () -> finished[0] = true);
        if (ctx.frame.returned) {
            return checkedReturn(fn, ctx.frame.returnValue, ctx.frame.returnKind);
        }
        // The body either ran to completion without returning, or
        // suspended at a wait (finished stays false and the
        // detached remainder continues on its own): both give the
        // caller no value.
        return null;
    }

    /** Bind one singular parameter: a mismatched or missing value leaves it unset (no conversion). */
    private void bindParameter(Store locals, String pname, String ptype, Object value, String kind) {
        Object scalar = scalarValue(value);
        if (scalar == null) return;
        // A bare item name (the `item` expression's string) binds to
        // an item parameter as a stack, and never to a text one; a
        // text literal never binds to an item one (probed: Skript
        // rejects both at load). Other strings are taken by their
        // runtime shape, as the engine takes them elsewhere.
        if ("item".equals(ptype)) {
            ItemStack stack = asItemValue(scalar, kind);
            if (stack != null) locals.set(pname, stack);
        } else if ("text".equals(ptype)) {
            if (scalar instanceof String && !"item".equals(kind)) locals.set(pname, scalar);
        } else if (typeMatches(ptype, scalar)) {
            locals.set(pname, scalar);
        }
    }

    /**
     * The stack an item-typed position takes from a value: a stack
     * as it is, or a material name as a fresh stack of one (a bare
     * `air` becomes the empty stack of amount 0, as one binds
     * inside a function in Skript — probed). A text literal is
     * never taken; null when the value is none of these.
     */
    private static ItemStack asItemValue(Object value, String kind) {
        if (value instanceof ItemStack stack) return stack;
        if (value instanceof String name && !"string".equals(kind) && !"format".equals(kind)) {
            return Items.itemNameStack(name);
        }
        return null;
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
    private Map<String, Object> selectFunction(List<Map<String, Object>> candidates, Args args) {
        List<Object> argValues = args.values();
        Map<String, Object> best = null;
        int bestScore = Integer.MIN_VALUE;
        for (Map<String, Object> fn : candidates) {
            Integer score = matchScore(fn, args);
            if (score != null && score > bestScore) {
                bestScore = score;
                best = fn;
            }
        }
        return best;
    }

    private Integer matchScore(Map<String, Object> fn, Args args) {
        List<Object> argValues = args.values();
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
                        score += spreadScore(str(p.get("type")), argValues.get(j), args.kinds().get(j));
                    }
                } else {
                    score += valueScore(str(p.get("type")), argValues.get(i), args.kinds().get(i));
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
    private static int valueScore(String ptype, Object value, String kind) {
        if (value == null) return 0;
        if (value instanceof List<?> l) {
            if (l.size() != 1) return -10;
            value = l.get(0);
            kind = null;
        }
        if ("object".equals(ptype)) return 1;
        // A bare item name scores for `item` and against `text`, a
        // text literal the other way (probed overload dispatch).
        // A material name from any other expression (a variable, a
        // text argument, a text local) is only shape, not type: it
        // scores below `object` and `text`, both of which Skript
        // picks for a statically-textual argument, and a variable
        // call is ambiguous there anyway.
        if ("item".equals(ptype)) {
            if (value instanceof ItemStack) return 3;
            if (value instanceof String && asItemValue(value, kind) != null) {
                return "item".equals(kind) ? 3 : 0;
            }
            return -10;
        }
        if ("text".equals(ptype)) return value instanceof String && !"item".equals(kind) ? 3 : -10;
        return typeMatches(ptype, value) ? 3 : -10;
    }

    /** Score one argument value against a plural parameter: its elements score against the element type. */
    private static int spreadScore(String ptype, Object value, String kind) {
        if (value == null) return 0;
        String elementType = baseTypeName(ptype);
        // A single value is scored with its own node kind, as a
        // singular argument would be (a bare item name is no text
        // element); a list's elements stand on their own.
        if (!(value instanceof List<?>)) return valueScore(elementType, value, kind);
        List<Object> elements = new ArrayList<>();
        spreadInto(elements, value);
        int worst = 3;
        for (Object element : elements) {
            worst = Math.min(worst, valueScore(elementType, element, null));
        }
        return elements.isEmpty() ? 1 : worst;
    }

    /** Whether a value fits a singular type, with its node kind speaking where it matters (item/text). */
    private static boolean matchesSingular(String singularType, Object value, String kind) {
        if ("item".equals(singularType)) return asItemValue(value, kind) != null;
        if ("text".equals(singularType)) return value instanceof String && !"item".equals(kind);
        return typeMatches(singularType, value);
    }

    /**
     * Type-check a returned value against the declared return
     * type (probed: a runtime mismatch means the call yields no
     * value). A plural return type wraps a single value into a
     * one-element list and drops mismatched elements; a singular
     * type rejects a multi-value result outright.
     */
    private Object checkedReturn(Map<String, Object> fn, Object value, String kind) {
        String rt = str(fn.get("returnType"));
        if (rt == null || value == null) return null;
        if (isPluralTypeName(rt)) {
            List<Object> values = new ArrayList<>();
            spreadInto(values, value);
            String elementType = baseTypeName(rt);
            // A single returned value keeps its node kind, as at
            // binding (a bare item name is no texts element).
            String k = value instanceof List ? null : kind;
            values.removeIf(v -> !matchesSingular(elementType, v, k));
            return values.isEmpty() ? null : values;
        }
        if (value instanceof List) return null;
        // As at binding: a bare item name returned from an item
        // function is the stack (probed), a text literal is no item
        // value, and an item name returned as text is none either.
        if ("item".equals(rt)) return asItemValue(value, kind);
        if ("text".equals(rt)) return value instanceof String && !"item".equals(kind) ? value : null;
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
