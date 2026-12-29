package com.romecraft.playerdata;
import com.google.gson.JsonObject;
import com.google.gson.JsonArray;
import com.google.gson.JsonParser;
import net.luckperms.api.LuckPerms;
import net.luckperms.api.LuckPermsProvider;
import net.luckperms.api.model.user.User;
import org.bukkit.Bukkit;
import org.bukkit.command.*;
import org.bukkit.entity.Player;
import org.bukkit.event.*;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.event.player.PlayerQuitEvent;
import org.bukkit.scheduler.BukkitTask;
import org.bukkit.plugin.java.JavaPlugin;
import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;

public final class RomeCraftPlayerData extends JavaPlugin implements Listener, CommandExecutor {
 private static final String GROUP_FIELD="permissions.primary_group";
 private PlayerDataGui gui;
 private LuckPerms luckPerms;
 private PlayerIntegrations integrations;
 private BukkitTask periodic;
 private boolean inventoryPending;
 private final Map<UUID,CompletableFuture<Boolean>> queue=new HashMap<>();
 private final ConcurrentMap<UUID,JsonObject> acknowledged=new ConcurrentHashMap<>();
 private HttpClient client;
 private String base,token;
 @Override public void onEnable(){
  saveDefaultConfig();loadSettings();
  integrations=new PlayerIntegrations(this);
  Bukkit.getPluginManager().registerEvents(this,this);
  Objects.requireNonNull(getCommand("rcdata")).setExecutor(this);
  gui=new PlayerDataGui(this);
  Bukkit.getPluginManager().registerEvents(gui,this);
  Objects.requireNonNull(getCommand("playerdata")).setExecutor(gui);
  if(Bukkit.getPluginManager().isPluginEnabled("LuckPerms")){
   try{luckPerms=LuckPermsProvider.get();}
   catch(IllegalStateException ex){getLogger().warning("LuckPerms API not ready.");}
  }
  scheduleSync();
 }
 private void scheduleSync(){
  if(periodic!=null)periodic.cancel();
  long ticks=Math.max(60,getConfig().getLong("sync.interval-seconds",300))*20L;
  periodic=Bukkit.getScheduler().runTaskTimer(this,()->{
   publishInventory();
   for(Player p:Bukkit.getOnlinePlayers())syncPlayer(p,false);
  },100L,ticks);
 }
 private CompletableFuture<Boolean> publishInventory(){
  if(inventoryPending)return CompletableFuture.completedFuture(false);
  JsonObject body=new JsonObject();body.addProperty("minecraft",Bukkit.getMinecraftVersion());body.addProperty("paper",Bukkit.getVersion());
  JsonArray plugins=new JsonArray();
  Arrays.stream(Bukkit.getPluginManager().getPlugins()).sorted(Comparator.comparing(p->p.getName().toLowerCase(Locale.ROOT))).forEach(p->{
   JsonObject item=new JsonObject();item.addProperty("name",p.getName());item.addProperty("version",p.getDescription().getVersion());item.addProperty("enabled",p.isEnabled());
   JsonArray dependencies=new JsonArray();p.getDescription().getDepend().forEach(dependencies::add);item.add("dependencies",dependencies);plugins.add(item);
  });
  body.add("plugins",plugins);
  inventoryPending=true;
  return call("POST","/api/v1/server/plugin-inventory",body.toString()).handle((result,ex)->ex==null&&result!=null).whenComplete((ok,ex)->{
   if(isEnabled())Bukkit.getScheduler().runTask(this,()->inventoryPending=false);
  });
 }
 CompletableFuture<JsonObject> guiRead(String path){return call("GET",path,null);}
 void reloadGuiSettings(){reloadConfig();loadSettings();if(gui!=null)gui.reset();}
 @Override public void onDisable(){if(gui!=null)gui.reset();}
 private void loadSettings(){base=getConfig().getString("api.base-url","https://api.romecraft2.com").replaceAll("/+$","");token=getConfig().getString("api.server-token","CHANGE_ME");client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();if(token.equals("CHANGE_ME"))getLogger().warning("Configure your GAME_SERVER_TOKEN in config.yml.");}
 private CompletableFuture<JsonObject> call(String method,String path,String payload){if(token.equals("CHANGE_ME")||token.isBlank())return CompletableFuture.completedFuture(null);try{HttpRequest.Builder b=HttpRequest.newBuilder(URI.create(base+path)).timeout(Duration.ofSeconds(Math.max(1,getConfig().getLong("api.timeout-seconds",7)))).header("Authorization","Bearer "+token).header("Content-Type","application/json");if(method.equals("GET"))b.GET();else b.method(method,HttpRequest.BodyPublishers.ofString(payload));return client.sendAsync(b.build(),HttpResponse.BodyHandlers.ofString()).thenApply(r->{try{JsonObject d=JsonParser.parseString(r.body()).getAsJsonObject();if(r.statusCode()/100!=2||!d.get("ok").getAsBoolean()){getLogger().warning("API error "+r.statusCode());return null;}return d;}catch(Exception ex){getLogger().warning("Malformed API response: "+ex.getMessage());return null;}}).exceptionally(ex->{getLogger().warning("API request failed: "+ex.getMessage());return null;});}catch(Exception ex){getLogger().warning("API request failed: "+ex.getMessage());return CompletableFuture.completedFuture(null);}}
 private CompletableFuture<Boolean> syncPlayer(Player p,boolean force){
  UUID id=p.getUniqueId();String name=p.getName();
  JsonObject fields=integrations.snapshot(p);
  if(luckPerms!=null){
   User user=luckPerms.getUserManager().getUser(id);
   if(user!=null){
    fields.addProperty(GROUP_FIELD,user.getPrimaryGroup());
    JsonObject meta=new JsonObject();
    var data=user.getCachedData().getMetaData();
    meta.addProperty("prefix",data.getPrefix());meta.addProperty("suffix",data.getSuffix());
    fields.add("integration.luckperms",meta);
   }
  }
  CompletableFuture<Boolean> previous=queue.get(id);
  if(!force&&previous!=null&&!previous.isDone())return previous;
  CompletableFuture<Boolean> next=(previous==null?CompletableFuture.completedFuture(true):previous.handle((ok,ex)->false))
   .thenCompose(ignored->publish(id,name,fields,force));
  queue.put(id,next);
  next.whenComplete((ok,ex)->{
   if(isEnabled())Bukkit.getScheduler().runTask(this,()->{if(queue.get(id)==next)queue.remove(id);});
  });
  return next;
 }
 private CompletableFuture<Boolean> publish(UUID id,String name,JsonObject fields,boolean force){
  JsonObject old=acknowledged.get(id);
  if(!force&&old!=null&&fields.entrySet().stream().allMatch(e->e.getValue().equals(old.get(e.getKey()))))return CompletableFuture.completedFuture(true);
  JsonObject body=new JsonObject();body.addProperty("uuid",id.toString());body.addProperty("username",name);
  return call("POST","/api/v1/server/players/upsert",body.toString()).thenCompose(result->{
   if(result==null)return CompletableFuture.completedFuture(false);
   JsonObject remote=result.getAsJsonObject("player").getAsJsonObject("fields");
   JsonObject changes=new JsonObject();
   fields.entrySet().forEach(e->{if(remote==null||!e.getValue().equals(remote.get(e.getKey())))changes.add(e.getKey(),e.getValue());});
   if(changes.size()==0){acknowledged.put(id,fields);return CompletableFuture.completedFuture(true);}
   JsonObject patch=new JsonObject();patch.add("fields",changes);
   return call("PATCH","/api/v1/server/players/"+id,patch.toString()).thenApply(saved->{
    if(saved==null)return false;
    acknowledged.put(id,fields);return true;
   });
  });
 }
 @EventHandler public void join(PlayerJoinEvent e){
  if(getConfig().getBoolean("sync.on-join",true))syncPlayer(e.getPlayer(),true);
  UUID id=e.getPlayer().getUniqueId();
  Bukkit.getScheduler().runTaskLater(this,()->{Player p=Bukkit.getPlayer(id);if(p!=null&&p.isOnline())syncPlayer(p,true);},100L);
 }
 @EventHandler(priority=EventPriority.LOWEST) public void quit(PlayerQuitEvent e){
  UUID id=e.getPlayer().getUniqueId();
  syncPlayer(e.getPlayer(),true).thenRun(()->acknowledged.remove(id));
 }
 @Override public boolean onCommand(CommandSender sender,Command command,String label,String[] args){
 if(args.length>0&&args[0].equalsIgnoreCase("reload")){if(!sender.hasPermission("romecraft.admin")){sender.sendMessage("§cNo permission.");return true;}reloadGuiSettings();sender.sendMessage("§aConfig reloaded.");return true;}
 if(args.length>0&&args[0].equalsIgnoreCase("inventory")){if(!sender.hasPermission("romecraft.admin")){sender.sendMessage("§cNo permission.");return true;}publishInventory().thenAccept(ok->Bukkit.getScheduler().runTask(this,()->sender.sendMessage(ok?"§aPlugin inventory synchronized.":"§cInventory sync unavailable; check logs.")));return true;}
 if(!sender.hasPermission("romecraft.use")){sender.sendMessage("§cNo permission.");return true;}
 Player target;if(args.length>1&&args[0].equalsIgnoreCase("sync")){if(!sender.hasPermission("romecraft.admin")){sender.sendMessage("§cNo permission.");return true;}target=Bukkit.getPlayerExact(args[1]);}else target=sender instanceof Player p?p:null;
 if(target==null){sender.sendMessage("§cUsage: /rcdata sync <online player>");return true;}
 String name=target.getName();syncPlayer(target,true).thenAccept(ok->Bukkit.getScheduler().runTask(this,()->sender.sendMessage(ok?"§aData synchronized for "+name:"§cSync failed; check server logs.")));sender.sendMessage("§7Sync started.");return true;
 }
}
