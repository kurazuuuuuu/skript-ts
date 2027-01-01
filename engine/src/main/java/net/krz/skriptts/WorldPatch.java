package net.krz.skriptts;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.zip.GZIPInputStream;

/**
 * One world migration file (docs/world-migration.md), decoded and
 * fully checked before anything is written to a world: the SHA-256 of
 * its contents, the shape of every run, and the cell count. Touches no
 * server state, so it can be read off the main thread.
 *
 * @param pairs {before, after} palette indexes; runs refer to them from 1 on
 * @param outside the pairs, by the same number, of blocks that are not part of the drawing
 * @param chunks the chunks to write, in file order
 */
record WorldPatch(int version, String parent, String hash, long changed, List<String> palette,
        int[][] pairs, Set<Integer> outside, byte[] cells, List<ChunkPart> chunks, int minSectionY, int maxSectionY) {

    static final int SECTION_CELLS = 4096;
    private static final byte[] MAGIC = "STSWLD1\n".getBytes(StandardCharsets.ISO_8859_1);
    /** A file with {@code outside}, which engines before it would have applied without looking. */
    private static final byte[] MAGIC_OUTSIDE = "STSWLD2\n".getBytes(StandardCharsets.ISO_8859_1);
    private static final int HASH_BYTES = 32;

    /** One chunk: where its first section starts in {@code cells}, and how many it has. */
    record ChunkPart(int x, int z, int offset, int sections) {}

    static WorldPatch decode(byte[] file) throws IOException {
        int start = MAGIC.length + HASH_BYTES;
        if (file.length < start || !startsWith(file, MAGIC) && !startsWith(file, MAGIC_OUTSIDE)) {
            throw new IOException("not a world migration file, or cut short");
        }
        byte[] digest;
        try {
            MessageDigest sha = MessageDigest.getInstance("SHA-256");
            sha.update(file, start, file.length - start);
            digest = sha.digest();
        } catch (NoSuchAlgorithmException e) {
            throw new IOException(e);
        }
        if (!Arrays.equals(digest, 0, HASH_BYTES, file, MAGIC.length, start)) {
            throw new IOException("the migration file is not what was made (edited or damaged)");
        }
        byte[] raw;
        try (GZIPInputStream in = new GZIPInputStream(
                new ByteArrayInputStream(file, start, file.length - start))) {
            raw = in.readAllBytes();
        }
        try {
            return parse(raw, HexFormat.of().formatHex(digest));
        } catch (RuntimeException e) {
            throw new IOException("cannot read the migration file: " + e.getMessage(), e);
        }
    }

    private static boolean startsWith(byte[] file, byte[] magic) {
        return Arrays.equals(file, 0, magic.length, magic, 0, magic.length);
    }

    private static WorldPatch parse(byte[] raw, String hash) {
        int headerLength = java.nio.ByteBuffer.wrap(raw).getInt();
        Map<?, ?> header = (Map<?, ?>) Json.parse(
                new String(raw, 4, headerLength, StandardCharsets.UTF_8));
        List<String> palette = new ArrayList<>();
        for (Object name : (List<?>) header.get("palette")) palette.add((String) name);
        List<?> pairList = (List<?>) header.get("pairs");
        int[][] pairs = new int[pairList.size()][];
        for (int i = 0; i < pairs.length; i++) {
            List<?> pair = (List<?>) pairList.get(i);
            pairs[i] = new int[] {integer(pair.get(0)), integer(pair.get(1))};
            for (int id : pairs[i]) palette.get(id);
        }
        Set<Integer> outside = new HashSet<>();
        if (header.get("outside") instanceof List<?> list) {
            for (Object pair : list) outside.add(integer(pair));
        }

        byte[] cells = Arrays.copyOfRange(raw, 4 + headerLength, raw.length);
        Reader in = new Reader(cells, 0);
        List<ChunkPart> chunks = new ArrayList<>();
        long changed = 0;
        int minY = Integer.MAX_VALUE;
        int maxY = Integer.MIN_VALUE;
        for (int left = in.varint(); left > 0; left--) {
            int x = in.signed();
            int z = in.signed();
            int sections = in.varint();
            if (sections < 0) throw new IllegalArgumentException("malformed section count");
            chunks.add(new ChunkPart(x, z, in.offset, sections));
            for (int s = 0; s < sections; s++) {
                int y = in.signed();
                minY = Math.min(minY, y);
                maxY = Math.max(maxY, y);
                for (int cell = 0; cell < SECTION_CELLS;) {
                    int pair = in.varint();
                    int length = in.varint();
                    if (pair < 0 || pair > pairs.length || length <= 0
                            || length > SECTION_CELLS - cell) {
                        throw new IllegalArgumentException("malformed block runs");
                    }
                    if (pair != 0) changed += length;
                    cell += length;
                }
            }
        }
        if (in.offset != cells.length || changed != ((Number) header.get("changed")).longValue()) {
            throw new IllegalArgumentException("the block count does not match");
        }
        return new WorldPatch(integer(header.get("version")), (String) header.get("parent"), hash,
                changed, palette, pairs, outside, cells, chunks, minY, maxY);
    }

    private static int integer(Object value) {
        return ((Number) value).intValue();
    }

    /** Reads the variable-length integers of the cell stream. */
    static final class Reader {
        private final byte[] bytes;
        int offset;

        Reader(byte[] bytes, int offset) {
            this.bytes = bytes;
            this.offset = offset;
        }

        int varint() {
            int value = 0;
            for (int shift = 0; shift < 35; shift += 7) {
                byte b = bytes[offset++];
                value |= (b & 0x7f) << shift;
                if (b >= 0) return value;
            }
            throw new IllegalArgumentException("malformed number");
        }

        int signed() {
            int v = varint();
            return (v >>> 1) ^ -(v & 1);
        }
    }
}
