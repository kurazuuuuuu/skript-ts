package net.krz.skriptts;

import net.kyori.adventure.text.Component;
import org.bukkit.Bukkit;
import org.bukkit.Material;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;

import static net.krz.skriptts.Values.*;

/** Parsing the arguments of script commands, with the original's error messages. */
final class Commands {

    private Commands() {
    }

    /**
     * The failure a sender who may not address the command gets:
     * exactly the unknown-command failure (a single Component
     * message, like ArgMatcher.sendError — the String overload
     * would split the two lines into separate packets). Shared by
     * the permission gate and the executable-by gate (feedback
     * C6), which both make the command behave as unknown.
     */
    static void rejectAsUnknownCommand(CommandSender sender, String input) {
        sender.sendMessage(net.kyori.adventure.text.Component.text(
                "Unknown or incomplete command. See below for error\n"
                        + syntaxContext(input, input.length())));
    }

    /**
     * Brigadier's error context line: the input from ten
     * characters before the error cursor (prefixed with "..."
     * when the cursor is past ten) through the end of the input,
     * followed by "<--[HERE]".
     */
    private static String syntaxContext(String input, int cursor) {
        StringBuilder sb = new StringBuilder();
        if (cursor > 10) sb.append("...");
        sb.append(input.substring(Math.max(0, cursor - 10)));
        sb.append("<--[HERE]");
        return sb.toString();
    }

    // ------------------------------------------------------------------
    // Command argument matching (phase 20)
    //
    // Semantics probed against the real Skript 2.17.1, which
    // registers its commands with Brigadier — the failure modes
    // below are Brigadier's, with its exact message texts:
    //
    // - A text argument consumes one token, or the rest of the
    //   line in last position. Every other type consumes one token.
    // - Optional arguments are matched by backtracking: when the
    //   remainder fails after consuming an optional argument, the
    //   matcher retries with the argument omitted (an optional
    //   integer before a text reads "hello" as the text, not as a
    //   failed number).
    // - When every branch fails, the error that got furthest
    //   through the input wins; at the same position a type error
    //   beats the structural ones. The player-not-found error is
    //   the one failure with no context line.
    // - Running out of input with required arguments left is the
    //   "incomplete" failure: the declared usage line when there
    //   is one, the generic unknown/incomplete message otherwise.
    //   Leftover tokens are "Incorrect argument for command".
    // - One deliberate divergence, shared with the item form:
    //   Brigadier's reader can stop mid-token (it reads "12" out
    //   of "12a"); the matcher works on whole space-separated
    //   tokens, so junk inside a numeric token is a type error
    //   for the whole token.
    // ------------------------------------------------------------------

    static final class ArgMatcher {
        private final List<Map<String, Object>> specs;
        private final String[] tokens;
        /** offsets[i] = index of token i in the input; offsets[tokens.length] = the input length. */
        private final int[] offsets;
        private final String input;
        private final String usage;
        private String bestReason;
        private int bestCursor = -1;
        private int bestPriority = -1;
        private boolean bestContext;

        ArgMatcher(List<Map<String, Object>> specs, String[] tokens, String label, String input, String usage) {
            this.specs = specs;
            this.tokens = tokens;
            this.input = input;
            this.usage = usage;
            this.offsets = new int[tokens.length + 1];
            int pos = label.length();
            for (int i = 0; i < tokens.length; i++) {
                pos += 1;
                this.offsets[i] = pos;
                pos += tokens[i].length();
            }
            this.offsets[tokens.length] = input.length();
        }

        /** The parsed values (one per spec, null for an omitted optional), or null with an error recorded. */
        List<Object> match() {
            return matchFrom(0, 0);
        }

        void sendError(CommandSender sender) {
            // One chat message: the reason, and the context line
            // after an embedded newline — the wire shape the
            // original's Brigadier feedback takes (a behavior
            // test reads it as a single message entry). It must
            // go out as a Component: Paper's sendMessage(String)
            // SPLITS a multi-line string into one packet per
            // line, while a component's text keeps the newline
            // inside a single packet (measured in both modes).
            sender.sendMessage(net.kyori.adventure.text.Component.text(bestContext
                    ? bestReason + "\n" + syntaxContext(input, bestCursor)
                    : bestReason));
        }

        private void fail(String reason, int cursor, int priority, boolean context) {
            if (cursor > bestCursor || (cursor == bestCursor && priority > bestPriority)) {
                bestReason = reason;
                bestCursor = cursor;
                bestPriority = priority;
                bestContext = context;
            }
        }

