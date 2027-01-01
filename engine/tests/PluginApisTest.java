package net.krz.skriptts;

import net.krz.skriptts.api.Call;
import net.krz.skriptts.api.Template;
import net.krz.skriptts.api.VariableRef;
import net.krz.skriptts.pluginapis.Shop;
import org.bukkit.Location;
import org.bukkit.World;
import org.bukkit.entity.Entity;
import org.bukkit.entity.Player;
import org.bukkit.inventory.ItemStack;
import org.bukkit.plugin.Plugin;

import java.lang.reflect.InvocationTargetException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.logging.Handler;
import java.util.logging.LogRecord;
import java.util.logging.Logger;

/**
 * Unit checks for plugin APIs (PluginCall, PluginApis), run by
 * engine/test.sh: which method a declared call means, what is out of
 * reach, how values are converted, and what happens without the plugin.
 */
public final class PluginApisTest {
    private static int failures = 0;

    private static void check(boolean condition, String label) {
        System.out.println((condition ? "ok - " : "FAIL - ") + label);
        if (!condition) failures++;
    }

    private static void equal(Object actual, Object expected, String label) {
        check(Objects.equals(actual, expected), label + ": " + actual);
    }

    /** The arguments of a script, already evaluated. */
    private record Given(Map<String, Object> values) implements Call {
        @Override public String id() { return "shop:test"; }
        @Override public boolean has(String arg) { return values.containsKey(arg); }
        @Override public Object value(String arg) { return values.get(arg); }
        // As ExtCall.text renders a node with no value: not null
        // (Texts.stringifyText(null) is "<none>"), where an absent
        // argument is null. A caller that trusts text() alone would
        // call the plugin with "<none>".
        @Override public String text(String arg) {
            if (!values.containsKey(arg)) return null;
            Object value = values.get(arg);
            return value == null ? "<none>" : String.valueOf(value);
        }
        @Override public Double number(String arg) { return null; }
        @Override public Boolean bool(String arg) { return null; }
        @Override public Player player(String arg) { return null; }
        @Override public Entity entity(String arg) { return null; }
        @Override public Location location(String arg) { return null; }
        @Override public ItemStack item(String arg) { return null; }
        @Override public World world(String arg) { return null; }
        @Override public List<String> textList(String arg) { return null; }
        @Override public Template template(String arg) { return null; }
        @Override public VariableRef variable(String arg) { return null; }
        @Override public Player eventPlayer() { return null; }
        @Override public Object eventValue(String key) { return null; }
        @Override public void setEventResult(String key, Object value) { }
    }

    private static Map<String, Object> method(String name, Object... arguments) {
        return Map.of("name", name, "args", List.of(arguments));
    }

    private static Map<String, Object> field(String name) {
        return Map.of("name", name);
    }

    private static Map<String, Object> arg(String name) {
        return Map.of("arg", name);
    }

    private static Map<String, Object> arg(String name, String as) {
        return Map.of("arg", name, "as", as);
    }

    private static Map<String, Object> literal(Object value) {
        Map<String, Object> literal = new HashMap<>();
        literal.put("value", value);
        return literal;
    }

    /** The classes of the pretended plugin: those of its package. */
    private static boolean own(Class<?> type) {
        return type.getPackageName().startsWith("net.krz.skriptts.pluginapis");
    }

    private static final Map<String, String> KINDS = Map.of("n", "number", "t", "text", "b", "boolean", "d", "timespan");

    /** The result of a call on a Shop, or what went wrong. */
    private static Object run(String returns, Map<String, Object> given, Object... call) {
        Map<String, String> types = new LinkedHashMap<>();
        for (String name : given.keySet()) types.put(name, KINDS.get(name));
        try {
            return PluginCall.find(Shop.class, false, List.of(call), types, returns, PluginApisTest::own)
                    .run(new Shop(), new Given(given));
        } catch (PluginCall.Mismatch e) {
            return "mismatch: " + e.getMessage();
        } catch (PluginCall.Unfit e) {
            return "unfit: " + e.getMessage();
        } catch (InvocationTargetException e) {
            return "threw: " + e.getCause().getMessage();
        } catch (IllegalAccessException e) {
            return "no access: " + e.getMessage();
        }
    }

