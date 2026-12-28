package com.romecraft.playerdata;

import com.google.gson.*;
import org.bukkit.Bukkit;
import org.bukkit.OfflinePlayer;
import org.bukkit.entity.Player;
import org.bukkit.plugin.Plugin;
import org.bukkit.configuration.ConfigurationSection;
import me.clip.placeholderapi.PlaceholderAPI;
import java.util.*;
import java.util.function.Supplier;

/** Optional, read-only direct API adapters. No PlaceholderAPI calls. */
final class PlayerIntegrations {
 private final Plugin owner;
 private final Set<String> warned=new HashSet<>();
 PlayerIntegrations(Plugin owner){this.owner=owner;}
 private Class<?> type(String plugin,String name) throws ReflectiveOperationException {
  Plugin p=Bukkit.getPluginManager().getPlugin(plugin);
  if(p==null||!p.isEnabled())throw new IllegalStateException(plugin+" unavailable");
  return Class.forName(name,true,p.getClass().getClassLoader());
 }
 private static Object invoke(Class<?> api,Object target,String method,Class<?>[] args,Object... values) throws ReflectiveOperationException {
  return api.getMethod(method,args).invoke(target,values);
 }
 private static Object noarg(Class<?> api,Object target,String method) throws ReflectiveOperationException {
  return invoke(api,target,method,new Class<?>[0]);
 }
 private void collect(JsonObject all,String plugin,String key,Reader reader){
  if(!Bukkit.getPluginManager().isPluginEnabled(plugin))return;
  try{JsonObject value=reader.read();if(value!=null)all.add(key,value);warned.remove(plugin);}
  catch(ReflectiveOperationException|RuntimeException|LinkageError ex){
   if(warned.add(plugin))owner.getLogger().warning(plugin+" integration unavailable: "+ex);
  }
 }
 @FunctionalInterface private interface Reader {JsonObject read() throws ReflectiveOperationException;}
 JsonObject snapshot(Player p){
  if(!Bukkit.isPrimaryThread())throw new IllegalStateException("Capture player data on server thread");
  JsonObject all=new JsonObject();
  collect(all,"Towny","integration.towny",()->towny(p));
  collect(all,"DiscordSRV","integration.discord",()->discordSrv(p));
  if(owner.getConfig().getBoolean("sync.placeholders.enabled",true))
   collect(all,"PlaceholderAPI","integration.placeholders",()->placeholders(p));
  collect(all,"Vault","integration.economy",()->economy(p));
  collect(all,"AuraSkills","integration.skills",()->skills(p));
  return all;
 }
 private JsonObject placeholders(Player p){
  ConfigurationSection section=owner.getConfig().getConfigurationSection("sync.placeholders.values");
  if(section==null)return null;
  JsonObject out=new JsonObject();
  int count=0;
  for(String key:section.getKeys(false)){
   if(++count>32)break;
   if(!key.matches("[a-zA-Z0-9_.-]{1,48}"))continue;
   String template=section.getString(key,"");
   if(template==null||template.isBlank()||template.length()>256)continue;
   String value=PlaceholderAPI.setPlaceholders(p,template);
   if(value==null||value.equals(template))continue;
   // PAPI values are display-only and never authorize permission changes.
   String clean=value.replaceAll("(?i)§[0-9a-fk-orx]","").trim();
   if(clean.length()>256)clean=clean.substring(0,256);
   out.addProperty(key,clean);
  }
  return out;
 }
 private JsonObject discordSrv(Player p) throws ReflectiveOperationException {
  Class<?> discord=type("DiscordSRV","github.scarsz.discordsrv.DiscordSRV");
  Object plugin=noarg(discord,null,"getPlugin");
  Object manager=noarg(discord,plugin,"getAccountLinkManager");
  Object linked=invoke(manager.getClass(),manager,"getDiscordId",new Class<?>[]{UUID.class},p.getUniqueId());
  JsonObject out=new JsonObject();
  // Explicit null is important: unlinking DiscordSRV must remove the website's
  // association when the next snapshot is received.
  if(linked instanceof String id && id.matches("[0-9]{17,22}"))out.addProperty("id",id);
  else out.add("id",JsonNull.INSTANCE);
  return out;
 }
 private JsonObject towny(Player p) throws ReflectiveOperationException {
  Class<?> api=type("Towny","com.palmergames.bukkit.towny.TownyAPI");
  Object instance=noarg(api,null,"getInstance");
  Object resident=invoke(api,instance,"getResident",new Class<?>[]{UUID.class},p.getUniqueId());
  if(resident==null)return null; // not yet loaded
  Class<?> r=type("Towny","com.palmergames.bukkit.towny.object.Resident");
  Class<?> t=type("Towny","com.palmergames.bukkit.towny.object.Town");
  Class<?> n=type("Towny","com.palmergames.bukkit.towny.object.Nation");
  Object town=noarg(r,resident,"getTownOrNull");
  Object nation=town==null?null:noarg(t,town,"getNationOrNull");
  JsonObject out=new JsonObject();
  out.add("town",town==null?JsonNull.INSTANCE:new JsonPrimitive(String.valueOf(noarg(t,town,"getName"))));
  out.add("nation",nation==null?JsonNull.INSTANCE:new JsonPrimitive(String.valueOf(noarg(n,nation,"getName"))));
  out.add("town_ranks",new Gson().toJsonTree(noarg(r,resident,"getTownRanks")));
  out.add("nation_ranks",new Gson().toJsonTree(noarg(r,resident,"getNationRanks")));
  return out;
 }
 private JsonObject economy(Player p) throws ReflectiveOperationException {
  Class<?> api=type("Vault","net.milkbowl.vault.economy.Economy");
  Object provider=Bukkit.getServicesManager().load(api);
  if(provider==null||!Boolean.TRUE.equals(invoke(api,provider,"hasAccount",new Class<?>[]{OfflinePlayer.class},p)))return null;
  double balance=((Number)invoke(api,provider,"getBalance",new Class<?>[]{OfflinePlayer.class},p)).doubleValue();
  if(!Double.isFinite(balance))return null;
  JsonObject out=new JsonObject();out.addProperty("balance",balance);
  out.addProperty("currency",String.valueOf(noarg(api,provider,"currencyNamePlural")));
  return out;
 }
 private JsonObject skills(Player p) throws ReflectiveOperationException {
  String root="dev.aurelium.auraskills.api.";
  Class<?> api=type("AuraSkills",root+"AuraSkillsApi");
  Object instance=noarg(api,null,"get");
  Object user=invoke(api,instance,"getUser",new Class<?>[]{UUID.class},p.getUniqueId());
  Class<?> u=type("AuraSkills",root+"user.SkillsUser");
  if(user==null||!Boolean.TRUE.equals(noarg(u,user,"isLoaded")))return null;
  Class<?> registry=type("AuraSkills",root+"registry.GlobalRegistry");
  Object reg=noarg(api,instance,"getGlobalRegistry");
  Class<?> skill=type("AuraSkills",root+"skill.Skill");
  JsonObject levels=new JsonObject();
  for(Object s:(Iterable<?>)noarg(registry,reg,"getSkills")){
   if(!Boolean.TRUE.equals(noarg(skill,s,"isEnabled")))continue;
   String id=String.valueOf(noarg(skill,s,"getId"));
   JsonObject entry=new JsonObject();
   entry.addProperty("level",(Number)invoke(u,user,"getSkillLevel",new Class<?>[]{skill},s));
   double xp=((Number)invoke(u,user,"getSkillXp",new Class<?>[]{skill},s)).doubleValue();
   if(Double.isFinite(xp))entry.addProperty("xp",xp);
   levels.add(id,entry);
  }
  JsonObject out=new JsonObject();out.addProperty("power",(Number)noarg(u,user,"getPowerLevel"));out.add("levels",levels);
  return out;
 }
}
