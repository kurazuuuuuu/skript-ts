package net.krz.skriptts;

import org.bukkit.Bukkit;

import static net.krz.skriptts.Values.*;

/** Console: the handlers of its node kinds, and what only they use. */
final class ConsoleFeature extends Feature {
    ConsoleFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("executeConsoleCommand", (stmt, ctx, cont) -> {
            // Console command execution (ext-console U1,
            // core): dispatch the rendered command text as
            // the server console sender, so it runs with
            // full console permissions and its feedback
            // goes to the console / log, not to a player.
            // The original's own examples write the command
            // with a leading slash ("/stop"); Bukkit's
            // dispatchCommand expects no slash, so exactly
            // one leading slash is stripped. A missing or
            // empty command (or a bare "/") is a no-op.
            //
            // A command Bukkit throws on (a malformed known
            // command such as an incomplete vanilla one, or a
            // plugin command whose executor throws) must not
            // abort the trigger: probed against the real
            // Skript 2.17.1, the original logs the failure
            // and the following statements still run. So the
            // dispatch alone is wrapped — never cont.run(),
            // whose own exceptions belong to later statements
            // and must neither be swallowed nor run twice —
            // and only Exception is caught, never Error. The
            // warning names the command and the root cause. A
            // malformed command needs no more than that; for
            // any other failure the exception is logged too,
            // so its stack trace is not lost.
            String command = renderText(node(stmt.get("command")), ctx);
            if (command != null) {
                if (command.startsWith("/")) command = command.substring(1);
                if (!command.isEmpty()) {
                    try {
                        Bukkit.dispatchCommand(Bukkit.getConsoleSender(), command);
                    } catch (Exception e) {
                        Throwable cause = e;
                        while (cause.getCause() != null && cause.getCause() != cause) {
                            cause = cause.getCause();
                        }
                        String detail = cause.getMessage() != null
                                ? cause.getMessage()
                                : e.getMessage() != null ? e.getMessage() : String.valueOf(cause);
                        String warning = "skript-ts: console command '" + command + "' failed: " + detail;
                        // Compared by name: Brigadier is not on
                        // the engine's compile classpath.
                        if (cause.getClass().getName()
                                .equals("com.mojang.brigadier.exceptions.CommandSyntaxException")) {
                            logger.warning(warning);
                        } else {
                            logger.log(java.util.logging.Level.WARNING, warning, e);
                        }
                    }
                }
            }
            cont.run();
        });
    }
}