    private static void calls() {
        Map<String, Object> none = Map.of();
        Map<String, Object> two = Map.of("n", 2.0);
        equal(run("text", two, method("which", arg("n"))), "double", "double comes before int");
        equal(run("text", two, method("which", arg("n", "int"))), "int", "the Java type chooses the other");
        equal(run("text", Map.of("t", "a"), method("which", arg("t"))), "String", "a text takes the String method");
        // A text argument is the value as a text, through value()
        // alone — the same result an extension's text() gets: a
        // literal or format has its trailing codes dropped inside
        // value() (renderForExtension, issue #262), a value's own
        // trailing codes stay (issue #235). The Given below stands
        // in for value() already read, so what it hands over is
        // passed on unchanged.
        equal(run("text", Map.of("t", "x§a§b"), method("echo", arg("t"))), "x§a§b",
                "a value's own trailing color codes stay");
        equal(run("text", Map.of("t", "§cx§a"), method("echo", arg("t"))), "§cx§a",
                "and so does a code at the very end");
        equal(run("text", Map.of("t", 2.5), method("which", arg("t"))), "String", "a number as text is rendered");
        equal(run("number", Map.of("n", 2.5), method("half", arg("n"))), 1.25, "a number comes back as a Double");
        equal(run("number", none, method("price")), 12.3, "a float keeps the number it is written as");
        equal(run("text", none, method("owner"), field("name")), "Ann", "a field of what a method returns");
        equal(run("text", none, method("closest"), method("name")), "north", "an override with a narrower type");
        equal(run("text", none, method("nobody"), field("name")), null, "null on the way is no value");
        equal(run("text", none, method("found", literal(true)), field("name")), "Ann", "an Optional is opened");
        equal(run("text", none, method("found", literal(false)), field("name")), null, "an empty Optional is no value");
        equal(run("text", Map.of("t", "OPEN"), method("state", arg("t"))), "OPEN", "a text becomes an enum constant");
        equal(run("text", Map.of("t", "ajar"), method("state", arg("t"))), "unfit: $t: \"ajar\" is not one of [OPEN, CLOSED]",
                "an unknown constant is not passed");
        equal(run("number", Map.of("d", Timespan.ofMs(1500)), method("millis", arg("d"))), 1500.0, "a timespan becomes a Duration");
        equal(run("text", none, method("join", literal("a"), literal(null), literal(3.0))), "a null 3", "literals");
        equal(run("boolean", Map.of("b", true), method("not", arg("b"))), false, "a boolean");
        equal(run(null, none, method("later")), null, "a statement ignores a Future");
    }

    private static void refusedValues() {
        for (double bad : new double[] {1.5, 1e10, Double.NaN, Double.POSITIVE_INFINITY}) {
            Object result = run("text", Map.of("n", bad), method("which", arg("n", "int")));
            check(String.valueOf(result).startsWith("unfit: $n: "), "not an int: " + result);
        }
        check(String.valueOf(run("number", Map.of("n", Double.NaN), method("half", arg("n")))).startsWith("unfit"), "NaN is not passed on");
        equal(run("text", Map.of("n", 0.1 + 0.2 + 0.7), method("which", arg("n", "int"))), "int", "1.0000000000000002 is 1");
        equal(run("number", Map.of("n", "two"), method("half", arg("n"))), null, "a text is no number: no call");
        Map<String, Object> unset = new HashMap<>();
        unset.put("n", null);
        int before = Shop.sold;
        equal(run("number", unset, method("sell"), method("half", arg("n"))), null, "no call without a value");
        check(Shop.sold == before, "nor one of the steps before it");
        Map<String, Object> unsetText = new HashMap<>();
        unsetText.put("t", null);
        equal(run("text", unsetText, method("which", arg("t"))), null, "no call without a text value");
        equal(run("text", Map.of("t", ""), method("which", arg("t"))), "String", "an empty text is a value");
        equal(run("number", Map.of("n", -1.0), method("half", arg("n"))), "threw: negative", "the plugin's exception");
    }

