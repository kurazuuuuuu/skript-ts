package net.krz.skriptts;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Random;
import java.util.logging.Logger;

/**
 * Unit checks for which handlers an event runs, and in which order,
 * run by engine/test.sh. The engine sorts the handlers by event when
 * a program is loaded; random programs (fixed seed) are compared with
 * the plain rule: every handler of the event in the order of the
 * program, sorted by priority.
 */
public final class EventOrderTest {
    private static final String[] EVENTS = {"join", "firstJoin", "quit", "move"};
    /** In the order in which they run; a handler without one runs along with "high". */
    private static final List<String> PRIORITIES = List.of("lowest", "low", "normal", "high", "highest", "monitor");

    private static final List<Object> ran = new ArrayList<>();

    private static final class NotingFeature extends Feature {
        NotingFeature(Engine engine) {
            super(engine);
        }

        @Override
        void register(Kinds on) {
            on.statement("note", (stmt, ctx, cont) -> {
                ran.add(stmt.get("id"));
                cont.run();
            });
        }
    }

    private static int rank(Map<String, Object> handler) {
        Object priority = handler.get("priority");
        return PRIORITIES.indexOf(priority == null ? "high" : (String) priority);
    }

    private static List<Object> expected(List<Map<String, Object>> program, String event, boolean firstJoin) {
        List<Map<String, Object>> handlers = new ArrayList<>();
        for (Map<String, Object> top : program) {
            if (!"event".equals(top.get("kind"))) continue;
            Object own = top.get("event");
            if (event.equals(own) || firstJoin && event.equals("join") && "firstJoin".equals(own)) handlers.add(top);
        }
        handlers.sort(Comparator.comparingInt(EventOrderTest::rank));
        return new ArrayList<>(handlers.stream().map(top -> top.get("id")).toList());
    }

    public static void main(String[] args) {
        Random random = new Random(1);
        Engine engine = new Engine(null, Logger.getLogger("EventOrderTest"), self -> new Feature[] {new NotingFeature(self)});
        int different = 0;
        int handlersRun = 0;
        for (int round = 0; round < 3000; round++) {
            List<Map<String, Object>> program = new ArrayList<>();
            for (int id = random.nextInt(14); id > 0; id--) {
                Map<String, Object> top = new HashMap<>();
                top.put("kind", random.nextInt(8) == 0 ? "command" : "event");
                top.put("event", EVENTS[random.nextInt(EVENTS.length)]);
                int priority = random.nextInt(PRIORITIES.size() + 2);
                if (priority < PRIORITIES.size()) top.put("priority", PRIORITIES.get(priority));
                top.put("id", id);
                top.put("body", List.of(Map.of("kind", "note", "id", id)));
                program.add(top);
            }
            engine.setProgram(program);
            for (String event : EVENTS) {
                boolean firstJoin = event.equals("join") && random.nextBoolean();
                ran.clear();
                engine.fireEvent(event, new Engine.Ctx(), firstJoin);
                handlersRun += ran.size();
                if (!ran.equals(expected(program, event, firstJoin))) different++;
            }
        }
        if (different > 0 || handlersRun < 1000) {
            System.out.println("FAIL - events run other handlers than expected in " + different + " cases of 12000 ("
                    + handlersRun + " handlers run)");
            System.exit(1);
        }
        System.out.println("ok - 12000 events run the handlers of the plain rule in its order (" + handlersRun + " handlers)");
    }
}
