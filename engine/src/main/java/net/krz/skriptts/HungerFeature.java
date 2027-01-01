package net.krz.skriptts;

import io.papermc.paper.datacomponent.DataComponentTypes;
import io.papermc.paper.datacomponent.item.FoodProperties;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.entity.EntityExhaustionEvent;
import org.bukkit.event.entity.EntityRegainHealthEvent;
import org.bukkit.event.entity.FoodLevelChangeEvent;
import org.bukkit.Material;
import org.bukkit.block.Block;
import org.bukkit.block.data.type.Cake;
import org.bukkit.event.block.Action;
import org.bukkit.event.player.PlayerInteractEvent;
import org.bukkit.event.player.PlayerItemConsumeEvent;
import org.bukkit.inventory.ItemStack;

import java.util.Locale;
import java.util.Map;
import java.util.WeakHashMap;

import static net.krz.skriptts.Items.*;
import static net.krz.skriptts.Values.*;

/** Food, exhaustion and regained health: the handlers of its node kinds, and the server events it fires. */
final class HungerFeature extends Feature implements Listener {
    /** The tick on which each player started eating (an item, or a cake). */
    private final Map<Player, Integer> eatingAt = new WeakHashMap<>();
    /** The cake each player last clicked, and how many bites it had then. */
    private final Map<Player, CakeBite> cakeBites = new WeakHashMap<>();

    private record CakeBite(Block block, int bites) {
    }

    HungerFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        // In hearts and drumsticks, like healthOf and foodLevelOf.
        on.expression("regainAmount", (expr, ctx) ->
                ctx.cancellable instanceof EntityRegainHealthEvent event ? event.getAmount() / 2.0 : null);
        on.expression("regainReason", (expr, ctx) ->
                ctx.cancellable instanceof EntityRegainHealthEvent event ? reasonName(event.getRegainReason()) : null);
        on.statement("setRegainAmount", (stmt, ctx, cont) -> {
            if (ctx.cancellable instanceof EntityRegainHealthEvent event
                    && evalExpr(node(stmt.get("value")), ctx) instanceof Number n && Double.isFinite(n.doubleValue())) {
                event.setAmount(Math.max(0, n.doubleValue() * 2.0));
            }
            cont.run();
        });
        on.expression("foodChange", (expr, ctx) -> ctx.foodChange);
        on.condition("eatingFood", (cond, ctx) -> ctx.eatingFood);
        on.expression("exhaustionOf", (expr, ctx) ->
                evalExpr(node(expr.get("target")), ctx) instanceof Player p ? (double) p.getExhaustion() : null);
        on.statement("setExhaustion", (stmt, ctx, cont) -> {
            if (evalExpr(node(stmt.get("target")), ctx) instanceof Player p
                    && evalExpr(node(stmt.get("value")), ctx) instanceof Number n && !Double.isNaN(n.doubleValue())) {
                // The server itself never counts beyond 40.
                p.setExhaustion((float) Math.clamp(n.doubleValue(), 0.0, 40.0));
            }
            cont.run();
        });
        on.expression("nutritionOf", (expr, ctx) -> {
            ItemStack item = toItemStack(evalExpr(node(expr.get("target")), ctx));
            FoodProperties food = item == null ? null : item.getData(DataComponentTypes.FOOD);
            return food == null ? null : food.nutrition() / 2.0;
        });
    }

    /** A reason as the programs write it: "magic regen". */
    static String reasonName(Enum<?> reason) {
        return reason.name().toLowerCase(Locale.ROOT).replace('_', ' ');
    }

    @EventHandler
    public void onRegain(EntityRegainHealthEvent event) {
        if (!(event.getEntity() instanceof Player player)) return;
        Engine.Ctx ctx = baseCtx(player);
        ctx.cancellable = event;
        engine.fireEvent("regain", ctx, false);
    }

    @EventHandler
    public void onConsume(PlayerItemConsumeEvent event) {
        eatingAt.put(event.getPlayer(), org.bukkit.Bukkit.getCurrentTick());
    }

    // A cake is eaten from the block: no item and no consume event.
    // Remember the bites it had, so the next food change can tell
    // whether this click actually ate a slice, however many ticks the
    // server took over it (the same-tick mark stays as a fallback).
    @EventHandler
    public void onCake(PlayerInteractEvent event) {
        if (event.getAction() == Action.RIGHT_CLICK_BLOCK && event.getClickedBlock() != null
                && event.getClickedBlock().getType() == Material.CAKE
                && event.getHand() == org.bukkit.inventory.EquipmentSlot.HAND) {
            eatingAt.put(event.getPlayer(), org.bukkit.Bukkit.getCurrentTick());
            Block clicked = event.getClickedBlock();
            int bites = clicked.getBlockData() instanceof Cake cake ? cake.getBites() : 0;
            cakeBites.put(event.getPlayer(), new CakeBite(clicked, bites));
        }
    }

    @EventHandler
    public void onFoodChange(FoodLevelChangeEvent event) {
        if (!(event.getEntity() instanceof Player player)) return;
        Engine.Ctx ctx = baseCtx(player);
        // The event can ask past full (a saturation effect does); the
        // level itself stops at 20 points.
        int target = Math.clamp(event.getFoodLevel(), 0, 20);
        ctx.foodChange = (target - player.getFoodLevel()) / 2.0;
        Integer at = eatingAt.remove(player);
        CakeBite bite = cakeBites.remove(player);
        boolean cakeEaten = bite != null && (bite.block().getType() != Material.CAKE
                || (bite.block().getBlockData() instanceof Cake cake && cake.getBites() > bite.bites()));
        ctx.eatingFood = cakeEaten
                || (at != null && at == org.bukkit.Bukkit.getCurrentTick()) || event.getItem() != null;
        ctx.eventItem = normalizeItem(event.getItem());
        ctx.cancellable = event;
        engine.fireEvent("foodChange", ctx, false);
    }

    @EventHandler
    public void onExhaust(EntityExhaustionEvent event) {
        if (!(event.getEntity() instanceof Player player)) return;
        Engine.Ctx ctx = baseCtx(player);
        ctx.cancellable = event;
        engine.fireEvent("exhaust", ctx, false);
    }
}
