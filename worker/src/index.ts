// RomeCraft player-data API; Cloudflare deploys the worker/ directory with a committed npm lockfile.

interface Env { PLAYER_DB:D1Database; ASSETS:Fetcher; ADMIN_PASSWORD:string; GAME_SERVER_TOKEN:string }
const cookieName="rc_admin";
const uuidPattern=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const keyPattern=/^[A-Za-z0-9_.-]{1,64}$/;
const now=()=>new Date().toISOString();
const reply=(data:Record<string,unknown>,status=200,headers:HeadersInit={})=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff",...headers}});
const success=(data:Record<string,unknown>={},headers:HeadersInit={})=>reply({ok:true,...data},200,headers);
const error=(message:string,status=400)=>reply({ok:false,error:message},status);
const parse=async(r:Request)=>{try{return await r.json() as Record<string,any>;}catch{return null}};
const asString=(v:unknown,max=64)=>typeof v==="string"&&v.length<=max?v:null;
const cookie=(token:string,maxAge:number)=>cookieName+"="+token+"; Path=/; Max-Age="+maxAge+"; HttpOnly; Secure; SameSite=Strict";
function getCookie(request:Request) {const match=(request.headers.get("Cookie")||"").match(/(?:^|;\s*)rc_admin=([a-f0-9]{64})/);return match?.[1]||null}
async function hash(s:string){const bytes=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));return Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("")}
function compare(a:string,b:string){const x=new TextEncoder().encode(a),y=new TextEncoder().encode(b);let diff=x.length^y.length;for(let i=0;i<Math.max(x.length,y.length);i++)diff|=(x[i]||0)^(y[i]||0);return diff===0}
function token(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("")}
async function admin(r:Request,e:Env){const t=getCookie(r);if(!t)return false;return !!await e.PLAYER_DB.prepare("SELECT token_hash FROM admin_sessions WHERE token_hash=? AND expires_at>?").bind(await hash(t),now()).first()}
function gameServer(r:Request,e:Env){const s=r.headers.get("Authorization")||"";return !!e.GAME_SERVER_TOKEN&&compare(s,"Bearer "+e.GAME_SERVER_TOKEN)}
function validUuid(s:string){return uuidPattern.test(s)}
function validKey(s:string){return keyPattern.test(s)}
async function getPlayer(e:Env,id:string){
 const p=await e.PLAYER_DB.prepare("SELECT uuid,username,first_seen,last_seen FROM players WHERE uuid=?").bind(id).first<Record<string,any>>();
 if(!p)return null;
 const f=await e.PLAYER_DB.prepare("SELECT field_key,value_json FROM player_fields WHERE uuid=? ORDER BY field_key").bind(id).all<Record<string,string>>();
 const fields:Record<string,unknown>={};for(const x of f.results||[]){try{fields[x.field_key]=JSON.parse(x.value_json)}catch{fields[x.field_key]=null}}
 return {uuid:p.uuid,username:p.username,firstSeen:p.first_seen,lastSeen:p.last_seen,fields};
}
async function audit(e:Env,id:string,actor:string,action:string,key:string|null,oldValue:unknown,newValue:unknown){
 await e.PLAYER_DB.prepare("INSERT INTO audit_log(uuid,actor,action,field_key,old_value_json,new_value_json) VALUES(?,?,?,?,?,?)").bind(id,actor,action,key,oldValue===undefined?null:JSON.stringify(oldValue),newValue===undefined?null:JSON.stringify(newValue)).run();
}
async function setField(e:Env,id:string,key:string,value:unknown,actor:string){
 const row=await e.PLAYER_DB.prepare("SELECT value_json FROM player_fields WHERE uuid=? AND field_key=?").bind(id,key).first<{value_json:string}>();
 await e.PLAYER_DB.prepare("INSERT INTO player_fields(uuid,field_key,value_json,updated_at) VALUES(?,?,?,?) ON CONFLICT(uuid,field_key) DO UPDATE SET value_json=excluded.value_json,updated_at=excluded.updated_at").bind(id,key,JSON.stringify(value),now()).run();
 await audit(e,id,actor,"field.set",key,row?JSON.parse(row.value_json):undefined,value);
}
async function removeField(e:Env,id:string,key:string,actor:string){
 const old=await e.PLAYER_DB.prepare("SELECT value_json FROM player_fields WHERE uuid=? AND field_key=?").bind(id,key).first<{value_json:string}>();
 if(!old)return;await e.PLAYER_DB.prepare("DELETE FROM player_fields WHERE uuid=? AND field_key=?").bind(id,key).run();await audit(e,id,actor,"field.delete",key,JSON.parse(old.value_json),undefined);
}
async function exists(e:Env,id:string){return !!await e.PLAYER_DB.prepare("SELECT uuid FROM players WHERE uuid=?").bind(id).first()}
async function setName(e:Env,id:string,name:string,actor:string){const before=await e.PLAYER_DB.prepare("SELECT username FROM players WHERE uuid=?").bind(id).first<{username:string}>();if(!before)return false;await e.PLAYER_DB.prepare("UPDATE players SET username=? WHERE uuid=?").bind(name,id).run();await audit(e,id,actor,"profile.username",null,before.username,name);return true}
function validValue(data:any){if(!data||!Object.prototype.hasOwnProperty.call(data,"value"))return false;try{return JSON.stringify(data.value)?.length<=16000}catch{return false}}
function csrfSafe(r:Request){const origin=r.headers.get("Origin");if(!origin)return true;return origin===new URL(r.url).origin}
function authRoute(r:Request,e:Env,path:string,method:string){
 return (async()=>{
 if(path==="/api/admin/login"&&method==="POST"){
  if(!e.ADMIN_PASSWORD)return error("ADMIN_PASSWORD is not configured",503);
  const ip=r.headers.get("CF-Connecting-IP")||"unknown";const ipHash=await hash(ip);
  const attempt=await e.PLAYER_DB.prepare("SELECT failures,reset_at FROM admin_login_attempts WHERE ip_hash=?").bind(ipHash).first<{failures:number,reset_at:string}>();
  if(attempt&&attempt.failures>=8&&attempt.reset_at>now())return error("Too many attempts; try later",429);
  const data=await parse(r);const pwd=asString(data?.password,512);
  if(!pwd||!compare(pwd,e.ADMIN_PASSWORD)){
   const failures=attempt&&attempt.reset_at>now()?attempt.failures+1:1;
   await e.PLAYER_DB.prepare("INSERT INTO admin_login_attempts(ip_hash,failures,reset_at) VALUES(?,?,?) ON CONFLICT(ip_hash) DO UPDATE SET failures=excluded.failures,reset_at=excluded.reset_at").bind(ipHash,failures,new Date(Date.now()+15*60000).toISOString()).run();
   return error("Invalid password",401);
  }
  await e.PLAYER_DB.prepare("DELETE FROM admin_login_attempts WHERE ip_hash=?").bind(ipHash).run();
  const t=token();await e.PLAYER_DB.prepare("INSERT INTO admin_sessions(token_hash,expires_at) VALUES(?,?)").bind(await hash(t),new Date(Date.now()+7*86400000).toISOString()).run();
  return success({authenticated:true},{"Set-Cookie":cookie(t,604800)});
 }
 if(path==="/api/admin/logout"&&method==="POST"){
  const t=getCookie(r);if(t)await e.PLAYER_DB.prepare("DELETE FROM admin_sessions WHERE token_hash=?").bind(await hash(t)).run();
  return success({authenticated:false},{"Set-Cookie":cookie("",0)});
 }
 if(!await admin(r,e))return error("Unauthorized",401);
 if(path==="/api/admin/me"&&method==="GET")return success({authenticated:true});
 if(path==="/api/admin/players"&&method==="GET"){
  const params=new URL(r.url).searchParams;
  const q=(params.get("search")||"").trim().slice(0,64);
  const group=(params.get("group")||"").slice(0,64);
  const sort=(params.get("sort")||"last_desc");
  const page=Math.min(9999,Math.max(1,Number.parseInt(params.get("page")||"1",10)||1));
  const limit=50,offset=(page-1)*limit;
  const groupColumn="CASE WHEN json_valid(f.value_json) THEN json_extract(f.value_json,'
 const match=path.match(/^\/api\/admin\/players\/([^/]+)(?:\/(profile|fields)\/?([^/]+)?)?$/);
 if(!match)return error("Not found",404);
 const id=decodeURIComponent(match[1]);if(!validUuid(id))return error("Invalid UUID");
 if(!match[2]&&method==="GET"){
  const player=await getPlayer(e,id);if(!player)return error("Player not found",404);
  const history=await e.PLAYER_DB.prepare("SELECT actor,action,field_key,created_at FROM audit_log WHERE uuid=? ORDER BY id DESC LIMIT 30").bind(id).all();
  return success({player,history:history.results||[]});
 }
 if(match[2]==="profile"&&method==="PUT"){
  const d=await parse(r);const name=asString(d?.username,32)?.trim();if(!name||!/^[A-Za-z0-9_]{1,16}$/.test(name))return error("Invalid Minecraft username");
  if(!await setName(e,id,name,"admin"))return error("Player not found",404);
  return success({player:await getPlayer(e,id)});
 }
 if(match[2]==="fields"){
  const key=decodeURIComponent(match[3]||"");if(!validKey(key))return error("Invalid field key");
  if(!await exists(e,id))return error("Player not found",404);
  // LuckPerms is the source of truth: group changes must be made in LuckPerms, not here.
  if(key==="permissions.primary_group")return error("Permission group is managed by LuckPerms",403);
  if(method==="PUT"){const d=await parse(r);if(!validValue(d))return error("Invalid or oversized field value");await setField(e,id,key,d!.value,"admin");return success({player:await getPlayer(e,id)})}
  if(method==="DELETE"){await removeField(e,id,key,"admin");return success({player:await getPlayer(e,id)})}
 }
 return error("Not found",404);
 })();
}
async function serverRoute(r:Request,e:Env,path:string,method:string){
 if(!gameServer(r,e))return error("Unauthorized",401);
 if(path==="/api/v1/server/players/upsert"&&method==="POST"){
  const d=await parse(r);const id=asString(d?.uuid,36)?.toLowerCase();const name=asString(d?.username,16);
  if(!id||!validUuid(id)||!name||!/^[A-Za-z0-9_]{1,16}$/.test(name))return error("Invalid UUID or username");
  await e.PLAYER_DB.prepare("INSERT INTO players(uuid,username) VALUES(?,?) ON CONFLICT(uuid) DO UPDATE SET username=excluded.username,last_seen=?").bind(id,name,now()).run();
  return success({player:await getPlayer(e,id)});
 }
 const m=path.match(/^\/api\/v1\/server\/players\/([^/]+)(?:\/fields\/([^/]+))?$/);if(!m)return error("Not found",404);
 const id=decodeURIComponent(m[1]).toLowerCase();if(!validUuid(id))return error("Invalid UUID");
 if(!m[2]){
  if(method==="GET"){const player=await getPlayer(e,id);return player?success({player}):error("Player not found",404)}
  if(method==="PATCH"){
   if(!await exists(e,id))return error("Player not found",404);
   const d=await parse(r);if(!d||typeof d!=="object")return error("Invalid JSON");
   if(d.username!==undefined){const name=asString(d.username,16);if(!name||!/^[A-Za-z0-9_]{1,16}$/.test(name))return error("Invalid username");await setName(e,id,name,"server")}
   if(d.fields!==undefined){
    if(!d.fields||typeof d.fields!=="object"||Array.isArray(d.fields)||Object.keys(d.fields).length>50)return error("Invalid fields");
    for(const [key,val] of Object.entries(d.fields)){if(!validKey(key)||!validValue({value:val}))return error("Invalid field");}
    for(const [key,val] of Object.entries(d.fields))await setField(e,id,key,val,"server");
   }
   return success({player:await getPlayer(e,id)});
  }
 }else{
  const key=decodeURIComponent(m[2]);if(!validKey(key))return error("Invalid field key");
  if(!await exists(e,id))return error("Player not found",404);
  if(method==="PUT"){const d=await parse(r);if(!validValue(d))return error("Invalid or oversized field value");await setField(e,id,key,d!.value,"server");return success({player:await getPlayer(e,id)})}
  if(method==="DELETE"){await removeField(e,id,key,"server");return success({player:await getPlayer(e,id)})}
 }
 return error("Not found",404);
}
export default {async fetch(request:Request,env:Env):Promise<Response>{
 try{
  const url=new URL(request.url),path=url.pathname,method=request.method.toUpperCase();
  if(path.startsWith("/api/")){
   if(!["GET","POST","PUT","PATCH","DELETE"].includes(method))return error("Method not allowed",405);
   if(!csrfSafe(request))return error("Origin not allowed",403);
   if(path==="/api/health"&&method==="GET")return success({service:"minecraft-data-api"});
   if(path.startsWith("/api/admin/"))return await authRoute(request,env,path,method);
   if(path.startsWith("/api/v1/server/"))return await serverRoute(request,env,path,method);
   return error("Not found",404);
  }
  return env.ASSETS.fetch(request);
 }catch(e){console.error("API request failed",e);return error("Internal server error",500)}
}};
) ELSE NULL END";
  const from=" FROM players p LEFT JOIN player_fields f ON f.uuid=p.uuid AND f.field_key='permissions.primary_group' ";
  const conditions=["(instr(lower(p.username),lower(?))>0 OR instr(lower(p.uuid),lower(?))>0)"];
  const values:Array<string>=[q,q];
  if(group==="__ungrouped__")conditions.push("(f.value_json IS NULL OR "+groupColumn+" IS NULL)");
  else if(group){conditions.push(groupColumn+"=?");values.push(group)}
  const where=" WHERE "+conditions.join(" AND ");
  const sorting:Record<string,string>={
   name_asc:"p.username COLLATE NOCASE ASC, p.uuid ASC",
   name_desc:"p.username COLLATE NOCASE DESC, p.uuid ASC",
   first_desc:"p.first_seen DESC, p.uuid ASC",
   first_asc:"p.first_seen ASC, p.uuid ASC",
   last_asc:"p.last_seen ASC, p.uuid ASC",
   last_desc:"p.last_seen DESC, p.uuid ASC"
  };
  const order=sorting[sort]||sorting.last_desc;
  const count=await e.PLAYER_DB.prepare("SELECT COUNT(*) AS total"+from+where).bind(...values).first<{total:number}>();
  const players=await e.PLAYER_DB.prepare("SELECT p.uuid,p.username,p.first_seen,p.last_seen,"+groupColumn+" AS primary_group"+from+where+" ORDER BY "+order+" LIMIT ? OFFSET ?").bind(...values,limit,offset).all();
  const distinct=await e.PLAYER_DB.prepare("SELECT DISTINCT json_extract(value_json,'
 const match=path.match(/^\/api\/admin\/players\/([^/]+)(?:\/(profile|fields)\/?([^/]+)?)?$/);
 if(!match)return error("Not found",404);
 const id=decodeURIComponent(match[1]);if(!validUuid(id))return error("Invalid UUID");
 if(!match[2]&&method==="GET"){
  const player=await getPlayer(e,id);if(!player)return error("Player not found",404);
  const history=await e.PLAYER_DB.prepare("SELECT actor,action,field_key,created_at FROM audit_log WHERE uuid=? ORDER BY id DESC LIMIT 30").bind(id).all();
  return success({player,history:history.results||[]});
 }
 if(match[2]==="profile"&&method==="PUT"){
  const d=await parse(r);const name=asString(d?.username,32)?.trim();if(!name||!/^[A-Za-z0-9_]{1,16}$/.test(name))return error("Invalid Minecraft username");
  if(!await setName(e,id,name,"admin"))return error("Player not found",404);
  return success({player:await getPlayer(e,id)});
 }
 if(match[2]==="fields"){
  const key=decodeURIComponent(match[3]||"");if(!validKey(key))return error("Invalid field key");
  if(!await exists(e,id))return error("Player not found",404);
  if(method==="PUT"){const d=await parse(r);if(!validValue(d))return error("Invalid or oversized field value");await setField(e,id,key,d!.value,"admin");return success({player:await getPlayer(e,id)})}
  if(method==="DELETE"){await removeField(e,id,key,"admin");return success({player:await getPlayer(e,id)})}
 }
 return error("Not found",404);
 })();
}
async function serverRoute(r:Request,e:Env,path:string,method:string){
 if(!gameServer(r,e))return error("Unauthorized",401);
 if(path==="/api/v1/server/players/upsert"&&method==="POST"){
  const d=await parse(r);const id=asString(d?.uuid,36)?.toLowerCase();const name=asString(d?.username,16);
  if(!id||!validUuid(id)||!name||!/^[A-Za-z0-9_]{1,16}$/.test(name))return error("Invalid UUID or username");
  await e.PLAYER_DB.prepare("INSERT INTO players(uuid,username) VALUES(?,?) ON CONFLICT(uuid) DO UPDATE SET username=excluded.username,last_seen=?").bind(id,name,now()).run();
  return success({player:await getPlayer(e,id)});
 }
 const m=path.match(/^\/api\/v1\/server\/players\/([^/]+)(?:\/fields\/([^/]+))?$/);if(!m)return error("Not found",404);
 const id=decodeURIComponent(m[1]).toLowerCase();if(!validUuid(id))return error("Invalid UUID");
 if(!m[2]){
  if(method==="GET"){const player=await getPlayer(e,id);return player?success({player}):error("Player not found",404)}
  if(method==="PATCH"){
   if(!await exists(e,id))return error("Player not found",404);
   const d=await parse(r);if(!d||typeof d!=="object")return error("Invalid JSON");
   if(d.username!==undefined){const name=asString(d.username,16);if(!name||!/^[A-Za-z0-9_]{1,16}$/.test(name))return error("Invalid username");await setName(e,id,name,"server")}
   if(d.fields!==undefined){
    if(!d.fields||typeof d.fields!=="object"||Array.isArray(d.fields)||Object.keys(d.fields).length>50)return error("Invalid fields");
    for(const [key,val] of Object.entries(d.fields)){if(!validKey(key)||!validValue({value:val}))return error("Invalid field");}
    for(const [key,val] of Object.entries(d.fields))await setField(e,id,key,val,"server");
   }
   return success({player:await getPlayer(e,id)});
  }
 }else{
  const key=decodeURIComponent(m[2]);if(!validKey(key))return error("Invalid field key");
  if(!await exists(e,id))return error("Player not found",404);
  if(method==="PUT"){const d=await parse(r);if(!validValue(d))return error("Invalid or oversized field value");await setField(e,id,key,d!.value,"server");return success({player:await getPlayer(e,id)})}
  if(method==="DELETE"){await removeField(e,id,key,"server");return success({player:await getPlayer(e,id)})}
 }
 return error("Not found",404);
}
export default {async fetch(request:Request,env:Env):Promise<Response>{
 try{
  const url=new URL(request.url),path=url.pathname,method=request.method.toUpperCase();
  if(path.startsWith("/api/")){
   if(!["GET","POST","PUT","PATCH","DELETE"].includes(method))return error("Method not allowed",405);
   if(!csrfSafe(request))return error("Origin not allowed",403);
   if(path==="/api/health"&&method==="GET")return success({service:"minecraft-data-api"});
   if(path.startsWith("/api/admin/"))return await authRoute(request,env,path,method);
   if(path.startsWith("/api/v1/server/"))return await serverRoute(request,env,path,method);
   return error("Not found",404);
  }
  return env.ASSETS.fetch(request);
 }catch(e){console.error("API request failed",e);return error("Internal server error",500)}
}};
) AS name FROM player_fields WHERE field_key='permissions.primary_group' AND json_valid(value_json) AND json_type(value_json)='text' ORDER BY name COLLATE NOCASE").all<{name:string}>();
  return success({players:players.results||[],total:count?.total||0,groups:(distinct.results||[]).map(row=>row.name),page,limit});
 }
 const match=path.match(/^\/api\/admin\/players\/([^/]+)(?:\/(profile|fields)\/?([^/]+)?)?$/);
 if(!match)return error("Not found",404);
 const id=decodeURIComponent(match[1]);if(!validUuid(id))return error("Invalid UUID");
 if(!match[2]&&method==="GET"){
  const player=await getPlayer(e,id);if(!player)return error("Player not found",404);
  const history=await e.PLAYER_DB.prepare("SELECT actor,action,field_key,created_at FROM audit_log WHERE uuid=? ORDER BY id DESC LIMIT 30").bind(id).all();
  return success({player,history:history.results||[]});
 }
 if(match[2]==="profile"&&method==="PUT"){
  const d=await parse(r);const name=asString(d?.username,32)?.trim();if(!name||!/^[A-Za-z0-9_]{1,16}$/.test(name))return error("Invalid Minecraft username");
  if(!await setName(e,id,name,"admin"))return error("Player not found",404);
  return success({player:await getPlayer(e,id)});
 }
 if(match[2]==="fields"){
  const key=decodeURIComponent(match[3]||"");if(!validKey(key))return error("Invalid field key");
  if(!await exists(e,id))return error("Player not found",404);
  if(method==="PUT"){const d=await parse(r);if(!validValue(d))return error("Invalid or oversized field value");await setField(e,id,key,d!.value,"admin");return success({player:await getPlayer(e,id)})}
  if(method==="DELETE"){await removeField(e,id,key,"admin");return success({player:await getPlayer(e,id)})}
 }
 return error("Not found",404);
 })();
}
async function serverRoute(r:Request,e:Env,path:string,method:string){
 if(!gameServer(r,e))return error("Unauthorized",401);
 if(path==="/api/v1/server/players/upsert"&&method==="POST"){
  const d=await parse(r);const id=asString(d?.uuid,36)?.toLowerCase();const name=asString(d?.username,16);
  if(!id||!validUuid(id)||!name||!/^[A-Za-z0-9_]{1,16}$/.test(name))return error("Invalid UUID or username");
  await e.PLAYER_DB.prepare("INSERT INTO players(uuid,username) VALUES(?,?) ON CONFLICT(uuid) DO UPDATE SET username=excluded.username,last_seen=?").bind(id,name,now()).run();
  return success({player:await getPlayer(e,id)});
 }
 const m=path.match(/^\/api\/v1\/server\/players\/([^/]+)(?:\/fields\/([^/]+))?$/);if(!m)return error("Not found",404);
 const id=decodeURIComponent(m[1]).toLowerCase();if(!validUuid(id))return error("Invalid UUID");
 if(!m[2]){
  if(method==="GET"){const player=await getPlayer(e,id);return player?success({player}):error("Player not found",404)}
  if(method==="PATCH"){
   if(!await exists(e,id))return error("Player not found",404);
   const d=await parse(r);if(!d||typeof d!=="object")return error("Invalid JSON");
   if(d.username!==undefined){const name=asString(d.username,16);if(!name||!/^[A-Za-z0-9_]{1,16}$/.test(name))return error("Invalid username");await setName(e,id,name,"server")}
   if(d.fields!==undefined){
    if(!d.fields||typeof d.fields!=="object"||Array.isArray(d.fields)||Object.keys(d.fields).length>50)return error("Invalid fields");
    for(const [key,val] of Object.entries(d.fields)){if(!validKey(key)||!validValue({value:val}))return error("Invalid field");}
    for(const [key,val] of Object.entries(d.fields))await setField(e,id,key,val,"server");
   }
   return success({player:await getPlayer(e,id)});
  }
 }else{
  const key=decodeURIComponent(m[2]);if(!validKey(key))return error("Invalid field key");
  if(!await exists(e,id))return error("Player not found",404);
  if(method==="PUT"){const d=await parse(r);if(!validValue(d))return error("Invalid or oversized field value");await setField(e,id,key,d!.value,"server");return success({player:await getPlayer(e,id)})}
  if(method==="DELETE"){await removeField(e,id,key,"server");return success({player:await getPlayer(e,id)})}
 }
 return error("Not found",404);
}
export default {async fetch(request:Request,env:Env):Promise<Response>{
 try{
  const url=new URL(request.url),path=url.pathname,method=request.method.toUpperCase();
  if(path.startsWith("/api/")){
   if(!["GET","POST","PUT","PATCH","DELETE"].includes(method))return error("Method not allowed",405);
   if(!csrfSafe(request))return error("Origin not allowed",403);
   if(path==="/api/health"&&method==="GET")return success({service:"minecraft-data-api"});
   if(path.startsWith("/api/admin/"))return await authRoute(request,env,path,method);
   if(path.startsWith("/api/v1/server/"))return await serverRoute(request,env,path,method);
   return error("Not found",404);
  }
  return env.ASSETS.fetch(request);
 }catch(e){console.error("API request failed",e);return error("Internal server error",500)}
}};