    private static void mismatches() {
        Map<String, Object> none = Map.of();
        String missing = String.valueOf(run("text", none, method("prices")));
        check(missing.startsWith("mismatch:") && missing.contains("no public method prices; it has price"), missing);
        String arguments = String.valueOf(run("text", Map.of("t", "a"), method("half", arg("t"))));
        check(arguments.contains("takes these arguments: half(double)"), arguments);
        String several = String.valueOf(run("text", none, method("either", literal(null))));
        check(several.contains("several methods fit") && several.contains("either(Integer), either(String)"), several);
        String future = String.valueOf(run("text", none, method("later")));
        check(future.contains("CompletableFuture, which cannot be read as text"), future);

        for (Object[] call : new Object[][] {
            {method("getClass")},
            {method("hashCode")},
            {method("getClass"), method("getClassLoader")},
            {method("owner"), field("name"), method("length")},
            {method("later"), method("join")},
            {method("secret")},
            {field("hidden")},
            {method("internals"), method("run")},
            {method("implementation"), method("run")},
            {method("make")},
        }) {
            String refused = String.valueOf(run(null, none, call));
            check(refused.startsWith("mismatch:"), "out of reach: " + refused);
        }
    }

    private static Map<String, Object> script(Map<String, Object> api) {
        return script("shop", api);
    }

    private static Map<String, Object> script(String namespace, Map<String, Object> api) {
        return Map.of("kind", "script", "body", List.of(), "pluginApis", Map.of(namespace, api));
    }

    private static Map<String, Object> api(String key, String type, Map<String, Object> call) {
        return Map.of("plugin", "Shop", key, type, "expressions",
                Map.of("value", Map.of("args", Map.of(), "returns", "number", "call", List.of(call))));
    }

    private static Map<String, Object> numberExpr(Map<String, Object> args, Object... call) {
        Map<String, Object> construct = new LinkedHashMap<>();
        construct.put("args", args);
        construct.put("returns", "number");
        construct.put("call", List.of(call));
        return construct;
    }

