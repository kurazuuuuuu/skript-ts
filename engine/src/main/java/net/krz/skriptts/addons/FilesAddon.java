package net.krz.skriptts.addons;

import net.krz.skriptts.api.Extension;
import org.bukkit.plugin.java.JavaPlugin;

/**
 * Text files under the engine's files root (see Files, which
 * refuses escaping paths and logs failures).
 */
final class FilesAddon extends Addon {

    private final JavaPlugin plugin;
    private Files files;

    FilesAddon(JavaPlugin plugin) {
        this.plugin = plugin;
    }

    @Override
    void register(Extension on) {
        on
                .statement("fileCreate", call -> files.createFile(call.text("path")))
                .statement("dirCreate", call -> files.createDirectory(call.text("path")))
                .statement("fileDelete", call -> files.delete(call.text("path")))
                .statement("fileWrite", call -> files.write(call.text("path"), call.text("text")))
                .statement("fileAppend", call -> files.appendLine(call.text("path"), call.text("text")))
                .expression("fileContents", call -> {
                    String path = call.text("path");
                    return path == null ? null : files.contents(path);
                })
                .expression("fileLine", call -> {
                    String path = call.text("path");
                    Double line = call.number("line");
                    return path == null || line == null ? null : files.line(path, line);
                })
                .expression("fileLineCount", call -> {
                    String path = call.text("path");
                    return path == null ? null : files.lineCount(path);
                })
                .condition("fileExists", call -> {
                    String path = call.text("path");
                    return path != null && files.exists(path);
                });
    }

    @Override
    void start() {
        files = new Files(plugin.getDataFolder().toPath().resolve("files"), plugin.getLogger());
    }
}
