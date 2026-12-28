package com.romecraft.playerdata;
import me.clip.placeholderapi.expansion.PlaceholderExpansion;
import org.bukkit.OfflinePlayer;
import org.bukkit.Bukkit;
import java.util.Map;
import java.util.Set;
import me.clip.placeholderapi.PlaceholderAPI;
public final class RomePlaceholder extends PlaceholderExpansion {
 private final RomeCraftPlayerData plugin;
 private static final Map<String,String> ALIASES=Map.ofEntries(
  Map.entry("town","townyadvanced_town_unformatted"),
  Map.entry("nation","townyadvanced_nation_unformatted"),
  Map.entry("town_rank","townyadvanced_town_ranks"),
  Map.entry("nation_rank","townyadvanced_nation_ranks"),
  Map.entry("citizenship","townyadvanced_player_status"),
  Map.entry("title","townyadvanced_title"),
  Map.entry("surname","townyadvanced_surname"),
  Map.entry("balance","vault_eco_balance"),
  Map.entry("power","auraskills_power"),
  Map.entry("mana","auraskills_mana"),
  Map.entry("mana_max","auraskills_mana_max"),
  Map.entry("season","advancedseasons_season"),
  Map.entry("temperature","advancedseasons_temperature"),
  Map.entry("year_day","advancedseasons_yearday"),
  Map.entry("prefix","luckperms_prefix"),
  Map.entry("suffix","luckperms_suffix"),
  Map.entry("playtime","cmi_user_playtime")
 );
 private static final Set<String> PROVIDERS=Set.of("townyadvanced","auraskills","vault","luckperms","betonquest","typewriter","advancedseasons","cmi","mythicmobs","codex","customfishing","customcrops","weight","votingplugin","plotsquared","mcpets","brewery","quarters","customnameplates"); 
 private final ThreadLocal<Boolean> resolving=ThreadLocal.withInitial(()->false);
 public RomePlaceholder(RomeCraftPlayerData plugin){this.plugin=plugin;}
 @Override public String getIdentifier(){return "romecraft";}
 @Override public String getAuthor(){return "RomeCraft";}
 @Override public String getVersion(){return plugin.getDescription().getVersion();}
 @Override public boolean persist(){return true;}
 @Override public String onRequest(OfflinePlayer player,String params){if(params==null)return "";
 if(player!=null){
  String alias=ALIASES.get(params);
  if(alias!=null)return external(player,alias);
  if(params.startsWith("skill_"))return external(player,"auraskills_"+params.substring(6));
  if(params.startsWith("papi_"))return external(player,params.substring(5));
 }
 if(params.startsWith("nexo_")){
  String id=params.substring(5);
  return nexo(player,id);
 }
 if(params.startsWith("glyph_field_")){
  if(player==null)return "";
  String id=plugin.placeholder(player.getUniqueId(),"field_"+params.substring(12));
  return nexo(player,id);
 }
 return player==null?"":plugin.placeholder(player.getUniqueId(),params);}
 private String external(OfflinePlayer player,String id){
  int split=id.indexOf('_');
  if(split<1||!PROVIDERS.contains(id.substring(0,split))||!id.matches("[a-zA-Z0-9_.:>/-]+")||id.length()>180||resolving.get())return "";
  String input="%"+id+"%";
  try{
   resolving.set(true);
   String value=PlaceholderAPI.setPlaceholders(player,input);
   return value==null||input.equals(value)?"":value;
  }catch(RuntimeException ex){return "";}
  finally{resolving.remove();}
 }
 private String nexo(OfflinePlayer player,String id){
  if(!id.matches("[a-zA-Z0-9_-]+") || !Bukkit.getPluginManager().isPluginEnabled("Nexo"))return "";
  String placeholder="%nexo_"+id+"%";
  String resolved=PlaceholderAPI.setPlaceholders(player,placeholder);
  return placeholder.equals(resolved)?"":resolved;
 }
}