    private static void registry() {
        List<String> logged = new ArrayList<>();
        Logger logger = Logger.getLogger("PluginApisTest");
        logger.setUseParentHandlers(false);
        logger.addHandler(new Handler() {
            @Override public void publish(LogRecord record) { logged.add(record.getMessage()); }
            @Override public void flush() { }
            @Override public void close() { }
        });
        Plugin engine = new ExtensionsTest.NamedPlugin("skript-ts");
        Plugin[] installed = {null};
        Object[] service = {null};
        PluginApis.Host host = new PluginApis.Host() {
            @Override public Plugin plugin(String name) { return "Shop".equals(name) ? installed[0] : null; }
            @Override public Object service(Class<?> type) { return type == Shop.class ? service[0] : null; }
        };
        Extensions extensions = new Extensions(logger);
        PluginApis apis = new PluginApis(engine, extensions, host, logger);
        Map<String, Object> price = api("service", Shop.class.getName(), method("price"));
        Given nothing = new Given(Map.of());

        equal(apis.declare(script(price)), null, "a script loads without the plugin");
        check(logged.size() == 1 && logged.get(0).contains("the plugin Shop is not there"), "with one warning: " + logged);
        equal(extensions.expression("shop:value").eval(nothing), null, "its expression has no value");
        check(!extensions.condition("shop:available").test(nothing), "it is not available");

        installed[0] = new ExtensionsTest.NamedPlugin("Shop");
        apis.clear();
        check(extensions.expression("shop:value") == null, "a reload forgets the calls");
        logged.clear();
        equal(apis.declare(script(price)), null, "a script loads without the service");
        check(logged.size() == 1 && logged.get(0).contains("no plugin provides its Shop"), "with one warning: " + logged);
        service[0] = new Shop();
        equal(extensions.expression("shop:value").eval(nothing), 12.3, "a service that comes late is used");
        check(extensions.condition("shop:available").test(nothing), "and it is available");

        equal(apis.declare(script(price)), null, "a second script may declare the same");
        check(String.valueOf(apis.declare(script(api("service", Shop.class.getName(), method("sell"))))).contains("'shop:value' differently"),
                "but not something else of the same name");
        check(String.valueOf(apis.declare(script(api("statics", Shop.class.getName(), method("price"))))).contains("for something else"),
                "nor another target");

        logged.clear();
        apis.pluginDisabled(installed[0]);
        equal(extensions.expression("shop:value").eval(nothing), null, "nothing is called once the plugin is disabled");
        check(!extensions.condition("shop:available").test(nothing) && logged.isEmpty(), "which is not an error");

        apis.clear();
        String refused = apis.declare(script(api("statics", "java.lang.Runtime", method("availableProcessors"))));
        check(refused != null && refused.contains("java.lang.Runtime is not a class of Shop"), "a class of the JDK is refused: " + refused);
        String unknown = apis.declare(script(api("statics", "com.example.Nope", method("x"))));
        check(unknown != null && unknown.contains("Shop has no class com.example.Nope"), "an unknown class is refused: " + unknown);
        String wrong = apis.declare(script(api("service", Shop.class.getName(), method("cost"))));
        check(wrong != null && wrong.startsWith("shop:value does not fit Shop: "), "a missing method is refused: " + wrong);

        apis.clear();
        equal(apis.declare(script(api("statics", Shop.class.getName(), method("make")))),
                "shop:value does not fit Shop: it gives a Shop, which cannot be read as number", "a static method is found, but is no number");
        apis.clear();

        // A refused script leaves nothing behind: its good construct
        // does not keep a later script from declaring the name its
        // own way.
        Map<String, Object> halfByNumber = Map.of("n", "number");
        Map<String, Object> badConstructs = new LinkedHashMap<>();
        badConstructs.put("value", numberExpr(halfByNumber, method("half", arg("n"))));
        badConstructs.put("extra", numberExpr(Map.of(), method("cost")));
        Map<String, Object> badApi = Map.of("plugin", "Shop", "service", Shop.class.getName(),
                "expressions", badConstructs);
        String badRefusal = apis.declare(script(badApi));
        check(badRefusal != null && badRefusal.startsWith("shop:extra does not fit Shop: "),
                "a script with a bad construct is refused: " + badRefusal);
        check(extensions.expression("shop:value") == null, "its good construct is taken back too");
        equal(apis.declare(script(price)), null, "a later script may declare the name its own way");

        // Rolling back a declaration the load went on to refuse (the
        // extension check): a construct added to an existing
        // namespace goes, the rest stays.
        PluginApis.Checkpoint added = apis.begin();
        Map<String, Object> extraApi = Map.of("plugin", "Shop", "service", Shop.class.getName(),
                "expressions", Map.of("extra", numberExpr(halfByNumber, method("half", arg("n")))));
        equal(apis.declare(script(extraApi), added), null, "a second script adds a construct");
        check(extensions.expression("shop:extra") != null, "the added construct is there");
        apis.rollback(added);
        check(extensions.expression("shop:extra") == null, "rolling back removes it");
        equal(extensions.expression("shop:value").eval(nothing), 12.3, "the first script's construct stays");
        Map<String, Object> extraPrice = Map.of("plugin", "Shop", "service", Shop.class.getName(),
                "expressions", Map.of("extra", numberExpr(Map.of(), method("price"))));
        equal(apis.declare(script(extraPrice)), null, "the name may be declared differently after rollback");

        // A namespace the refused script created goes whole.
        PluginApis.Checkpoint createdMall = apis.begin();
        equal(apis.declare(script("mall", api("service", Shop.class.getName(), method("price"))), createdMall),
                null, "a new namespace declares");
        apis.rollback(createdMall);
        check(extensions.expression("mall:value") == null && extensions.condition("mall:available") == null,
                "rolling back removes the namespace whole");
        Map<String, Object> mallHalf = Map.of("plugin", "Shop", "service", Shop.class.getName(),
                "expressions", Map.of("value", numberExpr(halfByNumber, method("half", arg("n")))));
        equal(apis.declare(script("mall", mallHalf)), null, "the namespace may be declared its own way after rollback");

        apis.clear();
        extensions.register(engine, "shop", "1.0.0");
        check(String.valueOf(apis.declare(script(price))).contains("is the namespace of an extension"), "an extension keeps its namespace");
    }

    public static void main(String[] args) {
        calls();
        refusedValues();
        mismatches();
        registry();
        if (failures > 0) {
            System.out.println(failures + " check(s) failed");
            System.exit(1);
        }
        System.out.println("all plugin API checks passed");
    }
}
