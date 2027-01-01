package net.krz.skriptts;

import net.krz.skriptts.api.Call;
import net.kyori.adventure.text.Component;
import org.bukkit.Location;
import org.bukkit.OfflinePlayer;
import org.bukkit.World;
import org.bukkit.block.Block;
import org.bukkit.entity.Entity;
import org.bukkit.entity.HumanEntity;
import org.bukkit.entity.LivingEntity;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;

import java.lang.reflect.Field;
import java.lang.reflect.InvocationTargetException;
import java.lang.reflect.Member;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.ParameterizedType;
import java.lang.reflect.Type;
import java.math.BigDecimal;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.function.Function;
import java.util.function.Predicate;

import static net.krz.skriptts.Values.*;

/**
 * One call into the public API of another plugin, as definePluginApi
 * (src/plugin-api.ts) declares it: methods and fields joined with ".".
 * Everything is looked up when the script loads; a run only converts
 * the arguments and calls.
 *
 * <p>Only public members declared by the plugin's own public classes can
 * be part of it, at every step. That keeps the JDK, Bukkit, the server and
 * other plugins out, and with them getClass(), which every object has.
 */
final class PluginCall {

    /** The declared call does not fit the plugin that is installed. */
    static final class Mismatch extends Exception {
        Mismatch(String message) {
            super(message);
        }
    }

    /** A value of the script that the method cannot take, such as 1.5 for an int. */
    static final class Unfit extends RuntimeException {
        Unfit(String message) {
            super(message);
        }
    }

    /** How a value becomes another; null for one it does not fit. `rank`: the lower, the closer the type. */
    private record Conversion(int rank, Function<Object, Object> apply) {
    }

    /** An argument: that of the script with the name, or a fixed value when the name is null. */
    private record Argument(String name, Function<Object, Object> conversion, Object fixed) {
    }

    private record Step(Member member, List<Argument> arguments) {
    }

    private static final Set<String> INTERNAL = Set.of("internal", "impl", "nms", "craftbukkit");

    private final Map<String, String> types;
    private final List<Step> steps;
    private final Function<Object, Object> result;

    private PluginCall(Map<String, String> types, List<Step> steps, Function<Object, Object> result) {
        this.types = types;
        this.steps = steps;
        this.result = result;
    }

    // ------------------------------------------------------------------
    // Looking it up
    // ------------------------------------------------------------------

    /**
     * @param root the type the call starts on
     * @param statics whether it starts with a static member
     * @param call the steps, from the IR
     * @param types the kind of each argument of the script
     * @param returns the kind of the result, or null when it is not used
     * @param own whether a class is one of the plugin's own
     */
    static PluginCall find(Class<?> root, boolean statics, List<?> call, Map<String, String> types, String returns,
            Predicate<Class<?>> own) throws Mismatch {
        List<Step> steps = new ArrayList<>();
        Type type = root;
        for (Object raw : call) {
            Map<String, Object> step = node(raw);
            String name = str(step.get("name"));
            Class<?> on = classOf(type);
            checkOwn(on, name, own);
            boolean first = steps.isEmpty();
            if (step.get("args") instanceof List<?> arguments) {
                Step found = method(on, name, arguments, types, first && statics, own);
                steps.add(found);
                type = ((Method) found.member()).getGenericReturnType();
            } else {
                Field field = field(on, name, first && statics, own);
                steps.add(new Step(field, List.of()));
                type = field.getGenericType();
            }
        }
        Function<Object, Object> result = null;
        if (returns != null) {
            result = result(returns, classOf(type));
            if (result == null) {
                throw new Mismatch("it gives a " + classOf(type).getSimpleName() + ", which cannot be read as " + returns);
            }
        }
        return new PluginCall(types, steps, result);
    }

