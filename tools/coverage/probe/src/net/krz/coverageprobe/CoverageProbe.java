package net.krz.coverageprobe;

import ch.njol.skript.ScriptLoader;
import ch.njol.skript.Skript;
import ch.njol.skript.registrations.Classes;
import ch.njol.skript.lang.Expression;
import ch.njol.skript.lang.SyntaxElement;
import ch.njol.skript.lang.function.Functions;
import ch.njol.skript.lang.function.JavaFunction;
import java.io.BufferedWriter;
import java.io.File;
import java.io.FileWriter;
import java.lang.reflect.Array;
import java.lang.reflect.Field;
import java.lang.reflect.Modifier;
import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Deque;
import java.util.IdentityHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeSet;
import org.bukkit.plugin.java.JavaPlugin;
import org.skriptlang.skript.lang.script.Script;

/**
 * Manual coverage extraction probe (not part of verify).
 *
 * Writes two JSONL files next to the plugin data folder:
 * registry.jsonl - one registered Skript syntax element / class / function per
 *   line, with identifiers and counts only (no patterns, descriptions or
 *   examples are copied out).
 * corpus.jsonl - one loaded script per line, with the fully-qualified class
 *   names of the syntax elements Skript parsed it into, the Java return-type
 *   classes of the expressions seen, and the names of functions called.
 *
 * The server is shut down when the dump is done.
 */
public final class CoverageProbe extends JavaPlugin {

