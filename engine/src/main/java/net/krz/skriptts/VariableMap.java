package net.krz.skriptts;

import java.util.ArrayList;
import java.util.Collection;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Variables by key ("name" or "name::index"), in the order they were
 * first set, with an index of the lists: the keys below one name are
 * found without going through every other variable.
 *
 * The index groups the keys by what stands before their first "::",
 * so a list below a list ({a::b::*}) goes through all of {a::*}.
 */
final class VariableMap {
    /** The keys of one list, those of the lists below it included. */
    private static final class Group {
        /** In the order of the map itself. */
        final Set<String> keys = new LinkedHashSet<>(4);
        /** Every index from 1 up to, but without, this one is in use. */
        int free = 1;
        /** How many keys end in an index that counts as a whole number, but is not written like one ("05"). */
        int aliases;
    }

    private static final int MAX_PLAIN_INDEX = 999_999_999;

    private final Map<String, Object> values = new LinkedHashMap<>();
    /** By name; null until there is a list, as most local variables are none. */
    private Map<String, Group> groups;

    Object get(String key) {
        return values.get(key);
    }

    boolean containsKey(String key) {
        return values.containsKey(key);
    }

    int size() {
        return values.size();
    }

    /** To read only: a change here would miss the index. */
    Set<Map.Entry<String, Object>> entries() {
        return values.entrySet();
    }

    /** Set a variable; null removes it. */
    void set(String key, Object value) {
        if (value == null) {
            remove(key);
            return;
        }
        if (values.put(key, value) != null) return;
        int at = key.indexOf("::");
        if (at < 0) return;
        if (groups == null) groups = new HashMap<>();
        Group group = groups.computeIfAbsent(key.substring(0, at), name -> new Group());
        group.keys.add(key);
        if (isAlias(key)) group.aliases++;
    }

    /** Remove a variable and return the value it had. */
    Object remove(String key) {
        Object old = values.remove(key);
        int at = old == null ? -1 : key.indexOf("::");
        if (at < 0) return old;
        String name = key.substring(0, at);
        Group group = groups.get(name);
        group.keys.remove(key);
        if (group.keys.isEmpty()) {
            groups.remove(name);
            return old;
        }
        if (isAlias(key)) group.aliases--;
        int index = plainIndex(key, at + 2);
        if (index > 0 && index < group.free) group.free = index;
        return old;
    }

    void clear() {
        values.clear();
        groups = null;
    }

    /** A copy of the keys that start with the prefix, in the order of the map. */
    List<String> keysWithPrefix(String prefix) {
        Collection<String> from = values.keySet();
        int at = prefix.indexOf("::");
        if (at >= 0) {
            Group group = group(prefix.substring(0, at));
            if (group == null) return new ArrayList<>();
            if (at + 2 == prefix.length()) return new ArrayList<>(group.keys);
            from = group.keys;
        }
        List<String> out = new ArrayList<>();
        for (String key : from) {
            if (key.startsWith(prefix)) out.add(key);
        }
        return out;
    }

    void removePrefix(String prefix) {
        for (String key : keysWithPrefix(prefix)) remove(key);
    }

    /** The smallest whole number, not below a positive one, that is no index of the list {base::*}. */
    int firstFree(String base, int from) {
        String prefix = base + "::";
        int at = prefix.indexOf("::");
        Group group = group(prefix.substring(0, at));
        if (group == null) return from;
        if (group.aliases > 0) return firstUnused(prefix, from);
        int i = from;
        if (at == base.length()) {
            while (values.containsKey(prefix + group.free)) group.free++;
            i = Math.max(from, group.free);
        }
        while (values.containsKey(prefix + i)) i++;
        return i;
    }

    /** The same by the plain rule: what each index of the list reads as counts, however it is written. */
    private int firstUnused(String prefix, int from) {
        Set<Double> used = new HashSet<>();
        for (String key : keysWithPrefix(prefix)) {
            String index = key.substring(prefix.length());
            if (!index.contains("::") && Engine.decodeIndex(index) instanceof Double number) used.add(number);
        }
        int i = from;
        while (used.contains((double) i)) i++;
        return i;
    }

    private Group group(String name) {
        return groups == null ? null : groups.get(name);
    }

    /** The number that the rest of the key is, or 0 if it is none from 1 to MAX_PLAIN_INDEX in its usual form. */
    private static int plainIndex(String key, int from) {
        int length = key.length() - from;
        if (length < 1 || length > 9 || key.charAt(from) == '0') return 0;
        int n = 0;
        for (int i = from; i < key.length(); i++) {
            char c = key.charAt(i);
            if (c < '0' || c > '9') return 0;
            n = n * 10 + (c - '0');
        }
        return n;
    }

    /** Larger numbers do not matter: no list has that many entries. */
    private static boolean isAlias(String key) {
        int from = key.lastIndexOf("::") + 2;
        return plainIndex(key, from) == 0
                && Engine.decodeIndex(key.substring(from)) instanceof Double number
                && number >= 1 && number <= MAX_PLAIN_INDEX && number == Math.rint(number);
    }
}
