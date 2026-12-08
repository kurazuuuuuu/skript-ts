package net.krz.skriptts.api;

/** Tests an extension condition. An exception is logged and the condition is false. */
@FunctionalInterface
public interface ConditionHandler {
    boolean test(Call call);
}
