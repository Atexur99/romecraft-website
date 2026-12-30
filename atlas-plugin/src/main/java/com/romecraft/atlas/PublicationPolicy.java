package com.romecraft.atlas;

import java.util.Set;

/** No player information is needed or accepted by this policy. */
final class PublicationPolicy {
    record Place(String world, int grid, long x, long z, String label, boolean capital) {}
    static int grid(int requested) { return Math.max(128, Math.min(4096, requested)); }
    static long center(long coordinate, int grid) { return Math.floorDiv(coordinate, grid) * (long)grid + grid / 2; }
    static boolean allowed(boolean enabled, Set<String> worlds, Place live, Place approved) {
        return enabled && live != null && approved != null && worlds.contains(live.world()) && live.equals(approved);
    }
    static String safeLabel(String s) {
        if (s == null) return "";
        return s.replaceAll("[^\\p{L}\\p{N} ._'-]", "").strip();
    }
}
