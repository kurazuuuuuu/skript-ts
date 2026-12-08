package net.krz.skriptts.api;

/** Runs an extension statement. An exception is logged and the script continues with the next statement. */
@FunctionalInterface
public interface StatementHandler {
    void run(Call call);
}
