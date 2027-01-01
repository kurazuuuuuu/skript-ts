package net.krz.skriptts;

import net.krz.skriptts.Engine.PackEntry;
import net.kyori.adventure.resource.ResourcePackInfo;
import net.kyori.adventure.resource.ResourcePackRequest;
import org.bukkit.Material;
import org.bukkit.NamespacedKey;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerResourcePackStatusEvent;
import org.bukkit.inventory.ItemStack;
import org.bukkit.inventory.meta.ItemMeta;
import org.bukkit.inventory.meta.components.CustomModelDataComponent;

import java.util.List;
import java.util.Locale;
import java.util.UUID;

import static net.krz.skriptts.Items.*;
import static net.krz.skriptts.Texts.*;
import static net.krz.skriptts.Values.*;

/** Resource packs: the handlers of its node kinds, the server events it fires, and what only they use. */
final class ResourcePacksFeature extends Feature implements Listener {
    ResourcePacksFeature(Engine engine) {
        super(engine);
    }

    @Override
    void register(Kinds on) {
        on.statement("sendResourcePack", (stmt, ctx, cont) -> {
            // Resource-pack distribution (RP-3): build an
            // Adventure ResourcePackRequest and offer it to the
            // target player. The sha1 is re-validated here (the
            // builder can only check literals): an invalid hash
            // is a warned no-op rather than a broken offer.
            Object target = evalExpr(node(stmt.get("target")), ctx);
            String url = renderText(node(stmt.get("url")), ctx);
            String sha1 = renderText(node(stmt.get("sha1")), ctx);
            if (target instanceof Player player && url != null) {
                if (sha1 == null || !sha1.matches("[0-9a-fA-F]{40}")) {
                    logger.warning("skript-ts: sendResourcePack refused: sha1 is not 40 hex characters");
                } else {
                    try {
                        ResourcePackInfo info = ResourcePackInfo.resourcePackInfo(
                                UUID.randomUUID(), java.net.URI.create(url), sha1.toLowerCase(Locale.ROOT));
                        boolean required = Boolean.TRUE.equals(stmt.get("required"));
                        if (!required && stmt.get("requiredExpr") != null) {
                            required = Boolean.TRUE.equals(evalExpr(node(stmt.get("requiredExpr")), ctx));
                        }
                        ResourcePackRequest.Builder request = ResourcePackRequest.resourcePackRequest()
                                .packs(info)
                                .required(required);
                        if (stmt.get("prompt") != null) {
                            String prompt = shownText(node(stmt.get("prompt")), ctx);
                            if (prompt != null) {
                                request.prompt(LEGACY.deserialize(prompt));
                            }
                        }
                        player.sendResourcePacks(request.build());
                    } catch (RuntimeException e) {
                        logger.warning("skript-ts: sendResourcePack failed: " + e.getMessage());
                    }
                }
            }
            cont.run();
        });
        on.expression("customItem", (expr, ctx) -> {
            // A resolved pack item (RP-2): materialize the base
            // item and stamp the item_model component, the
            // registry CustomModelData number (as floats[0])
            // and the defined display name. An unresolved node
            // (the build always resolves first) yields no value.
            String baseItem = (String) expr.get("baseItem");
            if (baseItem == null) return null;
            Material material = Material.matchMaterial(baseItem);
            if (material == null || (!material.isItem() && !material.isAir())) return null;
            ItemStack stack = new ItemStack(material, 1);
            ItemMeta meta = stack.getItemMeta();
            if (meta != null) {
                String id = (String) expr.get("id");
                if (id != null) {
                    NamespacedKey key = NamespacedKey.fromString(id);
                    if (key != null) meta.setItemModel(key);
                }
                Object cmdValue = expr.get("customModelData");
                if (cmdValue instanceof Number cmdNumber) {
                    CustomModelDataComponent component = meta.getCustomModelDataComponent();
                    component.setFloats(List.of(cmdNumber.floatValue()));
                    meta.setCustomModelDataComponent(component);
                }
                stack.setItemMeta(meta);
                Object displayNameValue = expr.get("displayName");
                if (displayNameValue instanceof String displayName) {
                    setDisplayName(stack, Texts.colorize(Texts.withNewlines(displayName)));
                }
            }
            return stack;
        });
        on.expression("itemModelOf", (expr, ctx) -> {
            Object targetValue = evalExpr(node(expr.get("target")), ctx);
            return targetValue instanceof ItemStack stack ? itemModelStringOf(stack) : null;
        });
        on.expression("customModelDataOf", (expr, ctx) -> {
            // The probed contract: an item with no CMD reads 0, also
            // one written by its name; anything else has no value.
            ItemStack stack = toItemStack(evalExpr(node(expr.get("target")), ctx));
            if (stack == null) return null;
            Float first = cmdFirstFloat(stack);
            return first == null ? 0.0 : (double) first.floatValue();
        });
        on.expression("resourcePackStatus", (expr, ctx) -> ctx.packStatus);
        on.expression("packSha1", (expr, ctx) -> {
            PackEntry pack = engine.packIndex.get(str(expr.get("namespace")));
            return pack != null ? pack.sha1() : null;
        });
        on.expression("packRequired", (expr, ctx) -> {
            PackEntry pack = engine.packIndex.get(str(expr.get("namespace")));
            return pack != null && pack.required();
        });
    }

    /**
     * Resource-pack status (RP-3): the client's answer to a pack
     * offer, dispatched as the engine-only resourcePackStatus
     * event with the player restored and resourcePackStatus()
     * carrying the status text (the enum name lowercased, so a
     * future status passes through unchanged in shape).
     */
    @EventHandler
    public void onPlayerResourcePackStatus(PlayerResourcePackStatusEvent event) {
        Engine.Ctx ctx = baseCtx(event.getPlayer());
        ctx.packStatus = event.getStatus().name().toLowerCase(Locale.ROOT);
        engine.fireEvent("resourcePackStatus", ctx, false);
    }
}
