package com.romecraft.atlas;

import com.palmergames.bukkit.towny.TownyAPI;
import com.palmergames.bukkit.towny.TownySettings;
import com.palmergames.bukkit.towny.object.Town;
import com.palmergames.bukkit.towny.object.TownBlock;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.plugin.java.JavaPlugin;
import org.bukkit.scheduler.BukkitTask;
import org.dynmap.DynmapAPI;
import org.dynmap.markers.Marker;
import org.dynmap.markers.MarkerAPI;
import org.dynmap.markers.MarkerIcon;
import org.dynmap.markers.MarkerSet;

import java.util.*;

public final class AtlasPlugin extends JavaPlugin {
    private static final String SET = "romecraft.atlas.settlements";
    private BukkitTask task;
    private MarkerSet markers;
    private boolean suspended;

    @Override public void onEnable() {
        saveDefaultConfig();
        schedule();
    }

    @Override public void onDisable() {
        if (task != null) task.cancel();
        clearMarkers();
    }

    private MarkerAPI api() {
        var plugin = getServer().getPluginManager().getPlugin("dynmap");
        return plugin instanceof DynmapAPI dynmap && plugin.isEnabled() ? dynmap.getMarkerAPI() : null;
    }

    private void schedule() {
        if (task != null) task.cancel();
        clearMarkers();
        long minutes = Math.max(60, Math.min(10080, getConfig().getInt("refresh-minutes", 1440)));
        task = getServer().getScheduler().runTaskTimer(this, this::publish, 1200L, minutes * 1200L);
    }

    private Set<String> worlds() { return new HashSet<>(getConfig().getStringList("allowed-worlds")); }

    private PublicationPolicy.Place place(Town town) {
        TownBlock home = town.getHomeBlockOrNull();
        if (home == null || home.getWorld() == null) return null;
        int size = TownySettings.getTownBlockSize();
        if (size <= 0) return null;
        int grid = PublicationPolicy.grid(getConfig().getInt("grid-blocks", 256));
        long x = PublicationPolicy.center((long)home.getX() * size + size / 2, grid);
        long z = PublicationPolicy.center((long)home.getZ() * size + size / 2, grid);
        String label = PublicationPolicy.safeLabel(town.getName());
        if (label.isBlank()) return null;
        return new PublicationPolicy.Place(home.getWorld().getName(), grid, x, z, label, town.isCapital());
    }

    private PublicationPolicy.Place approval(UUID id) {
        ConfigurationSection a = getConfig().getConfigurationSection("approved-towns." + id);
        if (a == null || !a.isString("world") || !a.isInt("grid") || !a.contains("x") || !a.contains("z") || !a.isString("label") || !a.isBoolean("capital")) return null;
        return new PublicationPolicy.Place(a.getString("world"), a.getInt("grid"), a.getLong("x"), a.getLong("z"), a.getString("label"), a.getBoolean("capital"));
    }

    private void clearMarkers() {
        try {
            MarkerAPI api = api();
            MarkerSet set = markers != null ? markers : api == null ? null : api.getMarkerSet(SET);
            if (set != null) set.deleteMarkerSet();
        } catch (RuntimeException | LinkageError ex) {
            getLogger().warning("Could not clear Atlas layer: " + ex.getClass().getSimpleName());
        } finally { markers = null; }
    }

