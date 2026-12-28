import {currentAccount} from "./accounts";
// RomeCraft's HTTPS-only Discord OAuth and guild-role integration.
// This is a stateless REST integration; no Discord Gateway or always-on process is needed.
export interface DiscordEnv {
 PLAYER_DB:D1Database;
 GAME_SERVER_TOKEN:string;
 DISCORD_CLIENT_ID?:string;
 DISCORD_CLIENT_SECRET?:string;
 DISCORD_BOT_TOKEN?:string;
 DISCORD_ROLE_ASSIGNMENT_ENABLED?:string;
}
const GUILD="922340724370997278";
const WHITELISTED="1173026294775152701";
const REDIRECT="https://api.romecraft2.com/api/public/discord/callback";
const WEBSITE="https://romecraft2.com";
const DISCORD="https://discord.com/api/v10";
const STATE_COOKIE="rc_oauth_state";
const STATE_LIFETIME_MS=10*60*1000;
async function stateSignature(secret:string,message:string):Promise<string>{
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
 const mac=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(message));
 return Array.from(new Uint8Array(mac),b=>b.toString(16).padStart(2,"0")).join("");
}
function sameSignature(a:string,b:string){
 if(!/^[a-f0-9]{64}$/.test(a)||!/^[a-f0-9]{64}$/.test(b))return false;
 let diff=0;for(let i=0;i<a.length;i++)diff|=a.charCodeAt(i)^b.charCodeAt(i);
 return diff===0;
}
const cookie=(name:string,value:string,age:number)=>name+"="+value+"; Path=/api/public/; Max-Age="+age+"; HttpOnly; Secure; SameSite=Lax";
const date=()=>new Date().toISOString();
const future=(ms:number)=>new Date(Date.now()+ms).toISOString();
function randomToken(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>b.toString(16).padStart(2,"0")).join("")}
async function digest(value:string){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,"0")).join("")}
function cookieValue(request:Request,name:string){const match=(request.headers.get("Cookie")||"").match(new RegExp("(?:^|;\\s*)"+name+"=([a-f0-9]{64})"));return match?.[1]||null}
const json=(data:Record<string,unknown>,status=200,headers:HeadersInit={})=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...headers}});
const failure=(msg:string,status=400)=>json({ok:false,error:msg},status);
export function oauthReady(e:DiscordEnv){return !!(e.DISCORD_CLIENT_ID&&e.DISCORD_CLIENT_SECRET)}
export function roleReady(e:DiscordEnv){return !!(e.DISCORD_ROLE_ASSIGNMENT_ENABLED==="true"&&e.DISCORD_BOT_TOKEN)}
export async function getDiscordIdentity(request:Request,e:DiscordEnv):Promise<{id:string,username:string}|null>{
 const account=await currentAccount(request,e as DiscordEnv & {GAME_SERVER_TOKEN:string});
 return account?.discordUserId?{id:account.discordUserId,username:account.discordUsername||"Verified Discord user"}:null;
}
export async function discordPublicRoute(request:Request,e:DiscordEnv,path:string,method:string):Promise<Response>{
 if(path==="/api/public/discord/start"&&method==="GET"){
  if(!oauthReady(e))return new Response("Discord account verification is not configured yet.",{status:503});
  const account=await currentAccount(request,e);
  if(!account)return new Response("Log in to your RomeCraft II website account before connecting Discord.",{status:401,headers:{"content-type":"text/plain; charset=utf-8"}});
  if(account.discordUserId)return new Response(null,{status:302,headers:{location:WEBSITE+"/settings?discord=already-linked","cache-control":"no-store"}});
  // Signed OAuth state is bound to the current website account and browser.
  // No separate Discord OAuth D1 table or schema migration is needed.
  const nonce=randomToken(),expires=Date.now()+STATE_LIFETIME_MS;
  const value=nonce+"."+account.id+"."+expires;
  const state=value+"."+await stateSignature(e.DISCORD_CLIENT_SECRET!,value);
  const url=new URL("https://discord.com/oauth2/authorize");
  url.searchParams.set("client_id",e.DISCORD_CLIENT_ID!);
  url.searchParams.set("redirect_uri",REDIRECT);
  url.searchParams.set("response_type","code");
  url.searchParams.set("scope","identify");
  url.searchParams.set("state",state);
  // Do not force repeated Discord consent for users who already authorized Mercurius.
  return new Response(null,{status:302,headers:{"location":url.toString(),"cache-control":"no-store","set-cookie":cookie(STATE_COOKIE,nonce,600)}});
 }
 if(path==="/api/public/discord/callback"&&method==="GET"){
  const url=new URL(request.url);
  const state=url.searchParams.get("state")||"";
  const code=url.searchParams.get("code")||"";
  const expected=cookieValue(request,STATE_COOKIE);
  if(url.searchParams.has("error"))return new Response("Discord authorization was cancelled or denied. Return to Account Settings and retry.",{status:400});
  if(!oauthReady(e)||!expected||!state||!code)return new Response("Discord login validation failed. Return to Account Settings and retry.",{status:400});
  const account=await currentAccount(request,e);
  if(!account)return new Response("Website session expired. Sign in and retry linking Discord.",{status:401});
  const parts=state.split(".");
  const [nonce,accountId,expiresText,signature]=parts;
  const expires=Number(expiresText);
  if(parts.length!==4||nonce!==expected||String(account.id)!==accountId||
     !Number.isSafeInteger(expires)||expires<Date.now()||expires>Date.now()+STATE_LIFETIME_MS||
     !/^[a-f0-9]{64}$/.test(nonce||"")){
   return new Response("Discord authorization expired or failed its account validation. Retry from Account Settings.",{status:400});
  }
  const validSignature=await stateSignature(e.DISCORD_CLIENT_SECRET!,nonce+"."+accountId+"."+expiresText);
  if(!sameSignature(signature,validSignature))return new Response("Discord login validation failed. Return to Account Settings and retry.",{status:400});
  const body=new URLSearchParams({client_id:e.DISCORD_CLIENT_ID!,client_secret:e.DISCORD_CLIENT_SECRET!,grant_type:"authorization_code",code,redirect_uri:REDIRECT});
  const exchange=await fetch(DISCORD+"/oauth2/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:body.toString()});
  if(!exchange.ok)return new Response("Could not complete Discord verification. Retry from the website.",{status:502});
  const tokens=await exchange.json() as {access_token?:string,token_type?:string};
  if(!tokens.access_token||tokens.token_type?.toLowerCase()!=="bearer")return new Response("Invalid Discord authorization response.",{status:502});
  const profile=await fetch(DISCORD+"/users/@me",{headers:{"Authorization":"Bearer "+tokens.access_token}});
  if(!profile.ok)return new Response("Could not read your Discord identity.",{status:502});
  const user=await profile.json() as {id?:string,username?:string};
  if(!user.id||!/^\d{17,22}$/.test(user.id)||!user.username)return new Response("Invalid Discord identity.",{status:502});
  // One Discord ID per website account. Never infer a link from an old OAuth cookie.
  try{
   await e.PLAYER_DB.prepare("UPDATE website_accounts SET discord_user_id=?,discord_username=?,discord_verified_at=?,updated_at=? WHERE id=? AND discord_user_id IS NULL").bind(user.id,user.username.slice(0,80),date(),date(),account.id).run();
  }catch{
   return new Response("That Discord identity is already connected to another RomeCraft II website account. Contact staff if you need account recovery.",{status:409});
  }
  const headers=new Headers({"location":WEBSITE+"/settings?discord=verified","cache-control":"no-store"});
  headers.append("set-cookie",cookie(STATE_COOKIE,"",0));
  return new Response(null,{status:302,headers});
 }
 if(path==="/api/public/discord/me"&&method==="GET"){
  try{
   const identity=await getDiscordIdentity(request,e);
   return json({ok:true,connected:!!identity,discord:identity});
  }catch{return failure("Discord verification database is not initialized.",503)}
 }
 if(path==="/api/public/discord/logout"&&method==="POST"){
  return failure("Discord verification is permanently associated with your website account. Use website account logout instead.",409);
 }
 return failure("Not found",404);
}
export async function grantWhitelistedRole(e:DiscordEnv,discordUserId:string):Promise<{status:"granted"|"failed"|"disabled",error:string|null}>{
 if(!/^\d{17,22}$/.test(discordUserId))return {status:"failed",error:"Invalid verified Discord user ID"};
 if(!roleReady(e))return {status:"disabled",error:"Role grants are disabled or bot token is not configured"};
 const url=DISCORD+"/guilds/"+GUILD+"/members/"+discordUserId+"/roles/"+WHITELISTED;
 try{
  const response=await fetch(url,{method:"PUT",headers:{"Authorization":"Bot "+e.DISCORD_BOT_TOKEN!,"X-Audit-Log-Reason":"RomeCraft verified website whitelist approval"}});
  if(response.status===204)return {status:"granted",error:null};
  // Error text is intentionally generic: do not reflect Discord API bodies or secrets.
  const message=response.status===404?"Applicant must join the RomeCraft Discord server first":response.status===403?"Bot lacks Manage Roles or its role is below Whitelisted":response.status===429?"Discord rate-limited the operation; retry later":"Discord role API returned HTTP "+response.status;
  return {status:"failed",error:message};
 }catch{return {status:"failed",error:"Discord API connection failed; retry later"}}
}
export async function grantRoleForRequest(e:DiscordEnv,id:number,actor:string):Promise<{status:string,error:string|null}>{
 const request=await e.PLAYER_DB.prepare("SELECT request_type,status,discord_user_id FROM staff_requests WHERE id=?").bind(id).first<{request_type:string,status:string,discord_user_id:string|null}>();
 if(!request||request.request_type!=="whitelist"||request.status!=="approved")return {status:"failed",error:"Only approved whitelist applications can receive the role"};
 const grant=request.discord_user_id?await grantWhitelistedRole(e,request.discord_user_id):{status:"failed" as const,error:"Application has no verified Discord identity"};
 await e.PLAYER_DB.prepare("UPDATE staff_requests SET discord_role_status=?,discord_role_error=?,discord_role_updated_at=? WHERE id=?").bind(grant.status,grant.error,date(),id).run();
 await e.PLAYER_DB.prepare("INSERT INTO staff_request_history(request_id,action,old_status,new_status,staff_note,actor) VALUES(?,?,?,?,?,?)").bind(id,"discord.role."+grant.status,request.status,request.status,grant.error,actor).run();
 return grant;
}