    /** The class of a type; for an Optional, of what is in it. */
    private static Class<?> classOf(Type type) {
        if (type instanceof Class<?> c) return c;
        if (type instanceof ParameterizedType p) {
            return p.getRawType() == Optional.class ? classOf(p.getActualTypeArguments()[0]) : (Class<?>) p.getRawType();
        }
        // A type variable, a wildcard or an array of them: nothing is known of it.
        return Object.class;
    }

    private static void checkOwn(Class<?> type, String member, Predicate<Class<?>> own) throws Mismatch {
        if (!own.test(type)) {
            throw new Mismatch("." + member + " is on " + type.getName() + ", which is not a class of the plugin");
        }
        if (isInternal(type)) throw new Mismatch(type.getName() + " is not public API");
    }

    /** Not public, or in a package that says it is not for others. */
    static boolean isInternal(Class<?> type) {
        for (Class<?> c = type; c != null; c = c.getEnclosingClass()) {
            if (!Modifier.isPublic(c.getModifiers())) return true;
        }
        return Arrays.stream(type.getPackageName().split("\\.")).anyMatch(INTERNAL::contains);
    }

    /** Whether the member is for others to use. Members of java.lang.Object and Bukkit's JavaPlugin are not the plugin's. */
    private static boolean isUsable(Member member, boolean statics, Predicate<Class<?>> own) {
        Class<?> declaring = member.getDeclaringClass();
        return Modifier.isStatic(member.getModifiers()) == statics && own.test(declaring) && !isInternal(declaring);
    }

    private static Field field(Class<?> on, String name, boolean statics, Predicate<Class<?>> own) throws Mismatch {
        try {
            Field field = on.getField(name);
            if (isUsable(field, statics, own)) return field;
        } catch (NoSuchFieldException e) {
            // Said below.
        }
        throw new Mismatch(on.getName() + " has no public " + (statics ? "static " : "") + "field " + name);
    }

    private static Step method(Class<?> on, String name, List<?> arguments, Map<String, String> types, boolean statics,
            Predicate<Class<?>> own) throws Mismatch {
        record Candidate(Method method, List<Argument> arguments, int[] ranks) {
            /** At least as close as the other for every argument. */
            boolean covers(Candidate other) {
                for (int i = 0; i < ranks.length; i++) {
                    if (ranks[i] > other.ranks[i]) return false;
                }
                return true;
            }
        }
        List<Method> usable = Arrays.stream(on.getMethods()).filter(m -> isUsable(m, statics, own)).toList();
        List<Method> named = usable.stream().filter(m -> m.getName().equals(name)).toList();
        List<Candidate> candidates = new ArrayList<>();
        for (Method method : named) {
            Class<?>[] parameters = method.getParameterTypes();
            if (parameters.length != arguments.size()) continue;
            List<Argument> converted = new ArrayList<>();
            int[] ranks = new int[parameters.length];
            for (int i = 0; i < parameters.length; i++) {
                Map<String, Object> argument = node(arguments.get(i));
                Conversion conversion = conversion(argument, parameters[i], types);
                if (conversion == null) break;
                ranks[i] = conversion.rank();
                String from = str(argument.get("arg"));
                converted.add(new Argument(from, conversion.apply(),
                        from == null ? conversion.apply().apply(argument.get("value")) : null));
            }
            if (converted.size() == parameters.length) candidates.add(new Candidate(method, converted, ranks));
        }
        List<Candidate> best = candidates.stream().filter(c -> candidates.stream().allMatch(c::covers)).toList();
        // An override that returns a narrower type comes with the method it overrides.
        Candidate chosen = best.isEmpty() ? null : best.get(0);
        for (Candidate c : best) {
            if (!Arrays.equals(c.method().getParameterTypes(), chosen.method().getParameterTypes())) {
                chosen = null;
                break;
            }
            if (chosen.method().getReturnType().isAssignableFrom(c.method().getReturnType())) chosen = c;
        }
        if (chosen != null) return new Step(chosen.method(), chosen.arguments());
        if (named.isEmpty()) {
            TreeSet<String> similar = new TreeSet<>();
            for (Method m : usable) {
                if (isSimilar(m.getName(), name)) similar.add(m.getName());
            }
            throw new Mismatch(on.getName() + " has no public " + (statics ? "static " : "") + "method " + name
                    + (similar.isEmpty() ? "" : "; it has " + String.join(", ", similar)));
        }
        boolean several = !candidates.isEmpty();
        TreeSet<String> signatures = new TreeSet<>();
        for (Method m : several ? candidates.stream().map(Candidate::method).toList() : named) signatures.add(signature(m));
        throw new Mismatch((several
                ? "several methods fit; choose one by writing the Java type, as in $amount:int: "
                : "no method " + name + " of " + on.getName() + " takes these arguments: ") + String.join(", ", signatures));
    }

