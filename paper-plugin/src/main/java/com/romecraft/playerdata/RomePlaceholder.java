package com.romecraft.playerdata;
import me.clip.placeholderapi.expansion.PlaceholderExpansion;
import org.bukkit.OfflinePlayer;
public final class RomePlaceholder extends PlaceholderExpansion {
 private final RomeCraftPlayerData plugin;
 public RomePlaceholder(RomeCraftPlayerData plugin){this.plugin=plugin;}
 @Override public String getIdentifier(){return "romecraft";}
 @Override public String getAuthor(){return "RomeCraft";}
 @Override public String getVersion(){return plugin.getDescription().getVersion();}
 @Override public boolean persist(){return true;}
 @Override public String onRequest(OfflinePlayer player,String params){return player==null?"":plugin.placeholder(player.getUniqueId(),params);}
}
