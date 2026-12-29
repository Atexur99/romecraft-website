package com.romecraft.playerdata;

import com.google.gson.*;
import org.bukkit.*;
import org.bukkit.command.*;
import org.bukkit.entity.Player;
import org.bukkit.event.*;
import org.bukkit.event.inventory.*;
import org.bukkit.event.player.PlayerQuitEvent;
import org.bukkit.inventory.*;
import org.bukkit.inventory.meta.SkullMeta;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.lang.reflect.Modifier;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import me.clip.placeholderapi.PlaceholderAPI;

final class PlayerDataGui implements Listener, CommandExecutor {
 private static final String P="romecraft.playerdata.";
 private final RomeCraftPlayerData plugin;
 private final Map<UUID,Long> requests=new HashMap<>();
 private final LinkedHashMap<String,Cached> cache=new LinkedHashMap<>(64,.75f,true);
 private long sequence;
 private record Cached(JsonObject data,long expires){}
 private record Query(String search,String group,String sort,int page){
  Query page(int n){return new Query(search,group,sort,n);}
 }
 private static final Query DEFAULT=new Query("","","last_desc",1);
 private static final int[] SLOTS={10,11,12,13,14,15,16,19,20,21,22,23,24,25,28,29,30,31,32,33,34,37,38,39,40,41,42,43};
 private static final String[] SORT={"last_desc","last_asc","name_asc","name_desc","first_desc","first_asc"};
 private static final class Menu implements InventoryHolder {
  final Inventory inv; final Map<Integer,Runnable> actions=new HashMap<>();
  final boolean themed;
  Menu(String title){themed=false;inv=Bukkit.createInventory(this,54,title);}
  Menu(Component title){themed=true;inv=Bukkit.createInventory(this,54,title);}
  public Inventory getInventory(){return inv;}
 }
 PlayerDataGui(RomeCraftPlayerData plugin){this.plugin=plugin;}
 private boolean nexoReady(Player p){
  return plugin.getConfig().getBoolean("gui.nexo.enabled",true)
   && Bukkit.getPluginManager().isPluginEnabled("Nexo")
   && Bukkit.getPluginManager().isPluginEnabled("PlaceholderAPI")
   && (!plugin.getConfig().getBoolean("gui.nexo.require-loaded-pack",true)||p.hasResourcePack());
 }
 // Nexo's PlaceholderAPI expansion resolves glyph IDs to the assigned Unicode,
 // rather than hardcoding characters that may change on a pack rebuild.
 private String nexoPlaceholder(Player p,String key){
  String token="%nexo_"+key+"%";
  String result=PlaceholderAPI.setPlaceholders(p,token);
  if(result==null||result.isBlank()||result.equals(token)||result.contains("<")||result.contains("%"))return null;
  return result;
 }
 private Menu menu(Player p,String fallback,boolean profile){
  if(!nexoReady(p))return new Menu(fallback);
  try{
   String glyph=plugin.getConfig().getString(profile?"gui.nexo.profile-glyph":"gui.nexo.directory-glyph",profile?"rc_player_profile":"rc_player_directory");
   int shift=Math.max(-32,Math.min(32,plugin.getConfig().getInt("gui.nexo.horizontal-shift",-8)));
   String image=nexoPlaceholder(p,glyph);
   String offset=shift==0?"":nexoPlaceholder(p,"shift_"+shift);
   if(image==null||offset==null)return new Menu(fallback);
   // White avoids tinting the bitmap. Keep user-controlled names out of glyph syntax.
   return new Menu(Component.text(offset+image,NamedTextColor.WHITE));
  }catch(RuntimeException|LinkageError ex){return new Menu(fallback);}
 }
 private ItemStack nexoButton(String id){
  try{
   var nexo=Bukkit.getPluginManager().getPlugin("Nexo");
   if(nexo==null||!nexo.isEnabled())return null;
   Class<?> api=Class.forName("com.nexomc.nexo.api.NexoItems",true,nexo.getClass().getClassLoader());
   var lookup=api.getMethod("itemFromId",String.class);
   Object receiver=Modifier.isStatic(lookup.getModifiers())?null:api.getField("INSTANCE").get(null);
   Object builder=lookup.invoke(receiver,id);
   if(builder==null)return null;
   Object result=builder.getClass().getMethod("build").invoke(builder);
   if(result instanceof ItemStack stack&&!stack.getType().isAir())return stack.clone();
  }catch(ReflectiveOperationException|RuntimeException|LinkageError ex){/* optional cosmetic integration */}
  return null;
 }
 private void button(Menu m,int slot,String id,Material fallback,String name,List<String> lore,Runnable action){
  ItemStack stack=m.themed?nexoButton("rc_directory_"+id):null;
  if(stack==null){item(m,slot,fallback,name,lore,action);return;}
  stack.setAmount(1);
  var meta=stack.getItemMeta();
  meta.setDisplayName(name);meta.setLore(lore);stack.setItemMeta(meta);
  m.inv.setItem(slot,stack);if(action!=null)m.actions.put(slot,action);
 }
 private boolean allowed(Player p,String permission){return p.hasPermission(P+permission)||p.hasPermission(P+"admin");}
 private boolean view(Player p){return plugin.getConfig().getBoolean("gui.enabled",true)&&allowed(p,"gui")&&allowed(p,"view");}
 private static String val(JsonObject o,String k){JsonElement e=o.get(k);return e==null||e.isJsonNull()?"—":e.isJsonPrimitive()?e.getAsString():e.toString();}
 private static String clean(String s){return s.replaceAll("[\\p{Cntrl}§]"," ");}
 private static List<String> lines(String value){String s=clean(value);List<String> out=new ArrayList<>();for(int i=0;i<s.length();i+=48)out.add("§7"+s.substring(i,Math.min(s.length(),i+48)));return out.isEmpty()?List.of("§7—"):out;}
 private static String enc(String s){return URLEncoder.encode(s,StandardCharsets.UTF_8);}
 private CompletableFuture<JsonObject> read(String path,boolean force){
  Cached c=cache.get(path);long now=System.currentTimeMillis();
  if(!force&&c!=null&&c.expires>now)return CompletableFuture.completedFuture(c.data);
  return plugin.guiRead(path);
 }
 private void load(Player p,String path,boolean force,java.util.function.Consumer<JsonObject> show){
  if(!view(p)){p.sendMessage("§cPlayer data access denied.");return;}
  UUID id=p.getUniqueId();long ticket=++sequence;requests.put(id,ticket);
  Menu loading=new Menu("§6Player Data • Loading");item(loading,22,Material.CLOCK,"§eLoading…",List.of(),null);p.openInventory(loading.inv);
  read(path,force).whenComplete((data,error)->{
   if(!plugin.isEnabled())return;
   Bukkit.getScheduler().runTask(plugin,()->{
    if(!Objects.equals(requests.get(id),ticket)||!p.isOnline()||p.getOpenInventory().getTopInventory()!=loading.inv)return;
    requests.remove(id);
    if(!view(p)){p.closeInventory();return;}
    if(error!=null||data==null){p.closeInventory();p.sendMessage("§cPlayer data unavailable or record not found. Try again.");return;}
    long ttl=Math.max(0,Math.min(300,plugin.getConfig().getLong("gui.cache-seconds",60)))*1000;
    cache.put(path,new Cached(data,System.currentTimeMillis()+ttl));while(cache.size()>128)cache.remove(cache.keySet().iterator().next());
    try{show.accept(data);}catch(RuntimeException ex){p.closeInventory();p.sendMessage("§cInvalid player data response.");plugin.getLogger().warning("GUI response could not be displayed.");}
   });
  });
 }
 private void item(Menu m,int slot,Material material,String name,List<String> lore,Runnable action){
  ItemStack stack=new ItemStack(material);var meta=stack.getItemMeta();meta.setDisplayName(name);meta.setLore(lore);stack.setItemMeta(meta);m.inv.setItem(slot,stack);if(action!=null)m.actions.put(slot,action);
 }
 private void head(Menu m,int slot,JsonObject record,Runnable action){
  UUID id=UUID.fromString(val(record,"uuid"));String name=val(record,"username");
  ItemStack stack=new ItemStack(Material.PLAYER_HEAD);SkullMeta meta=(SkullMeta)stack.getItemMeta();
  meta.setOwningPlayer(Bukkit.getOfflinePlayer(id));meta.setDisplayName("§6"+clean(name));
  Player online=Bukkit.getPlayer(id);meta.setLore(List.of(online!=null&&online.isOnline()?"§aOnline":"§7Offline","§7Group: "+clean(val(record,"primary_group")),"§7Click to view profile"));
  stack.setItemMeta(meta);m.inv.setItem(slot,stack);m.actions.put(slot,action);
 }
 private void frame(Menu m,Player p){
  if(!m.themed)for(int i=0;i<54;i++)if(i<9||i>=45||i%9==0||i%9==8)item(m,i,Material.GRAY_STAINED_GLASS_PANE," ",List.of(),null);
  button(m,49,"close",Material.BARRIER,"§cClose",List.of(),p::closeInventory);
 }
 private void directory(Player p,Query q,boolean force,boolean direct){
  String path="/api/v1/server/players?search="+enc(q.search)+"&group="+enc(q.group)+"&sort="+enc(q.sort)+"&page="+q.page;
  load(p,path,force,data->{
   JsonArray rows=data.getAsJsonArray("players");int total=data.get("total").getAsInt();int pages=Math.max(1,(total+27)/28);
   if(q.page>pages){directory(p,q.page(pages),force,direct);return;}
   if(direct){for(JsonElement e:rows){JsonObject row=e.getAsJsonObject();if(val(row,"username").equalsIgnoreCase(q.search)||val(row,"uuid").equalsIgnoreCase(q.search)){profile(p,val(row,"uuid"),q,false);return;}}}
   Menu m=menu(p,"§6Player Directory "+q.page+"/"+pages,false);frame(m,p);
   button(m,0,"search",Material.COMPASS,"§6Search",List.of("§7/playerdata search <name or UUID>","§7Current: "+clean(q.search),"§7Click to clear"),()->directory(p,new Query("",q.group,q.sort,1),false,false));
   List<String> groups=new ArrayList<>();groups.add("");groups.add("__ungrouped__");for(JsonElement e:data.getAsJsonArray("groups"))groups.add(e.getAsString());
   button(m,2,"filter",Material.HOPPER,"§6Filter group",List.of("§7"+(q.group.isEmpty()?"All groups":clean(q.group)),"§7Click to cycle"),()->directory(p,new Query(q.search,groups.get((groups.indexOf(q.group)+1)%groups.size()),q.sort,1),false,false));
   item(m,4,Material.BOOK,"§6"+total+" player records",List.of("§7Read-only directory","§7Page "+q.page+"/"+pages),null);
   button(m,6,"sort",Material.COMPARATOR,"§6Sort",List.of("§7"+q.sort,"§7Click to cycle"),()->directory(p,new Query(q.search,q.group,SORT[(Arrays.asList(SORT).indexOf(q.sort)+1)%SORT.length],1),false,false));
   if(allowed(p,"refresh"))button(m,8,"refresh",Material.CLOCK,"§6Refresh",List.of(),()->directory(p,q,true,false));
   if(q.page>1)button(m,45,"previous",Material.ARROW,"§6Previous",List.of(),()->directory(p,q.page(q.page-1),false,false));
   if(q.page<pages)button(m,53,"next",Material.ARROW,"§6Next",List.of(),()->directory(p,q.page(q.page+1),false,false));
   for(int i=0;i<Math.min(rows.size(),SLOTS.length);i++){JsonObject row=rows.get(i).getAsJsonObject();head(m,SLOTS[i],row,()->profile(p,val(row,"uuid"),q,false));}
   if(rows.isEmpty())item(m,22,Material.PAPER,"§7No matching players",List.of(),null);
   p.openInventory(m.inv);
  });
 }
 private static JsonObject object(JsonObject parent,String key){
  JsonElement value=parent==null?null:parent.get(key);
  return value!=null&&value.isJsonObject()?value.getAsJsonObject():new JsonObject();
 }
 private static String label(String key){
  String s=clean(key.substring(key.lastIndexOf(':')+1)).replace('_',' ').replace('-',' ');
  if(s.isBlank())return "Unknown";
  StringJoiner result=new StringJoiner(" ");
  for(String word:s.split(" +"))if(!word.isEmpty())result.add(Character.toUpperCase(word.charAt(0))+word.substring(1));
  return result.toString();
 }
 private static String display(JsonObject obj,String key,String empty){
  JsonElement e=obj.get(key);
  if(e==null)return "Not synced";
  if(e.isJsonNull())return empty;
  if(!e.isJsonPrimitive())return "Not available";
  String s=clean(e.getAsString());return s.isBlank()?empty:s;
 }
 private static String number(JsonObject obj,String key){
  JsonElement e=obj.get(key);
  if(e==null||!e.isJsonPrimitive()||!e.getAsJsonPrimitive().isNumber())return "Not synced";
  try{return new java.text.DecimalFormat("#,##0.##",java.text.DecimalFormatSymbols.getInstance(Locale.US)).format(e.getAsBigDecimal());}
  catch(NumberFormatException ex){return "Not available";}
 }
 private static String ranks(JsonObject obj,String key){
  JsonElement e=obj.get(key);if(e==null)return "Not synced";if(e.isJsonNull())return "None";
  if(e.isJsonPrimitive())return label(e.getAsString());
  if(!e.isJsonArray())return "Not available";
  StringJoiner out=new StringJoiner(", ");for(JsonElement rank:e.getAsJsonArray())if(rank.isJsonPrimitive())out.add(label(rank.getAsString()));
  return out.length()==0?"None":out.toString();
 }
 private static List<String> detail(String value,String description,boolean action){
  List<String> lore=new ArrayList<>();lore.add("");
  lore.addAll(lines(value));lore.add("");lore.add("§8"+description);
  if(action)lore.add("§eClick to explore →");return lore;
 }
 private void dossierItem(Menu m,int slot,String id,Material material,String name,List<String> lore,Runnable action){
  ItemStack stack=m.themed?nexoButton("rc_profile_"+id):null;
  if(stack==null)stack=new ItemStack(material);stack.setAmount(1);
  var meta=stack.getItemMeta();
  meta.displayName(net.kyori.adventure.text.serializer.legacy.LegacyComponentSerializer.legacySection().deserialize(name).decoration(net.kyori.adventure.text.format.TextDecoration.ITALIC,false));
  meta.lore(lore.stream().map(s->net.kyori.adventure.text.serializer.legacy.LegacyComponentSerializer.legacySection().deserialize(s).decoration(net.kyori.adventure.text.format.TextDecoration.ITALIC,false)).toList());
  meta.addItemFlags(ItemFlag.HIDE_ATTRIBUTES,ItemFlag.HIDE_ADDITIONAL_TOOLTIP);stack.setItemMeta(meta);
  m.inv.setItem(slot,stack);if(action!=null)m.actions.put(slot,action);
 }
 private void profileFrame(Menu m,Player p){
  if(!m.themed)for(int i=0;i<54;i++)if(i<9||i>=45||i%9==0||i%9==8)
   item(m,i,(i==0||i==8||i==45||i==53)?Material.RED_STAINED_GLASS_PANE:Material.BROWN_STAINED_GLASS_PANE," ",List.of(),null);
  button(m,49,"close",Material.BARRIER,"§cClose",List.of(),p::closeInventory);
 }
 private void profile(Player p,String id,Query back,boolean force){
  load(p,"/api/v1/server/players/"+id,force,data->{
   JsonObject row=data.getAsJsonObject("player"),fields=object(row,"fields");
   JsonObject town=object(fields,"integration.towny"),eco=object(fields,"integration.economy"),skills=object(fields,"integration.skills"),lp=object(fields,"integration.luckperms");
   Menu m=menu(p,"§6Citizen Record §8| §7"+clean(val(row,"username")),true);profileFrame(m,p);
   ItemStack skull=new ItemStack(Material.PLAYER_HEAD);SkullMeta meta=(SkullMeta)skull.getItemMeta();
   meta.setOwningPlayer(Bukkit.getOfflinePlayer(UUID.fromString(id)));meta.setDisplayName("§6§l"+clean(val(row,"username")));
   meta.setLore(List.of(Bukkit.getPlayer(UUID.fromString(id))!=null?"§a● Online":"§7● Offline","§8Citizen record"));skull.setItemMeta(meta);m.inv.setItem(4,skull);
   dossierItem(m,10,"town",Material.BRICKS,"§6§l"+display(town,"town","No town"),detail("Town rank: "+ranks(town,"town_ranks"),"Residence • Towny",false),null);
   dossierItem(m,12,"nation",Material.RED_BANNER,"§6§l"+display(town,"nation","No nation"),detail("Nation rank: "+ranks(town,"nation_ranks"),"Allegiance • Towny",false),null);
   dossierItem(m,14,"treasury",Material.GOLD_INGOT,"§e§l"+number(eco,"balance"),detail(display(eco,"currency","Currency"),"Personal treasury • Vault",false),null);
   dossierItem(m,16,"power",Material.NETHER_STAR,"§6§lSkill power: "+number(skills,"power"),detail(object(skills,"levels").size()+" recorded skills","Progression • AuraSkills",true),()->skillPage(p,id,back,skills,0));
   dossierItem(m,20,"rank",Material.SHIELD,"§6§l"+label(display(fields,"permissions.primary_group","None")),List.of("","§7Prefix: "+display(lp,"prefix","None"),"§7Suffix: "+display(lp,"suffix","None"),"","§8Standing • LuckPerms"),null);
   dossierItem(m,22,"skills",Material.IRON_SWORD,"§6§lProfessions & skills",detail("Browse individual levels and XP","AuraSkills",true),()->skillPage(p,id,back,skills,0));
   dossierItem(m,24,"activity",Material.CLOCK,"§6§lActivity",List.of("","§7First seen: "+clean(val(row,"firstSeen")),"§7Last seen: "+clean(val(row,"lastSeen")),"","§8Recorded server activity"),null);
   dossierItem(m,38,"records",Material.WRITABLE_BOOK,"§7Administrative records",detail("Raw synchronized and custom fields","Advanced data",true),()->fields(p,id,back,fields,0));
   if(allowed(p,"history"))dossierItem(m,42,"history",Material.BOOK,"§7Audit history",detail("Browse recent changes","Staff records",true),()->history(p,id,back));
   button(m,45,"back",Material.ARROW,"§6Directory",List.of(),()->directory(p,back,false,false));
   if(allowed(p,"refresh"))button(m,53,"refresh",Material.CLOCK,"§6Refresh",List.of("§7Reload saved server data"),()->profile(p,id,back,true));
   p.openInventory(m.inv);
  });
 }
 private static Material skillIcon(String key){
  return switch(key.substring(key.lastIndexOf(':')+1).toLowerCase(Locale.ROOT)){
   case "farming" -> Material.WHEAT;case "foraging" -> Material.IRON_AXE;
   case "mining" -> Material.IRON_PICKAXE;case "fishing" -> Material.FISHING_ROD;
   case "archery" -> Material.BOW;case "fighting" -> Material.IRON_SWORD;
   case "defense" -> Material.SHIELD;case "alchemy" -> Material.BREWING_STAND;
   case "enchanting" -> Material.ENCHANTED_BOOK;case "agility" -> Material.LEATHER_BOOTS;
   case "excavation" -> Material.IRON_SHOVEL;case "forging" -> Material.ANVIL;
   default -> Material.BOOK;
  };
 }
 private void skillPage(Player p,String id,Query back,JsonObject skills,int page){
  // Dedicated vanilla title: the profile glyph is not a skills-page background.
  Menu m=new Menu("§6Professions & Skills");profileFrame(m,p);
  JsonObject levels=object(skills,"levels");List<String> keys=new ArrayList<>(levels.keySet());keys.sort(String.CASE_INSENSITIVE_ORDER);
  dossierItem(m,4,"power",Material.NETHER_STAR,"§6§lTotal power: "+number(skills,"power"),List.of("§7Page "+(page+1)+" / "+Math.max(1,(keys.size()+27)/28)),null);
  for(int i=0;i<SLOTS.length&&page*28+i<keys.size();i++){
   String key=keys.get(page*28+i);JsonObject entry=object(levels,key);
   dossierItem(m,SLOTS[i],"skill",skillIcon(key),"§6§l"+label(key)+" §8• §eLv. "+number(entry,"level"),List.of("","§7Experience: §f"+number(entry,"xp")+" XP","§8AuraSkills"),null);
  }
  if(keys.isEmpty())dossierItem(m,22,"empty",Material.PAPER,"§7No skill data synchronized",List.of("§7Try refreshing the profile later."),null);
  button(m,47,"back",Material.ARROW,"§6Back to citizen record",List.of(),()->profile(p,id,back,false));
  if(page>0)button(m,45,"previous",Material.ARROW,"§6Previous",List.of(),()->skillPage(p,id,back,skills,page-1));
  if((page+1)*28<keys.size())button(m,53,"next",Material.ARROW,"§6Next",List.of(),()->skillPage(p,id,back,skills,page+1));
  p.openInventory(m.inv);
 }
 private void fields(Player p,String id,Query back,JsonObject fields,int page){
  List<String> keys=new ArrayList<>(fields.keySet());Collections.sort(keys);
  Menu m=new Menu("§6Administrative Records");profileFrame(m,p);
  for(int i=0;i<SLOTS.length&&page*28+i<keys.size();i++){String key=keys.get(page*28+i);item(m,SLOTS[i],Material.PAPER,"§6"+clean(key),lines(val(fields,key)),null);}
  button(m,4,"back",Material.BOOK,"§6Back to profile",List.of(),()->profile(p,id,back,false));
  if(page>0)button(m,45,"previous",Material.ARROW,"§6Previous",List.of(),()->fields(p,id,back,fields,page-1));
  if((page+1)*28<keys.size())button(m,53,"next",Material.ARROW,"§6Next",List.of(),()->fields(p,id,back,fields,page+1));
  p.openInventory(m.inv);
 }
 private void history(Player p,String id,Query back){
  if(!allowed(p,"history"))return;
  load(p,"/api/v1/server/players/"+id+"/history",false,data->{if(allowed(p,"history"))historyPage(p,id,back,data.getAsJsonArray("history"),0);else p.closeInventory();});
 }
 private void historyPage(Player p,String id,Query back,JsonArray rows,int page){
  if(!allowed(p,"history")){p.closeInventory();return;}
  Menu m=new Menu("§6Player History");profileFrame(m,p);
  for(int i=0;i<SLOTS.length&&page*28+i<rows.size();i++){JsonObject row=rows.get(page*28+i).getAsJsonObject();item(m,SLOTS[i],Material.PAPER,"§6"+clean(val(row,"action")),List.of("§7Actor: "+clean(val(row,"actor")),"§7Field: "+clean(val(row,"field_key")),"§7"+clean(val(row,"created_at"))),null);}
  button(m,4,"back",Material.BOOK,"§6Back to profile",List.of(),()->profile(p,id,back,false));
  if(page>0)button(m,45,"previous",Material.ARROW,"§6Previous",List.of(),()->historyPage(p,id,back,rows,page-1));
  if((page+1)*28<rows.size())button(m,53,"next",Material.ARROW,"§6Next",List.of(),()->historyPage(p,id,back,rows,page+1));
  p.openInventory(m.inv);
 }
 @EventHandler public void click(InventoryClickEvent e){
  if(!(e.getView().getTopInventory().getHolder() instanceof Menu m))return;e.setCancelled(true);
  if(!(e.getWhoClicked() instanceof Player p))return;
  if(!view(p)){Bukkit.getScheduler().runTask(plugin,()->{p.closeInventory();});return;}
  if(e.getRawSlot()<0||e.getRawSlot()>=54||!(e.getClick()==ClickType.LEFT||e.getClick()==ClickType.RIGHT))return;
  Runnable action=m.actions.get(e.getRawSlot());if(action!=null)Bukkit.getScheduler().runTask(plugin,()->{if(view(p)&&p.getOpenInventory().getTopInventory()==m.inv)action.run();});
 }
 @EventHandler public void drag(InventoryDragEvent e){if(e.getView().getTopInventory().getHolder() instanceof Menu)e.setCancelled(true);}
 @EventHandler public void quit(PlayerQuitEvent e){requests.remove(e.getPlayer().getUniqueId());}
 void reset(){cache.clear();requests.clear();for(Player p:Bukkit.getOnlinePlayers())if(p.getOpenInventory().getTopInventory().getHolder() instanceof Menu)p.closeInventory();}
 @Override public boolean onCommand(CommandSender sender,Command command,String label,String[] args){
  if(args.length==1&&args[0].equalsIgnoreCase("reload")){
   if(!sender.hasPermission(P+"admin")){sender.sendMessage("§cNo permission.");return true;}
   plugin.reloadGuiSettings();sender.sendMessage("§aPlayer data configuration reloaded.");return true;
  }
  if(!(sender instanceof Player p)){sender.sendMessage("Use this command in game.");return true;}
  if(!view(p)){p.sendMessage("§cPlayer data access denied.");return true;}
  if(args.length==0){directory(p,DEFAULT,false,false);return true;}
  if(args[0].equalsIgnoreCase("refresh")){
   if(!allowed(p,"refresh")){p.sendMessage("§cNo permission.");return true;}
   cache.clear();directory(p,DEFAULT,true,false);return true;
  }
  boolean search=args[0].equalsIgnoreCase("search");
  if((search&&args.length!=2)||(!search&&args.length!=1)){p.sendMessage("§7/playerdata [player|search <name>|refresh|reload]");return true;}
  String q=args[search?1:0];if(!q.matches("[A-Za-z0-9_-]{1,36}")){p.sendMessage("§cInvalid player search.");return true;}
  directory(p,new Query(q,"","name_asc",1),false,!search);return true;
 }
}
