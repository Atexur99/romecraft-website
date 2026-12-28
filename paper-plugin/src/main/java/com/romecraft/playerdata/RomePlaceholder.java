package com.romecraft.playerdata;
import me.clip.placeholderapi.expansion.PlaceholderExpansion;
import org.bukkit.OfflinePlayer;
import org.bukkit.Bukkit;
import me.clip.placeholderapi.PlaceholderAPI;
public final class RomePlaceholder extends PlaceholderExpansion {
 private final RomeCraftPlayerData plugin;
 public RomePlaceholder(RomeCraftPlayerData plugin){this.plugin=plugin;}
 @Override public String getIdentifier(){return "romecraft";}
 @Override public String getAuthor(){return "RomeCraft";}
 @Override public String getVersion(){return plugin.getDescription().getVersion();}
 @Override public boolean persist(){return true;}
 @Override public String onRequest(OfflinePlayer player,String params){if(params.startsWith("nexo_")){
  String id=params.substring(5);
  return nexo(player,id);
 }
 if(params.startsWith("glyph_field_")){
  if(player==null)return "";
  String id=plugin.placeholder(player.getUniqueId(),"field_"+params.substring(12));
  return nexo(player,id);
 }
 return player==null?"":plugin.placeholder(player.getUniqueId(),params);}
 private String nexo(OfflinePlayer player,String id){
  if(!id.matches("[a-zA-Z0-9_-]+") || !Bukkit.getPluginManager().isPluginEnabled("Nexo"))return "";
  String placeholder="%nexo_"+id+"%";
  String resolved=PlaceholderAPI.setPlaceholders(player,placeholder);
  return placeholder.equals(resolved)?"":resolved;
 }
}
