package com.romecraft.playerdata;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.bukkit.Bukkit;
import org.bukkit.command.*;
import org.bukkit.entity.Player;
import org.bukkit.event.*;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.plugin.java.JavaPlugin;
import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;

public final class RomeCraftPlayerData extends JavaPlugin implements Listener, CommandExecutor {
 private final ConcurrentMap<UUID,JsonObject> cache=new ConcurrentHashMap<>();
 private HttpClient client;
 private String base,token;
 @Override public void onEnable(){saveDefaultConfig();loadSettings();Bukkit.getPluginManager().registerEvents(this,this);Objects.requireNonNull(getCommand("rcdata")).setExecutor(this);if(Bukkit.getPluginManager().isPluginEnabled("PlaceholderAPI"))new RomePlaceholder(this).register();}
 private void loadSettings(){base=getConfig().getString("api.base-url","https://api.romecraft2.com").replaceAll("/+$","");token=getConfig().getString("api.server-token","CHANGE_ME");client=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();if(token.equals("CHANGE_ME"))getLogger().warning("Configure your GAME_SERVER_TOKEN in config.yml.");}
 public String placeholder(UUID id,String key){JsonObject p=cache.get(id);if(p==null)return key.equals("uuid")?id.toString():"";if(key.equals("uuid"))return id.toString();if(key.equals("name"))return p.get("username").getAsString();if(!key.startsWith("field_"))return "";JsonObject fields=p.getAsJsonObject("fields");if(fields==null||!fields.has(key.substring(6)))return "";var v=fields.get(key.substring(6));return v.isJsonNull()?"":v.isJsonPrimitive()?v.getAsString():v.toString();}
 private CompletableFuture<JsonObject> call(String method,String path,String payload){if(token.equals("CHANGE_ME")||token.isBlank())return CompletableFuture.completedFuture(null);try{HttpRequest.Builder b=HttpRequest.newBuilder(URI.create(base+path)).timeout(Duration.ofSeconds(Math.max(1,getConfig().getLong("api.timeout-seconds",7)))).header("Authorization","Bearer "+token).header("Content-Type","application/json");if(method.equals("GET"))b.GET();else b.method(method,HttpRequest.BodyPublishers.ofString(payload));return client.sendAsync(b.build(),HttpResponse.BodyHandlers.ofString()).thenApply(r->{try{JsonObject d=JsonParser.parseString(r.body()).getAsJsonObject();if(r.statusCode()/100!=2||!d.get("ok").getAsBoolean()){getLogger().warning("API error "+r.statusCode());return null;}return d;}catch(Exception ex){getLogger().warning("Malformed API response: "+ex.getMessage());return null;}}).exceptionally(ex->{getLogger().warning("API request failed: "+ex.getMessage());return null;});}catch(Exception ex){getLogger().warning("API request failed: "+ex.getMessage());return CompletableFuture.completedFuture(null);}}
 public CompletableFuture<Boolean> sync(UUID id,String name){JsonObject b=new JsonObject();b.addProperty("uuid",id.toString());b.addProperty("username",name);return call("POST","/api/v1/server/players/upsert",b.toString()).thenCompose(d->d==null?CompletableFuture.completedFuture(null):call("GET","/api/v1/server/players/"+id,null)).thenApply(d->{if(d==null)return false;cache.put(id,d.getAsJsonObject("player"));return true;});}
 @EventHandler public void join(PlayerJoinEvent e){if(getConfig().getBoolean("sync.on-join",true))sync(e.getPlayer().getUniqueId(),e.getPlayer().getName());}
 @Override public boolean onCommand(CommandSender sender,Command command,String label,String[] args){
 if(args.length>0&&args[0].equalsIgnoreCase("reload")){if(!sender.hasPermission("romecraft.admin")){sender.sendMessage("§cNo permission.");return true;}reloadConfig();loadSettings();sender.sendMessage("§aConfig reloaded.");return true;}
 if(!sender.hasPermission("romecraft.use")){sender.sendMessage("§cNo permission.");return true;}
 Player target;if(args.length>1&&args[0].equalsIgnoreCase("sync")){if(!sender.hasPermission("romecraft.admin")){sender.sendMessage("§cNo permission.");return true;}target=Bukkit.getPlayerExact(args[1]);}else target=sender instanceof Player p?p:null;
 if(target==null){sender.sendMessage("§cUsage: /rcdata sync <online player>");return true;}
 String name=target.getName();sync(target.getUniqueId(),name).thenAccept(ok->Bukkit.getScheduler().runTask(this,()->sender.sendMessage(ok?"§aData synchronized for "+name:"§cSync failed; check server logs.")));sender.sendMessage("§7Sync started.");return true;
 }
}