    private static boolean isSimilar(String a, String b) {
        String x = a.toLowerCase(Locale.ROOT);
        String y = b.toLowerCase(Locale.ROOT);
        return x.contains(y) || y.contains(x) || x.regionMatches(0, y, 0, 5);
    }

    private static String signature(Method method) {
        return method.getName() + Arrays.stream(method.getParameterTypes()).map(Class::getSimpleName).toList()
                .toString().replace('[', '(').replace(']', ')');
    }

    // ------------------------------------------------------------------
    // Values
    // ------------------------------------------------------------------

    /** How an argument of the IR becomes the parameter; null when it cannot. */
    private static Conversion conversion(Map<String, Object> argument, Class<?> parameter, Map<String, String> types) {
        if (argument.get("arg") instanceof String name) {
            String as = str(argument.get("as"));
            if (as != null && !as.equals(parameter.getSimpleName()) && !as.equals(parameter.getName())) return null;
            return toJava(types.get(name), parameter);
        }
        Object value = argument.get("value");
        if (value == null) return parameter.isPrimitive() ? null : new Conversion(0, v -> null);
        Conversion conversion = toJava(value instanceof Boolean ? "boolean" : value instanceof String ? "text" : "number", parameter);
        if (conversion == null) return null;
        try {
            conversion.apply().apply(value);
            return conversion;
        } catch (Unfit e) {
            return null; // 1.5 for an int: not this method
        }
    }

    private static Conversion toJava(String kind, Class<?> to) {
        return switch (kind) {
            case "number" -> toNumber(to);
            case "boolean" -> to == boolean.class || to == Boolean.class ? pass(0, Boolean.class) : null;
            case "text" -> toText(to);
            case "player" -> toPlayer(to);
            case "entity" -> to == UUID.class ? new Conversion(9, v -> v instanceof Entity e ? e.getUniqueId() : null)
                    : takes(to, Entity.class) ? pass(0, to)
                    : Entity.class.isAssignableFrom(to) ? pass(1, to) : null;
            // Copies: what the plugin does with them must not reach the script's own.
            // A worldless location is no value to a plugin:
            // most plugin code would NPE on getWorld() (issue #283).
            case "location" -> to == Location.class
                    ? new Conversion(0, v -> asLocation(v) instanceof Location l && l.getWorld() != null ? l.clone() : null) : null;
            // A bare item name materializes, as a stack is cloned:
            // the script's item value of amount 1 is its name.
            case "item" -> to == ItemStack.class ? new Conversion(0,
                    v -> v instanceof ItemStack i ? i.clone()
                            : v instanceof String s ? Items.itemNameStack(s) : null) : null;
            case "world" -> to == World.class ? pass(0, to) : null;
            case "block" -> to == Block.class ? pass(0, to) : null;
            case "timespan" -> to == Duration.class
                    ? new Conversion(0, v -> v instanceof Timespan t && !t.eternal ? Duration.ofMillis(t.ms) : null) : null;
            case "date" -> to == Date.class ? new Conversion(0, v -> v instanceof SkriptDate d ? new Date(d.epochMs) : null)
                    : to == Instant.class ? new Conversion(1, v -> v instanceof SkriptDate d ? Instant.ofEpochMilli(d.epochMs) : null)
                    : null;
            default -> null;
        };
    }