    private static String esc(String s) {
        if (s == null) return "";
        StringBuilder b = new StringBuilder();
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            switch (c) {
                case '"' -> b.append("\\\"");
                case '\\' -> b.append("\\\\");
                case '\n' -> b.append("\\n");
                case '\r' -> b.append("\\r");
                case '\t' -> b.append("\\t");
                default -> {
                    if (c < 0x20) b.append(String.format("\\u%04x", (int) c));
                    else b.append(c);
                }
            }
        }
        return b.toString();
    }

    private static String q(String s) {
        return "\"" + esc(s) + "\"";
    }

    private interface Supplier<T> {
        T get() throws Exception;
    }

    private static <T> T safe(T fallback, Supplier<T> supplier) {
        try {
            T value = supplier.get();
            return value == null ? fallback : value;
        } catch (Throwable t) {
            return fallback;
        }
    }

    private void dumpRegistry(BufferedWriter w) throws Exception {
        for (var info : Skript.getEvents()) {
            List<String> bukkitEvents = new ArrayList<>();
            for (var bukkitEvent : safe(new Class[0], () -> info.events)) {
                bukkitEvents.add(bukkitEvent.getName());
            }
            Collections.sort(bukkitEvents);
            String line = "{\"category\":\"event\",\"class\":" + q(info.getElementClass().getName())
                + ",\"id\":" + q(safe("", info::getId))
                + ",\"name\":" + q(safe("", info::getName))
                + ",\"documentationId\":" + q(safe("", info::getDocumentationID))
                + ",\"bukkitEvents\":" + jsonArray(new TreeSet<>(bukkitEvents))
                + ",\"patternCount\":" + safe(0, () -> info.getPatterns().length)
                + ",\"requiredPluginCount\":" + safe(0, () -> info.getRequiredPlugins().length)
                + ",\"requiredPlugins\":" + jsonArray(new TreeSet<>(safe(java.util.List.of(), () -> java.util.Arrays.asList(info.getRequiredPlugins()))))
                + ",\"origin\":" + q(safe("", () -> info.origin().name()))
                + "}";
            w.write(line + "\n");
        }
        for (var info : Skript.getEffects()) {
            w.write(simpleLine("effect", info.getElementClass().getName(), info.getPatterns().length,
                safe("", () -> info.origin().name())) + "\n");
        }
        for (var info : Skript.getConditions()) {
            w.write(simpleLine("condition", info.getElementClass().getName(), info.getPatterns().length,
                safe("", () -> info.origin().name())) + "\n");
        }
        for (var info : Skript.getSections()) {
            w.write(simpleLine("section", info.getElementClass().getName(), info.getPatterns().length,
                safe("", () -> info.origin().name())) + "\n");
        }
        for (var info : Skript.getStructures()) {
            boolean isEvent = info instanceof ch.njol.skript.lang.SkriptEventInfo;
            w.write(simpleLine(isEvent ? "structure-event" : "structure",
                info.getElementClass().getName(), info.getPatterns().length,
                safe("", () -> info.origin().name())) + "\n");
        }
        var expressions = Skript.getExpressions();
        while (expressions.hasNext()) {
            var info = expressions.next();
            w.write("{\"category\":\"expression\",\"class\":" + q(info.getElementClass().getName())
                + ",\"returnType\":" + q(safe("", () -> info.getReturnType().getName()))
                + ",\"patternCount\":" + info.getPatterns().length
                + ",\"origin\":" + q(safe("", () -> info.origin().name()))
                + "}\n");
        }
        for (JavaFunction<?> fn : Functions.getJavaFunctions()) {
            w.write("{\"category\":\"function\",\"class\":" + q(fn.getClass().getName())
                + ",\"id\":" + q(safe("", fn::name))
                + ",\"returnType\":" + q(safe("", () -> fn.getReturnType().getC().getName()))
                + "}\n");
        }
        // All registered functions by signature (includes entries the
        // JavaFunction list above misses, such as floor).
        java.util.Collection<ch.njol.skript.lang.function.Function<?>> allFunctions =
            safe(null, Functions::getFunctions);
        for (var fn : allFunctions == null ? java.util.List.<ch.njol.skript.lang.function.Function<?>>of() : allFunctions) {
            w.write("{\"category\":\"function-all\",\"class\":" + q(fn.getClass().getName())
                + ",\"id\":" + q(safe("", fn::getName))
                + ",\"returnType\":" + q(safe("", () -> fn.getReturnType().getC().getName()))
                + "}\n");
        }
        for (var info : Classes.getClassInfos()) {
            w.write("{\"category\":\"type\",\"class\":" + q(safe("", () -> info.getC().getName()))
                + ",\"id\":" + q(safe("", info::getCodeName))
                + ",\"requiredPluginCount\":" + safe(0, () -> info.getRequiredPlugins().length)
                + ",\"requiredPlugins\":" + jsonArray(new TreeSet<>(safe(java.util.List.of(), () -> java.util.Arrays.asList(info.getRequiredPlugins()))))
                + "}\n");
        }
        dumpModernRegistry(w);
    }

    // The modern SyntaxRegistry: the legacy getters above miss syntax that
    // was registered only through the new API (e.g. give, stop), so both
    // sources are dumped and merged by the analysis script.
    private void dumpModernRegistry(BufferedWriter w) throws Exception {
        org.skriptlang.skript.registration.SyntaxRegistry registry =
            safe(null, () -> ch.njol.skript.Skript.instance().syntaxRegistry());
        if (registry == null) return;
        dumpModern(w, registry.syntaxes(org.skriptlang.skript.registration.SyntaxRegistry.EFFECT), "modern-effect");
        dumpModern(w, registry.syntaxes(org.skriptlang.skript.registration.SyntaxRegistry.CONDITION), "modern-condition");
        dumpModern(w, registry.syntaxes(org.skriptlang.skript.registration.SyntaxRegistry.SECTION), "modern-section");
        dumpModern(w, registry.syntaxes(org.skriptlang.skript.registration.SyntaxRegistry.STRUCTURE), "modern-structure");
        var expressionInfos = registry.syntaxes(
            org.skriptlang.skript.registration.SyntaxRegistry.EXPRESSION);
        for (var info : expressionInfos) {
            w.write("{\"category\":\"modern-expression\",\"class\":" + q(info.type().getName())
                + ",\"returnType\":" + q(safe("", () -> info.returnType().getName()))
                + ",\"patternCount\":" + info.patterns().size()
                + ",\"origin\":" + q(safe("", () -> info.origin().name()))
                + "}\n");
        }
        var eventInfos = registry.syntaxes(
            org.skriptlang.skript.bukkit.registration.BukkitSyntaxInfos.Event.KEY);
        for (var info : eventInfos) {
            List<String> bukkitEvents = new ArrayList<>();
            try {
                for (var bukkitEvent : info.events()) {
                    bukkitEvents.add(bukkitEvent.getName());
                }
            } catch (Throwable ignored) {
                // events list left empty for this registration
            }
            Collections.sort(bukkitEvents);
            w.write("{\"category\":\"modern-event\",\"class\":" + q(info.type().getName())
                + ",\"id\":" + q(safe("", info::id))
                + ",\"name\":" + q(safe("", info::name))
                + ",\"documentationId\":" + q(safe("", info::documentationId))
                + ",\"bukkitEvents\":" + jsonArray(new TreeSet<>(bukkitEvents))
                + ",\"patternCount\":" + info.patterns().size()
                + ",\"requiredPluginCount\":" + safe(0, () -> info.requiredPlugins().size())
                + ",\"requiredPlugins\":" + jsonArray(new TreeSet<>(safe(java.util.Set.of(), info::requiredPlugins)))
                + ",\"origin\":" + q(safe("", () -> info.origin().name()))
                + "}\n");
        }
    }

    private void dumpModern(
        BufferedWriter w,
        java.util.Collection<? extends org.skriptlang.skript.registration.SyntaxInfo<?>> infos,
        String category
    ) throws Exception {
        for (var info : infos) {
            String line = simpleLine(category, info.type().getName(), info.patterns().size(),
                safe("", () -> info.origin().name()));
            w.write(line + "\n");
        }
    }

    private void dumpPatterns(BufferedWriter w) throws Exception {
        for (var info : Skript.getEffects()) {
            for (String pattern : info.getPatterns()) {
                w.write(patternLine("effect", info.getElementClass().getName(), "", pattern) + "\n");
            }
        }
        for (var info : Skript.getConditions()) {
            for (String pattern : info.getPatterns()) {
                w.write(patternLine("condition", info.getElementClass().getName(), "", pattern) + "\n");
            }
        }
        for (var info : Skript.getSections()) {
            for (String pattern : info.getPatterns()) {
                w.write(patternLine("section", info.getElementClass().getName(), "", pattern) + "\n");
            }
        }
        var expressions = Skript.getExpressions();
        while (expressions.hasNext()) {
            var info = expressions.next();
            for (String pattern : info.getPatterns()) {
                w.write(patternLine("expression", info.getElementClass().getName(), "", pattern) + "\n");
            }
        }
        for (var info : Skript.getEvents()) {
            for (String pattern : info.getPatterns()) {
                w.write(patternLine("event", info.getElementClass().getName(), safe("", info::getId), pattern) + "\n");
            }
        }
    }

    private static String patternLine(String category, String cls, String id, String pattern) {
        return "{\"category\":" + q(category) + ",\"class\":" + q(cls)
            + ",\"id\":" + q(id) + ",\"pattern\":" + q(pattern) + "}";
    }

    private static String simpleLine(String category, String cls, int patterns, String origin) {
        boolean deprecated = false;
        try {
            deprecated = Class.forName(cls).isAnnotationPresent(Deprecated.class);
        } catch (Throwable ignored) {
            // counted as not deprecated
        }
        return "{\"category\":" + q(category) + ",\"class\":" + q(cls)
            + ",\"patternCount\":" + patterns + ",\"origin\":" + q(origin)
            + ",\"deprecated\":" + deprecated + "}";
    }

    private void dumpCorpus(BufferedWriter w) throws Exception {
        List<Script> scripts = new ArrayList<>(ScriptLoader.getLoadedScripts());
        scripts.sort((a, b) -> a.name().compareTo(b.name()));
        var eventInfos = new ArrayList<ch.njol.skript.lang.SkriptEventInfo<?>>(Skript.getEvents());
        for (Script script : scripts) {
            Set<String> elements = new TreeSet<>();
            Set<String> returnTypes = new TreeSet<>();
            Set<String> functions = new TreeSet<>();
            Set<String> events = new TreeSet<>();
            Set<String> unresolvedEvents = new TreeSet<>();
            walk(script.getStructures(), elements, returnTypes, functions, events, unresolvedEvents, eventInfos);
            w.write("{\"script\":" + q(script.name())
                + ",\"elements\":" + jsonArray(elements)
                + ",\"returnTypes\":" + jsonArray(returnTypes)
                + ",\"functions\":" + jsonArray(functions)
                + ",\"events\":" + jsonArray(events)
                + ",\"unresolvedEvents\":" + jsonArray(unresolvedEvents)
                + "}\n");
        }
    }

    /** Primitive/String/enum field fingerprint of an instance (local matching only). */
    private static String fingerprint(Object obj) {
        List<String> parts = new ArrayList<>();
        for (Class<?> c = obj.getClass(); c != null && c != Object.class; c = c.getSuperclass()) {
            for (Field field : c.getDeclaredFields()) {
                if (Modifier.isStatic(field.getModifiers()) || field.isSynthetic()) continue;
                Class<?> type = field.getType();
                boolean simple = type.isPrimitive() || type == String.class || type.isEnum();
                if (!simple) continue;
                try {
                    field.setAccessible(true);
                    Object value = field.get(obj);
                    parts.add(field.getName() + "=" + (value == null ? "" : String.valueOf(value)));
                } catch (Throwable ignored) {
                    // unreadable field: left out of the fingerprint
                }
            }
        }
        Collections.sort(parts);
        return String.join(";", parts);
    }

    private static Set<String> bukkitEventNames(ch.njol.skript.lang.SkriptEventInfo<?> info) {
        Set<String> names = new TreeSet<>();
        for (var bukkitEvent : safe(new Class[0], () -> info.events)) {
            names.add(bukkitEvent.getName());
        }
        return names;
    }

    private void recordEvent(
        ch.njol.skript.lang.SkriptEvent node,
        Set<String> events,
        Set<String> unresolvedEvents,
        List<ch.njol.skript.lang.SkriptEventInfo<?>> eventInfos
    ) {
        Class<?> cls = node.getClass();
        Set<String> nodeBukkit = new TreeSet<>();
        for (var bukkitEvent : safe(new Class[0], node::getEventClasses)) {
            nodeBukkit.add(bukkitEvent.getName());
        }
        List<ch.njol.skript.lang.SkriptEventInfo<?>> candidates = new ArrayList<>();
        for (var info : eventInfos) {
            if (info.getElementClass() == cls) candidates.add(info);
        }
        List<ch.njol.skript.lang.SkriptEventInfo<?>> byBukkit = new ArrayList<>();
        for (var info : candidates) {
            if (bukkitEventNames(info).equals(nodeBukkit)) byBukkit.add(info);
        }
        List<ch.njol.skript.lang.SkriptEventInfo<?>> pool = byBukkit.isEmpty() ? candidates : byBukkit;
        String nodeFingerprint = fingerprint(node);
        List<ch.njol.skript.lang.SkriptEventInfo<?>> byFingerprint = new ArrayList<>();
        for (var info : pool) {
            Object prototype = safe(null, info::instance);
            if (prototype != null && fingerprint(prototype).equals(nodeFingerprint)) {
                byFingerprint.add(info);
            }
        }
        List<ch.njol.skript.lang.SkriptEventInfo<?>> resolved = byFingerprint.isEmpty() ? pool : byFingerprint;
        if (resolved.size() == 1) {
            var info = resolved.get(0);
            events.add(cls.getName() + "#" + safe("", info::getId));
        } else {
            unresolvedEvents.add(cls.getName() + "|" + String.join(",", nodeBukkit) + "|" + nodeFingerprint);
        }
    }

    private static String jsonArray(Collection<String> values) {
        StringBuilder b = new StringBuilder("[");
        boolean first = true;
        for (String value : values) {
            if (!first) b.append(',');
            first = false;
            b.append(q(value));
        }
        return b.append(']').toString();
    }

    // Targeted walk: follow trigger items through their public next-chain
    // and section children, and follow only fields that can hold syntax
    // elements. Everything else (scripts, signatures, caches, Bukkit
    // values) is not traversed, so the walk stays inside one script.
    private void walk(
        Object root,
        Set<String> elements,
        Set<String> returnTypes,
        Set<String> functions,
        Set<String> events,
        Set<String> unresolvedEvents,
        List<ch.njol.skript.lang.SkriptEventInfo<?>> eventInfos
    ) {
        WalkState state = new WalkState(elements, returnTypes, functions, events, unresolvedEvents, eventInfos);
        if (root instanceof Collection<?> collection) {
            for (Object structure : collection) walkStructure(structure, state);
        } else if (root != null) {
            walkStructure(root, state);
        }
    }

    private static final class WalkState {
        final Set<String> elements;
        final Set<String> returnTypes;
        final Set<String> functions;
        final Set<String> events;
        final Set<String> unresolvedEvents;
        final List<ch.njol.skript.lang.SkriptEventInfo<?>> eventInfos;
        final Set<Object> seenItems = Collections.newSetFromMap(new IdentityHashMap<>());
        final Set<Object> seenObjects = Collections.newSetFromMap(new IdentityHashMap<>());

        WalkState(
            Set<String> elements,
            Set<String> returnTypes,
            Set<String> functions,
            Set<String> events,
            Set<String> unresolvedEvents,
            List<ch.njol.skript.lang.SkriptEventInfo<?>> eventInfos
        ) {
            this.elements = elements;
            this.returnTypes = returnTypes;
            this.functions = functions;
            this.events = events;
            this.unresolvedEvents = unresolvedEvents;
            this.eventInfos = eventInfos;
        }
    }

    private void walkStructure(Object structure, WalkState state) {
        if (structure == null) return;
        recordNode(structure, state);
        if (structure instanceof ch.njol.skript.lang.SkriptEvent event) {
            recordEvent(event, state.events, state.unresolvedEvents, state.eventInfos);
            Object trigger = fieldValue(event, "trigger");
            walkObject(trigger, state);
            return;
        }
        walkFields(structure, state);
        // Command bodies live in Brigadier actions built at load time and
        // function bodies in ScriptFunction triggers; neither is reachable
        // through plain fields, so follow those holders explicitly.
        String simpleName = structure.getClass().getSimpleName();
        if (simpleName.equals("StructCommand")) {
            walkCommandBrigadier(structure, state);
        } else if (simpleName.equals("StructFunction")) {
            Object signature = fieldValue(structure, "signature");
            Object scriptName = signature == null ? null : fieldValue(signature, "script");
            Object functionName = signature == null ? null : fieldValue(signature, "name");
            if (scriptName instanceof String script && functionName instanceof String name) {
                Object function = safe(null, () -> Functions.getFunction(script, name));
                if (function != null) walkObject(fieldValue(function, "trigger"), state);
            }
        }
    }

    private void walkCommandBrigadier(Object structure, WalkState state) {
        Object command = fieldValue(structure, "command");
        if (command == null) return;
        Object node = fieldValue(command, "node");
        if (node == null) {
            node = safe(null, () -> command.getClass().getMethod("node").invoke(command));
        }
        walkBrigadierNode(node, state, Collections.newSetFromMap(new IdentityHashMap<>()));
    }

    private void walkBrigadierNode(Object node, WalkState state, Set<Object> seen) {
        if (node == null || !seen.add(node)) return;
        Object command = safe(null, () -> node.getClass().getMethod("getCommand").invoke(node));
        walkCaptured(command, state, seen, 0);
        Object children = safe(null, () -> node.getClass().getMethod("getChildren").invoke(node));
        if (children instanceof Collection<?> collection) {
            for (Object child : collection) walkBrigadierNode(child, state, seen);
        }
    }

    private void walkCaptured(Object obj, WalkState state, Set<Object> seen, int depth) {
        if (obj == null || depth > 14 || !seen.add(obj)) return;
        if (obj.getClass().getSimpleName().equals("ScriptCommandExecutor")) {
            walkObject(fieldValue(obj, "trigger"), state);
            return;
        }
        if (obj instanceof ch.njol.skript.lang.TriggerItem) {
            walkObject(obj, state);
            return;
        }
        if (obj instanceof Collection<?> collection) {
            for (Object value : collection) walkCaptured(value, state, seen, depth + 1);
            return;
        }
        if (obj.getClass().isArray()) {
            int len = Array.getLength(obj);
            for (int i = 0; i < len; i++) walkCaptured(Array.get(obj, i), state, seen, depth + 1);
            return;
        }
        String name = obj.getClass().getName();
        if (!(name.startsWith("ch.njol.skript.") || name.startsWith("org.skriptlang.skript."))) return;
        for (Class<?> c = obj.getClass(); c != null && c != Object.class; c = c.getSuperclass()) {
            for (Field field : c.getDeclaredFields()) {
                if (Modifier.isStatic(field.getModifiers())) continue;
                Object value;
                try {
                    field.setAccessible(true);
                    value = field.get(obj);
                } catch (Throwable t) {
                    continue;
                }
                walkCaptured(value, state, seen, depth + 1);
            }
        }
    }

    private void recordNode(Object obj, WalkState state) {
        if (obj instanceof SyntaxElement) {
            state.elements.add(obj.getClass().getName());
            if (obj instanceof Expression<?> expr) {
                String rt = safe("", () -> expr.getReturnType().getName());
                if (!rt.isEmpty()) state.returnTypes.add(rt);
            }
        }
        if (obj instanceof ch.njol.skript.lang.function.Function<?> fn) {
            String name = safe("", fn::getName);
            if (!name.isEmpty()) state.functions.add(name);
        }
    }

    private void walkTriggerItem(Object item, WalkState state) {
        Object current = item;
        while (current instanceof ch.njol.skript.lang.TriggerItem triggerItem) {
            if (!state.seenItems.add(triggerItem)) return;
            recordNode(triggerItem, state);
            walkFields(triggerItem, state);
            if (triggerItem instanceof ch.njol.skript.lang.TriggerSection) {
                walkTriggerItem(fieldValue(triggerItem, "first"), state);
            }
            current = safe(null, triggerItem::getNext);
        }
    }

    private void walkObject(Object obj, WalkState state) {
        if (obj == null) return;
        if (obj instanceof ch.njol.skript.lang.TriggerItem) {
            walkTriggerItem(obj, state);
            return;
        }
        if (obj instanceof SyntaxElement) {
            if (!state.seenObjects.add(obj)) return;
            recordNode(obj, state);
            if (obj instanceof ch.njol.skript.lang.SkriptEvent event) {
                recordEvent(event, state.events, state.unresolvedEvents, state.eventInfos);
                walkObject(fieldValue(event, "trigger"), state);
            }
            walkFields(obj, state);
            return;
        }
        Class<?> cls = obj.getClass();
        if (cls.getSimpleName().contains("FunctionReference")) {
            Object name = fieldValue(obj, "name");
            if (name instanceof String text && !text.isEmpty()) state.functions.add(text);
            Object signature = fieldValue(obj, "cachedSignature");
            recordSignatureName(signature, state);
            walkObject(fieldValue(obj, "arguments"), state);
            return;
        }
        if (cls.getSimpleName().contains("Signature")) {
            recordSignatureName(obj, state);
            return;
        }
        if (obj instanceof Collection<?> collection) {
            if (!state.seenObjects.add(obj)) return;
            for (Object value : collection) walkObject(value, state);
            return;
        }
        if (obj instanceof Map<?, ?> map) {
            if (!state.seenObjects.add(obj)) return;
            for (Object value : map.values()) walkObject(value, state);
            return;
        }
        if (cls.isArray()) {
            int len = Array.getLength(obj);
            for (int i = 0; i < len; i++) walkObject(Array.get(obj, i), state);
            return;
        }
        String name = cls.getName();
        if (name.startsWith("ch.njol.skript.") || name.startsWith("org.skriptlang.skript.")) {
            if (!state.seenObjects.add(obj)) return;
            walkFields(obj, state);
        }
    }

    private void recordSignatureName(Object signature, WalkState state) {
        if (signature == null) return;
        Object name = fieldValue(signature, "name");
        if (name instanceof String text && !text.isEmpty()) {
            state.functions.add(text);
            return;
        }
        String viaMethod = safe("", () -> {
            var method = signature.getClass().getMethod("getName");
            Object value = method.invoke(signature);
            return value instanceof String text ? text : "";
        });
        if (!viaMethod.isEmpty()) state.functions.add(viaMethod);
    }

    private void walkFields(Object obj, WalkState state) {
        for (Class<?> c = obj.getClass(); c != null && c != Object.class; c = c.getSuperclass()) {
            for (Field field : c.getDeclaredFields()) {
                if (Modifier.isStatic(field.getModifiers()) || field.isSynthetic()) continue;
                if (field.getName().equals("trigger") && obj instanceof ch.njol.skript.lang.SkriptEvent) {
                    continue; // handled with the event itself
                }
                if (field.getName().equals("next") || field.getName().equals("parent") || field.getName().equals("first")) {
                    continue; // the trigger-item chain is walked explicitly
                }
                Class<?> type = field.getType();
                boolean holdsSyntax = SyntaxElement.class.isAssignableFrom(type)
                    || ch.njol.skript.lang.TriggerItem.class.isAssignableFrom(type)
                    || type.isArray()
                    || Collection.class.isAssignableFrom(type)
                    || Map.class.isAssignableFrom(type)
                    || type == Object.class
                    || type.getSimpleName().contains("Function")
                    || type.getSimpleName().contains("Signature")
                    || type.getSimpleName().contains("Conditional")
                    || type.getSimpleName().contains("Condition");
                if (!holdsSyntax) continue;
                Object value;
                try {
                    field.setAccessible(true);
                    value = field.get(obj);
                } catch (Throwable t) {
                    continue;
                }
                walkObject(value, state);
            }
        }
    }

    private static Object fieldValue(Object obj, String name) {
        for (Class<?> c = obj.getClass(); c != null && c != Object.class; c = c.getSuperclass()) {
            try {
                Field field = c.getDeclaredField(name);
                field.setAccessible(true);
                return field.get(obj);
            } catch (Throwable ignored) {
                // try the superclass
            }
        }
        return null;
    }

    @Override
    public void onEnable() {
        getDataFolder().mkdirs();
        getServer().getScheduler().runTaskLater(this, () -> {
            try {
                File registry = new File(getDataFolder(), "registry.jsonl");
                try (BufferedWriter w = new BufferedWriter(new FileWriter(registry))) {
                    dumpRegistry(w);
                }
                File corpus = new File(getDataFolder(), "corpus.jsonl");
                try (BufferedWriter w = new BufferedWriter(new FileWriter(corpus))) {
                    dumpCorpus(w);
                }
                // Local-only aid for partial judgements (which forms exist).
                // extract.sh copies it into the gitignored raw/ folder; the
                // pattern texts themselves are never committed.
                File patterns = new File(getDataFolder(), "patterns.jsonl");
                try (BufferedWriter w = new BufferedWriter(new FileWriter(patterns))) {
                    dumpPatterns(w);
                }
                // Completion marker: extract.sh refuses partial dumps, so a
                // dump that died midway (exception above) never writes this.
                try (BufferedWriter w = new BufferedWriter(new FileWriter(new File(getDataFolder(), "done.txt")))) {
                    w.write("ok\n");
                }
                getLogger().info("coverage dump written: " + registry.getAbsolutePath());
            } catch (Throwable t) {
                new File(getDataFolder(), "done.txt").delete();
                getLogger().severe("coverage dump failed: " + t);
                t.printStackTrace();
            } finally {
                getServer().shutdown();
            }
        }, 80L);
    }
}