    private boolean publish() {
        clearMarkers();
        if (suspended || !getConfig().getBoolean("publication-enabled") || worlds().isEmpty()) return true;
        try {
            MarkerAPI api = api();
            if (api == null) { getLogger().warning("Dynmap marker API unavailable; Atlas is not publishing."); return false; }
            if (!getServer().getPluginManager().isPluginEnabled("Towny")) return false;
            Set<String> allowedWorlds = worlds();
            // Collect an approved, minimal snapshot before creating a public marker.
            Map<UUID, PublicationPolicy.Place> approved = new LinkedHashMap<>();
            for (Town town : TownyAPI.getInstance().getTowns()) {
                var live = place(town);
                if (PublicationPolicy.allowed(true, allowedWorlds, live, approval(town.getUUID()))) approved.put(town.getUUID(), live);
            }
            if (approved.isEmpty()) return true;
            markers = api.createMarkerSet(SET, "Civitates · Public settlements", null, false);
            if (markers == null) throw new IllegalStateException("Cannot create Atlas marker set");
            MarkerIcon fallback = api.getMarkerIcon("default");
            for (var entry : approved.entrySet()) {
                var p = entry.getValue();
                MarkerIcon icon = api.getMarkerIcon(getConfig().getString(p.capital() ? "capital-icon" : "town-icon", "default"));
                if (icon == null) icon = fallback;
                if (icon == null) throw new IllegalStateException("No marker icon");
                String label = p.label() + (p.capital() ? " (capital)" : "");
                Marker m = markers.createMarker(entry.getKey().toString(), label, false, p.world(), p.x(), getConfig().getInt("marker-y",64), p.z(), icon, false);
                if (m == null) throw new IllegalStateException("Cannot create marker");
            }
            getLogger().info("Atlas published " + approved.size() + " approved settlement symbols.");
            return true;
        } catch (RuntimeException | LinkageError ex) {
            clearMarkers();
            getLogger().warning("Atlas refresh failed; layer cleared where possible: " + ex.getClass().getSimpleName());
            return false;
        }
    }

    @Override public boolean onCommand(CommandSender sender, Command cmd, String label, String[] args) {
        if (!sender.hasPermission("romecraft.atlas.manage")) { sender.sendMessage("Staff access required."); return true; }
        if (args.length == 0) return false;
        switch (args[0].toLowerCase(Locale.ROOT)) {
            case "list" -> {
                if (args.length != 1) return false;
                if (!getServer().getPluginManager().isPluginEnabled("Towny")) { sender.sendMessage("Towny unavailable."); return true; }
                for (Town town : TownyAPI.getInstance().getTowns()) {
                    var p = place(town);
                    if (p != null && worlds().contains(p.world())) sender.sendMessage(p.label()+" | "+town.getUUID()+" | "+p.world()+" "+p.x()+", "+p.z()+" | "+(p.equals(approval(town.getUUID()))?"approved":"not approved"));
                }
            }
            case "approve" -> {
                if (args.length != 2) return false;
                UUID id;
                try { id = UUID.fromString(args[1]); } catch (IllegalArgumentException ex) { sender.sendMessage("Invalid town UUID."); return true; }
                if (!getServer().getPluginManager().isPluginEnabled("Towny")) { sender.sendMessage("Towny unavailable."); return true; }
                Town town = TownyAPI.getInstance().getTowns().stream().filter(t -> id.equals(t.getUUID())).findFirst().orElse(null);
                var p = town == null ? null : place(town);
                if (p == null || !worlds().contains(p.world())) { sender.sendMessage("Town unavailable or outside allowed worlds."); return true; }
                String key = "approved-towns."+id;
                getConfig().set(key+".world",p.world());getConfig().set(key+".grid",p.grid());
                getConfig().set(key+".x",p.x());getConfig().set(key+".z",p.z());getConfig().set(key+".label",p.label());getConfig().set(key+".capital",p.capital());
                saveConfig();
                sender.sendMessage("Approved the current symbol for "+p.label()+". Publishes on next refresh; no player information is included.");
            }
            case "hide" -> {
                if (args.length != 2) return false;
                UUID id;
                try { id = UUID.fromString(args[1]); } catch (IllegalArgumentException ex) { sender.sendMessage("Invalid town UUID."); return true; }
                getConfig().set("approved-towns."+id,null);saveConfig();
                // Remove immediately without publishing other changes.
                MarkerAPI api = api();
                MarkerSet set = api == null ? null : api.getMarkerSet(SET);
                if (set != null) { Marker m = set.findMarker(id.toString()); if (m != null) m.deleteMarker(); }
                sender.sendMessage("Approval removed. Check any cached map copy separately.");
            }
            case "refresh" -> { if (args.length != 1) return false; suspended=false;sender.sendMessage(publish()?"Atlas refresh complete (publication settings respected).":"Atlas refresh failed; inspect server logs."); }
            case "reload" -> { if (args.length != 1) return false; reloadConfig();schedule();sender.sendMessage("Atlas config reloaded. Refresh scheduled."); }
            case "clear" -> { if (args.length != 1) return false; suspended=true;getConfig().set("publication-enabled",false);saveConfig();clearMarkers();sender.sendMessage("Atlas publication disabled and layer cleared where possible."); }
            default -> { return false; }
        }
        return true;
    }
}