    private static Conversion pass(int rank, Class<?> type) {
        return new Conversion(rank, v -> type.isInstance(v) ? v : null);
    }

    /** Whether a parameter takes every value of a kind. Object does not say what it is for. */
    private static boolean takes(Class<?> parameter, Class<?> kind) {
        return parameter != Object.class && parameter.isAssignableFrom(kind);
    }

    /** What also takes someone who is offline comes first. */
    private static Conversion toPlayer(Class<?> to) {
        if (to == OfflinePlayer.class) return pass(0, to);
        if (to == UUID.class) return new Conversion(1, v -> v instanceof OfflinePlayer p ? p.getUniqueId() : null);
        if (!takes(to, Player.class)) return null;
        int rank = to == Player.class ? 2 : to == HumanEntity.class ? 3 : to == LivingEntity.class ? 4 : to == Entity.class ? 5 : 6;
        // Who was offline when the script remembered them may be back.
        return new Conversion(rank, v -> v instanceof Player ? v : v instanceof OfflinePlayer p ? p.getPlayer() : null);
    }

    private static Conversion toText(Class<?> to) {
        if (to == String.class) return pass(0, to);
        if (to == CharSequence.class) return pass(1, to);
        if (to == Component.class) return new Conversion(2, v -> v instanceof String s ? Texts.LEGACY.deserialize(s) : null);
        if (!to.isEnum()) return null;
        return new Conversion(3, v -> {
            if (!(v instanceof String s)) return null;
            for (Object constant : to.getEnumConstants()) {
                if (((Enum<?>) constant).name().equalsIgnoreCase(s)) return constant;
            }
            throw new Unfit("\"" + s + "\" is not one of " + Arrays.toString(to.getEnumConstants()));
        });
    }

    private static Conversion toNumber(Class<?> to) {
        if (to == double.class || to == Double.class) return number(0, n -> n);
        if (to == float.class || to == Float.class) return number(1, Double::floatValue);
        if (to == BigDecimal.class) return number(2, BigDecimal::valueOf);
        // (double) Long.MAX_VALUE is one more than it, so the limits are powers of two and the upper one is excluded.
        if (to == long.class || to == Long.class) return whole(3, 0x1p63, Double::longValue);
        if (to == int.class || to == Integer.class) return whole(4, 0x1p31, Double::intValue);
        if (to == short.class || to == Short.class) return whole(5, 0x1p15, Double::shortValue);
        if (to == byte.class || to == Byte.class) return whole(6, 0x1p7, Double::byteValue);
        return null;
    }

    private static Conversion number(int rank, Function<Double, Object> apply) {
        return new Conversion(rank, v -> {
            if (!(v instanceof Number n)) return null;
            double d = n.doubleValue();
            if (!Double.isFinite(d)) throw new Unfit(Texts.stringify(d) + " is not a number to pass on");
            return apply.apply(d);
        });
    }

    private static Conversion whole(int rank, double limit, Function<Double, Object> apply) {
        return number(rank, d -> {
            // 0.1 + 0.2 + 0.7 is a whole number for a script, too.
            double rounded = Math.rint(d);
            if (Math.abs(d - rounded) >= 1e-10 || rounded < -limit || rounded >= limit) {
                throw new Unfit(Texts.stringify(d) + " is not a whole number that fits");
            }
            return apply.apply(rounded);
        });
    }