        private List<Object> matchFrom(int specIdx, int tokIdx) {
            if (specIdx == specs.size()) {
                if (tokIdx == tokens.length) return new ArrayList<>();
                fail("Incorrect argument for command", offsets[tokIdx], 1, true);
                return null;
            }
            Map<String, Object> spec = specs.get(specIdx);
            boolean optional = Boolean.TRUE.equals(spec.get("optional"));
            if (tokIdx >= tokens.length) {
                // Out of input: fine when every remaining argument
                // is optional (each reads as no value); otherwise
                // the invocation is incomplete.
                boolean restOptional = true;
                for (int i = specIdx; i < specs.size(); i++) {
                    if (!Boolean.TRUE.equals(specs.get(i).get("optional"))) {
                        restOptional = false;
                        break;
                    }
                }
                if (restOptional) {
                    List<Object> out = new ArrayList<>();
                    for (int i = specIdx; i < specs.size(); i++) out.add(null);
                    return out;
                }
                if (usage != null) {
                    fail(usage, input.length(), 1, false);
                } else {
                    fail("Unknown or incomplete command. See below for error", input.length(), 1, true);
                }
                return null;
            }
            Consumed consumed = consume(spec, specIdx == specs.size() - 1, tokIdx);
            if (consumed != null) {
                List<Object> rest = matchFrom(specIdx + 1, consumed.nextTok());
                if (rest != null) {
                    rest.add(0, consumed.value());
                    return rest;
                }
            }
            if (optional) {
                List<Object> rest = matchFrom(specIdx + 1, tokIdx);
                if (rest != null) {
                    rest.add(0, null);
                    return rest;
                }
            }
            return null;
        }

        private record Consumed(Object value, int nextTok) {
        }

        /** Parse the token(s) for one spec at tokIdx; null (with the error recorded) when the parse fails. */
        private Consumed consume(Map<String, Object> spec, boolean last, int tokIdx) {
            String token = tokens[tokIdx];
            int start = offsets[tokIdx];
            switch (str(spec.get("type"))) {
                case "text" -> {
                    if (last) {
                        return new Consumed(
                                String.join(" ", List.of(tokens).subList(tokIdx, tokens.length)),
                                tokens.length);
                    }
                    return new Consumed(token, tokIdx + 1);
                }
                case "integer" -> {
                    Double v = parseLongArg(token, start);
                    return v == null ? null : new Consumed(v, tokIdx + 1);
                }
                case "number" -> {
                    Double v = parseDoubleArg(token, start);
                    return v == null ? null : new Consumed(v, tokIdx + 1);
                }
                case "boolean" -> {
                    if (token.equals("true")) return new Consumed(Boolean.TRUE, tokIdx + 1);
                    if (token.equals("false")) return new Consumed(Boolean.FALSE, tokIdx + 1);
                    fail("Invalid boolean: expected 'true' or 'false' but found '" + token + "'", start, 2, true);
                    return null;
                }
                case "player" -> {
                    if (token.startsWith("@")) {
                        fail("Selector not allowed", start, 2, true);
                        return null;
                    }
                    for (Player p : Bukkit.getOnlinePlayers()) {
                        if (p.getName().equalsIgnoreCase(token)) return new Consumed(p, tokIdx + 1);
                    }
                    // The player-not-found error carries no context
                    // line (probed); its cursor sits past the token
                    // so it beats the structural errors of the
                    // branches that did not take the argument.
                    fail("No player was found", start + token.length(), 2, false);
                    return null;
                }
                case "offlinePlayer" -> {
                    if (token.startsWith("@")) {
                        fail("Selector not allowed", start, 2, true);
                        return null;
                    }
                    return new Consumed(Bukkit.getOfflinePlayer(token), tokIdx + 1);
                }
                case "item" -> {
                    String name = parseItemArg(token, start);
                    return name == null ? null : new Consumed(name, tokIdx + 1);
                }
                default -> {
                    return null;
                }
            }
        }

        private Double parseLongArg(String token, int start) {
            char first = token.isEmpty() ? '\0' : token.charAt(0);
            if (!(first == '-' || (first >= '0' && first <= '9'))) {
                fail("Expected long", start, 2, true);
                return null;
            }
            try {
                return (double) Long.parseLong(token);
            } catch (NumberFormatException e) {
                fail("Invalid long '" + token + "'", start, 2, true);
                return null;
            }
        }

        private Double parseDoubleArg(String token, int start) {
            // Brigadier's number reader accepts only digits, dots
            // and a leading minus — no exponent, no NaN/Infinity
            // spellings — and every failure reads the same.
            if (!token.matches("-?([0-9]+(\\.[0-9]*)?|\\.[0-9]+)")) {
                fail("Expected double", start, 2, true);
                return null;
            }
            try {
                return Double.parseDouble(token);
            } catch (NumberFormatException e) {
                fail("Expected double", start, 2, true);
                return null;
            }
        }

        /** An item id token to the subset's item value (its Skript type name), or null with the error recorded. */
        private String parseItemArg(String token, int start) {
            String shown = token;
            String path = token;
            int colon = token.indexOf(':');
            if (colon >= 0) {
                if (!token.substring(0, colon).equals("minecraft")) {
                    fail("Unknown item '" + token + "'", start, 2, true);
                    return null;
                }
                path = token.substring(colon + 1);
            } else {
                shown = "minecraft:" + token;
            }
            Material material = null;
            if (path.matches("[a-z0-9_.]+")) {
                try {
                    material = Material.valueOf(path.toUpperCase(Locale.ROOT));
                } catch (IllegalArgumentException e) {
                    material = null;
                }
            }
            if (material == null || (!material.isItem() && material != Material.AIR)) {
                fail("Unknown item '" + shown + "'", start, 2, true);
                return null;
            }
            return materialName(material);
        }
    }
}
