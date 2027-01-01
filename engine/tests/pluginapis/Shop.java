package net.krz.skriptts.pluginapis;

import net.krz.skriptts.pluginapis.impl.Engine;

import java.time.Duration;
import java.util.Optional;
import java.util.concurrent.CompletableFuture;

/** The public API of a pretended plugin, for PluginApisTest. */
public class Shop implements Compass {
    public enum State { OPEN, CLOSED }

    public static final class Person {
        public final String name = "Ann";
    }

    public static final class North implements Direction {
        @Override public String name() { return "north"; }
    }

    static final class Internals {
        public void run() { }
    }

    public static int sold;
    private final String hidden = "hidden";

    public static Shop make() { return new Shop(); }

    /** The last text echo was called with; null until the first call. */
    public static String lastEcho;

    public String echo(String value) {
        lastEcho = value;
        return value;
    }

    public String which(int value) { return "int"; }
    public String which(double value) { return "double"; }
    public String which(String value) { return "String"; }
    public String either(String value) { return "String"; }
    public String either(Integer value) { return "Integer"; }

    public double half(double value) {
        if (value < 0) throw new IllegalArgumentException("negative");
        return value / 2;
    }

    public Shop sell() {
        sold++;
        return this;
    }

    public float price() { return 12.3f; }
    public Person owner() { return new Person(); }
    public Person nobody() { return null; }
    public Optional<Person> found(boolean there) { return there ? Optional.of(new Person()) : Optional.empty(); }
    public State state(State state) { return state; }
    public long millis(Duration duration) { return duration.toMillis(); }
    public String join(String a, String b, int c) { return a + " " + b + " " + c; }
    public boolean not(boolean value) { return !value; }
    public CompletableFuture<String> later() { return new CompletableFuture<>(); }
    @Override public North closest() { return new North(); }
    public Internals internals() { return new Internals(); }
    public Engine implementation() { return new Engine(); }
    private String secret() { return hidden; }
}