    /** How what the plugin returns becomes a value of the script; null when it cannot. */
    private static Function<Object, Object> result(String kind, Class<?> from) {
        return switch (kind) {
            case "number" -> Number.class.isAssignableFrom(from)
                    || from.isPrimitive() && from != boolean.class && from != char.class && from != void.class
                    ? v -> v instanceof Float f ? exact(f) : ((Number) v).doubleValue() : null;
            case "boolean" -> from == boolean.class || from == Boolean.class ? v -> v : null;
            case "text" -> Component.class.isAssignableFrom(from) ? v -> Texts.LEGACY.serialize((Component) v)
                    : from.isEnum() ? v -> ((Enum<?>) v).name()
                    : CharSequence.class.isAssignableFrom(from) || from == UUID.class ? Object::toString : null;
            case "player" -> OfflinePlayer.class.isAssignableFrom(from)
                    ? v -> ((OfflinePlayer) v).getPlayer() instanceof Player p ? p : v : null;
            case "entity" -> Entity.class.isAssignableFrom(from) ? v -> v : null;
            case "location" -> Location.class.isAssignableFrom(from)
                    ? v -> ((Location) v).getWorld() == null ? null : ((Location) v).clone() : null;
            case "item" -> ItemStack.class.isAssignableFrom(from) ? v -> ((ItemStack) v).clone() : null;
            case "world" -> World.class.isAssignableFrom(from) ? v -> v : null;
            case "block" -> Block.class.isAssignableFrom(from) ? v -> v : null;
            case "timespan" -> from == Duration.class ? v -> Timespan.ofMs(((Duration) v).toMillis()) : null;
            case "date" -> from == Instant.class ? v -> SkriptDate.ofEpochMs(((Instant) v).toEpochMilli())
                    : Date.class.isAssignableFrom(from) ? v -> SkriptDate.ofEpochMs(((Date) v).getTime()) : null;
            default -> null;
        };
    }

    // ------------------------------------------------------------------
    // Running it
    // ------------------------------------------------------------------

    /**
     * Call the plugin. Nothing is called when an argument has no value.
     *
     * @param target what the first step is called on; ignored when that is static
     * @return the result, or null without one
     * @throws Unfit for a value a method cannot take; nothing was called then, either
     */
    Object run(Object target, Call call) throws InvocationTargetException, IllegalAccessException {
        // Each argument once, however often the call has it, and all of
        // them before the first method does something.
        Map<String, Object> given = new HashMap<>();
        for (Map.Entry<String, String> type : types.entrySet()) {
            String name = type.getKey();
            Object value;
            if ("text".equals(type.getValue())) {
                // Whether there is a value is told by value(), not
                // text(): the text of a node with no value is a
                // rendered "<none>" (or ""), never null, so trusting
                // text() alone would call the plugin with that.
                Object raw = call.value(name);
                if (raw == null) return null;
                // Not call.text(name): that would evaluate the
                // argument a second time. The value already read,
                // as text — exactly what an extension's text()
                // argument gets (ExtensionsFeature): value() has
                // already dropped the trailing codes of a literal
                // or format (renderForExtension), while a value's
                // own trailing codes (from a variable, say) stay.
                value = Texts.stringify(raw);
            } else {
                value = scalarValue(call.value(name));
            }
            if (value == null) return null;
            given.put(name, value);
        }
        List<Object[]> converted = new ArrayList<>();
        for (Step step : steps) {
            Object[] values = new Object[step.arguments().size()];
            for (int i = 0; i < values.length; i++) {
                Argument argument = step.arguments().get(i);
                if (argument.name() == null) {
                    values[i] = argument.fixed();
                    continue;
                }
                try {
                    values[i] = argument.conversion().apply(given.get(argument.name()));
                } catch (Unfit e) {
                    throw new Unfit("$" + argument.name() + ": " + e.getMessage());
                }
                if (values[i] == null) return null;
            }
            converted.add(values);
        }
        Object value = target;
        for (int i = 0; i < steps.size(); i++) {
            // "No value" so far ends it; the first step may be static.
            if (i > 0 && value == null) return null;
            value = steps.get(i).member() instanceof Method method
                    ? method.invoke(value, converted.get(i))
                    : ((Field) steps.get(i).member()).get(value);
            if (value instanceof Optional<?> optional) value = optional.orElse(null);
        }
        return value == null || result == null ? null : result.apply(value);
    }
}
