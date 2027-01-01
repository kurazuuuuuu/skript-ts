package net.krz.skriptts;

import io.papermc.paper.event.player.AsyncChatEvent;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.inventory.CraftItemEvent;
import org.bukkit.event.player.PlayerBedEnterEvent;
import org.bukkit.event.player.PlayerBedLeaveEvent;
import org.bukkit.event.player.PlayerItemConsumeEvent;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.event.player.PlayerQuitEvent;
import org.bukkit.event.player.PlayerRespawnEvent;
import org.bukkit.event.player.PlayerSwapHandItemsEvent;
import org.bukkit.event.player.PlayerToggleSneakEvent;
import org.bukkit.event.player.PlayerToggleSprintEvent;

import static net.krz.skriptts.Items.*;

/** Player events: the handlers of its node kinds, the server events it fires, and what only they use. */
final class PlayerEventsFeature extends Feature implements Listener {
    PlayerEventsFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.expression("chatMessage", (expr, ctx) -> ctx.chatMessage);
        // A message of no value (an unset variable) changes nothing;
        // only a literal null, which leaves no text node, removes it.
        // Anywhere but in the event itself there is nothing to set,
        // and after a wait the server has already sent its line.
        on.statement("setJoinMessage", (stmt, ctx, cont) -> {
            if (ctx.connectionEvent instanceof PlayerJoinEvent event) {
                if (stmt.get("text") == null) {
                    event.joinMessage(null);
                } else {
                    Component message = shownComponent(stmt.get("text"), ctx);
                    if (message != null) event.joinMessage(message);
                }
            }
            cont.run();
        });
        on.statement("setQuitMessage", (stmt, ctx, cont) -> {
            if (ctx.connectionEvent instanceof PlayerQuitEvent event) {
                if (stmt.get("text") == null) {
                    event.quitMessage(null);
                } else {
                    Component message = shownComponent(stmt.get("text"), ctx);
                    if (message != null) event.quitMessage(message);
                }
            }
            cont.run();
        });
        on.condition("sprintStarts", (cond, ctx) ->
                ctx.cancellable instanceof PlayerToggleSprintEvent event && event.isSprinting());
    }

    @EventHandler
    public void onJoin(PlayerJoinEvent event) {
        Player player = event.getPlayer();
        engine.playerJoins(player);
        Engine.Ctx ctx = baseCtx(player);
        ctx.connectionEvent = event;
        engine.fireEvent("join", ctx, !player.hasPlayedBefore());
    }

    @EventHandler
    public void onQuit(PlayerQuitEvent event) {
        engine.playerQuits(event.getPlayer());
        Engine.Ctx ctx = baseCtx(event.getPlayer());
        ctx.connectionEvent = event;
        engine.fireEvent("quit", ctx, false);
    }

    @EventHandler
    public void onChat(AsyncChatEvent event) {
        // Chat is async; script effects (messages, inventory, teleports)
        // belong on the main thread, so capture the plain data and hop.
        Player player = event.getPlayer();
        String message = PlainTextComponentSerializer.plainText().serialize(event.message());
        engine.delayHost.runLater(0, () -> {
            Engine.Ctx ctx = baseCtx(player);
            ctx.chatMessage = message;
            engine.fireEvent("chat", ctx, false);
        });
    }

    @EventHandler
    public void onRespawn(PlayerRespawnEvent event) {
        // No cancellable is packed: Skript rejects "cancel event"
        // inside an on-respawn handler at parse time ("An on
        // respawn event cannot be cancelled"), and Bukkit's
        // respawn event is not cancellable either — a cancel in
        // an engine handler is the established no-op.
        engine.fireEvent("respawn", baseCtx(event.getPlayer()), false);
    }

    @EventHandler
    public void onBedEnter(PlayerBedEnterEvent event) {
        Engine.Ctx ctx = baseCtx(event.getPlayer());
        ctx.eventBlock = event.getBed();
        ctx.cancellable = event;
        engine.fireEvent("bedEnter", ctx, false);
    }

    @EventHandler
    public void onBedLeave(PlayerBedLeaveEvent event) {
        // PlayerBedLeaveEvent is not cancellable in Bukkit.
        Engine.Ctx ctx = baseCtx(event.getPlayer());
        ctx.eventBlock = event.getBed();
        engine.fireEvent("bedLeave", ctx, false);
    }

    // ------------------------------------------------------------------
    // More events (feedback batch D): consume, craft, toggle
    // sneak — core language, fired from the Bukkit events the
    // task spec names — plus the swap-hand event,
    // which is engine-only (Skript has no header for it under
    // any spelling, so Skript-mode deployment skips scripts
    // that use it; see ENGINE_ONLY_EVENTS on the TS side).
    // ------------------------------------------------------------------

    @EventHandler
    public void onConsume(PlayerItemConsumeEvent event) {
        Engine.Ctx ctx = baseCtx(event.getPlayer());
        ctx.eventItem = normalizeItem(event.getItem());
        ctx.cancellable = event;
        engine.fireEvent("consume", ctx, false);
    }

    @EventHandler
    public void onCraft(CraftItemEvent event) {
        if (!(event.getWhoClicked() instanceof Player player)) return;
        Engine.Ctx ctx = baseCtx(player);
        ctx.eventItem = normalizeItem(event.getRecipe().getResult());
        ctx.eventInventory = event.getInventory();
        ctx.cancellable = event;
        engine.fireEvent("craft", ctx, false);
    }

    @EventHandler
    public void onToggleSneak(PlayerToggleSneakEvent event) {
        Engine.Ctx ctx = baseCtx(event.getPlayer());
        ctx.cancellable = event;
        engine.fireEvent("toggleSneak", ctx, false);
    }

    @EventHandler
    public void onToggleSprint(PlayerToggleSprintEvent event) {
        Engine.Ctx ctx = baseCtx(event.getPlayer());
        ctx.cancellable = event;
        engine.fireEvent("toggleSprint", ctx, false);
    }

    @EventHandler
    public void onSwapHand(PlayerSwapHandItemsEvent event) {
        // The event-item is the item moving INTO the main hand
        // (the event's main-hand item is the post-swap one).
        Engine.Ctx ctx = baseCtx(event.getPlayer());
        ctx.eventItem = normalizeItem(event.getMainHandItem());
        ctx.cancellable = event;
        engine.fireEvent("swapHand", ctx, false);
    }
}
