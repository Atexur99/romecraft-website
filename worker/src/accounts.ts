// RomeCraft II player accounts: email/password sign-in with legacy username compatibility.
import {mailReady,sendMail,passwordResetMail} from "./mail";
export interface AccountEnv {PLAYER_DB:D1Database;GAME_SERVER_TOKEN:string;ADMIN_PASSWORD?:string;RESEND_API_KEY?:string;EMAIL_FROM?:string;PASSWORD_RESET_FROM?:string;PASSWORD_RESET_ENABLED?:string}
export type AccountIdentity={id:number,username:string,email:string|null,discordUserId:string|null,discordUsername:string|null,discordVerifiedAt:string|null};
const COOKIE="rc_player";
const lifetime=30*86400;
// Cloudflare hosted Workers WebCrypto PBKDF2 is capped at 100,000 iterations.
const iterations=100000;
const date=()=>new Date().toISOString();
const expiry=(seconds:number)=>new Date(Date.now()+seconds*1000).toISOString();
const hex=(b:Uint8Array)=>Array.from(b,x=>x.toString(16).padStart(2,"0")).join("");
const unhex=(s:string)=>Uint8Array.from({length:s.length/2},(_,i)=>parseInt(s.slice(i*2,i*2+2),16));
const random=()=>hex(crypto.getRandomValues(new Uint8Array(32)));
const cookie=(value:string,maxAge:number)=>COOKIE+"="+value+"; Path=/api/public/; Max-Age="+maxAge+"; HttpOnly; Secure; SameSite=Lax";
const json=(data:Record<string,unknown>,status=200,headers:HeadersInit={})=>new Response(JSON.stringify({ok:status<400,...data}),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store",...headers}});
const fail=(error:string,status=400)=>json({error},status);
async function sha(text:string){return hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(text))))}
async function passwordHash(password:string,salt:string,rounds=iterations){
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
 return hex(new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2",hash:"SHA-256",salt:unhex(salt),iterations:rounds},key,256)));
}
function compare(a:string,b:string){const x=new TextEncoder().encode(a),y=new TextEncoder().encode(b);let diff=x.length^y.length;for(let i=0;i<Math.max(x.length,y.length);i++)diff|=(x[i]||0)^(y[i]||0);return diff===0}
function tokenFrom(r:Request){return (r.headers.get("cookie")||"").match(/(?:^|;\s*)rc_player=([a-f0-9]{64})(?:;|$)/)?.[1]||null}
async function data(r:Request){try{return await r.json() as Record<string,unknown>}catch{return null}}
const usernamePattern=/^[A-Za-z0-9_.-]{3,24}$/;
export const websitePasswordPolicy="Use 11–256 characters, including an uppercase letter, a lowercase letter, and a punctuation mark or symbol.";
export function passwordValid(p:unknown){return typeof p==="string"&&p.length>=11&&p.length<=256&&/[A-Z]/.test(p)&&/[a-z]/.test(p)&&/[\p{P}\p{S}]/u.test(p)}
function nameValid(n:unknown){return typeof n==="string"&&usernamePattern.test(n)}
function normalizeEmail(value:unknown):string|null{if(typeof value!=="string")return null;const email=value.trim().toLowerCase();return email.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)?email:null}
function accountView(a:AccountIdentity){return {id:a.id,username:a.username,email:a.email,role:a.username.toLowerCase()==="atexur"?"owner":"player",discord:a.discordUserId?{id:a.discordUserId,username:a.discordUsername,verifiedAt:a.discordVerifiedAt}:null}}
export async function currentAccount(r:Request,e:AccountEnv):Promise<AccountIdentity|null>{
 const token=tokenFrom(r);if(!token)return null;
 const row=await e.PLAYER_DB.prepare("SELECT a.id,a.username,a.email,a.discord_user_id AS discordUserId,a.discord_username AS discordUsername,a.discord_verified_at AS discordVerifiedAt FROM website_account_sessions s JOIN website_accounts a ON a.id=s.account_id WHERE s.token_hash=? AND s.expires_at>?").bind(await sha(token),date()).first<AccountIdentity>();
 return row||null;
}
async function signIn(e:AccountEnv,id:number){
 const t=random();
 await e.PLAYER_DB.prepare("INSERT INTO website_account_sessions(token_hash,account_id,expires_at) VALUES(?,?,?)").bind(await sha(t),id,expiry(lifetime)).run();
 return cookie(t,lifetime);
}
async function throttle(r:Request,e:AccountEnv){
 const ip=r.headers.get("CF-Connecting-IP")||"unknown";
 const key=await sha(ip+"|"+e.GAME_SERVER_TOKEN);
 const row=await e.PLAYER_DB.prepare("SELECT failures,reset_at FROM website_login_limits WHERE ip_hash=?").bind(key).first<{failures:number,reset_at:string}>();
 return {key,blocked:!!row&&row.failures>=8&&row.reset_at>date(),row};
}
async function failLogin(e:AccountEnv,t:{key:string,row:{failures:number,reset_at:string}|null}){
 const count=t.row&&t.row.reset_at>date()?t.row.failures+1:1;
 await e.PLAYER_DB.prepare("INSERT INTO website_login_limits(ip_hash,failures,reset_at) VALUES(?,?,?) ON CONFLICT(ip_hash) DO UPDATE SET failures=excluded.failures,reset_at=excluded.reset_at").bind(t.key,count,expiry(900)).run();
}
// Called ONLY from the authenticated legacy owner session in the Staff Portal.
// Does not grant website sessions or bypass website password verification.
export async function configureOwnerWebsiteAccount(e:AccountEnv,password:unknown):Promise<void>{
 if(!passwordValid(password))throw new Error(websitePasswordPolicy);
 const salt=hex(crypto.getRandomValues(new Uint8Array(16)));
 const digest=await passwordHash(password as string,salt);
 const existing=await e.PLAYER_DB.prepare("SELECT id FROM website_accounts WHERE username=? COLLATE NOCASE").bind("Atexur").first<{id:number}>();
 if(existing){
  // Preserve the existing website identity and Discord link, but invalidate
  // previous website sessions when credentials are replaced.
  await e.PLAYER_DB.prepare("UPDATE website_accounts SET password_hash=?,salt=?,iterations=?,updated_at=? WHERE id=?").bind(digest,salt,iterations,date(),existing.id).run();
  await e.PLAYER_DB.prepare("DELETE FROM website_account_sessions WHERE account_id=?").bind(existing.id).run();
 }else{
  await e.PLAYER_DB.prepare("INSERT INTO website_accounts(username,password_hash,salt,iterations) VALUES(?,?,?,?)").bind("Atexur",digest,salt,iterations).run();
 }
}

// Separate reset limits from login limits, with atomic increments to resist concurrent requests.
async function resetLimit(e:AccountEnv,scope:string,value:string,max:number,seconds:number){
 const key=await sha("civis-reset|"+scope+"|"+value+"|"+e.GAME_SERVER_TOKEN),now=date();
 const row=await e.PLAYER_DB.prepare("INSERT INTO website_login_limits(ip_hash,failures,reset_at) VALUES(?,1,?) ON CONFLICT(ip_hash) DO UPDATE SET failures=CASE WHEN reset_at<=? THEN 1 ELSE failures+1 END, reset_at=CASE WHEN reset_at<=? THEN excluded.reset_at ELSE reset_at END RETURNING failures").bind(key,expiry(seconds),now,now).first<{failures:number}>();
 return !!row&&row.failures<=max;
}
const resetReady=(e:AccountEnv)=>e.PASSWORD_RESET_ENABLED==="true"&&mailReady(e);
const resetMessage="If an eligible account exists for this email address, a password reset link will be sent. Check your inbox and spam folder. If you cannot access your email, contact Discord support.";
async function sendReset(e:AccountEnv,email:string){
 // The reserved owner account has a separate authenticated recovery procedure.
 const account=await e.PLAYER_DB.prepare("SELECT id,salt FROM website_accounts WHERE email=? COLLATE NOCASE AND username<>'Atexur' COLLATE NOCASE").bind(email).first<{id:number,salt:string}>();
 if(!account)return;
 const token=random(),tokenHash=await sha(token),now=date();
 // Keep at most one active link per account. No plaintext reset tokens are persisted.
 await e.PLAYER_DB.prepare("INSERT INTO website_password_resets(account_id,token_hash,credential_salt,expires_at,created_at) VALUES(?,?,?,?,?) ON CONFLICT(account_id) DO UPDATE SET token_hash=excluded.token_hash,credential_salt=excluded.credential_salt,expires_at=excluded.expires_at,created_at=excluded.created_at").bind(account.id,tokenHash,account.salt,expiry(1800),now).run();
 // The fragment is not sent in HTTP URLs or referrers; the browser submits it only in a POST body.
 try{
  const response=await sendMail(e,passwordResetMail(email,token));
  if(!response.ok){console.error(JSON.stringify({event:"civis.reset_delivery_failed",status:response.status}));await e.PLAYER_DB.prepare("DELETE FROM website_password_resets WHERE account_id=? AND token_hash=?").bind(account.id,tokenHash).run();}
 }catch{console.error(JSON.stringify({event:"civis.reset_delivery_failed",category:"network"}));await e.PLAYER_DB.prepare("DELETE FROM website_password_resets WHERE account_id=? AND token_hash=?").bind(account.id,tokenHash).run();}
}
export async function accountRoute(r:Request,e:AccountEnv,path:string,method:string,ctx?:ExecutionContext):Promise<Response>{
 if(method!=="GET"&&method!=="POST")return fail("Method not allowed",405);
 if(method==="POST"&&![ "https://romecraft2.com","https://www.romecraft2.com"].includes(r.headers.get("Origin")||""))return fail("Requests must originate from the official RomeCraft II website.",403);
 if(method==="POST"&&(Number(r.headers.get("Content-Length")||0)>4000))return fail("Request too large",413);
 if(path==="/api/public/account/forgot-password"&&method==="POST"){
  if(!resetReady(e))return fail("Email password recovery is temporarily unavailable. Please contact Discord support.",503);
  const body=await data(r),email=normalizeEmail(body?.email);
  if(!email)return fail("Enter a valid email address.");
  try{
   const allowed=await resetLimit(e,"request-ip",r.headers.get("CF-Connecting-IP")||"unknown",6,3600);
   if(!allowed)return fail("Too many reset requests. Try again later.",429);
   const emailAllowed=await resetLimit(e,"request-email",email,2,1800);
   if(emailAllowed){
    // Return the same response before checking account existence or sending mail.
    const work=sendReset(e,email).catch(()=>{console.error(JSON.stringify({event:"civis.reset_request_failed"}));});
    if(ctx)ctx.waitUntil(work);else await work;
   }
   return json({message:resetMessage});
  }catch{console.error(JSON.stringify({event:"civis.reset_limit_failed"}));return fail("Email password recovery is temporarily unavailable. Please contact Discord support.",503);}
 }
 if(path==="/api/public/account/reset-password"&&method==="POST"){
  const body=await data(r),token=body?.token,password=body?.newPassword;
  if(typeof token!=="string"||!/^[a-f0-9]{64}$/.test(token))return fail("This reset link is invalid or expired.");
  if(!passwordValid(password))return fail(websitePasswordPolicy);
  try{
   if(!await resetLimit(e,"redeem-ip",r.headers.get("CF-Connecting-IP")||"unknown",12,900))return fail("Too many attempts. Try again later.",429);
   const tokenHash=await sha(token);
   const row=await e.PLAYER_DB.prepare("SELECT r.account_id FROM website_password_resets r JOIN website_accounts a ON a.id=r.account_id WHERE r.token_hash=? AND r.expires_at>? AND r.credential_salt=a.salt AND a.username<>'Atexur' COLLATE NOCASE").bind(tokenHash,date()).first<{account_id:number}>();
   if(!row)return fail("This reset link is invalid or expired. Request a new link.");
   const salt=hex(crypto.getRandomValues(new Uint8Array(16))),pwd=await passwordHash(password as string,salt);
   // D1 batch is atomic. A conditional credential update claims the token;
   // follow-up writes only run if this transaction's unique new salt was installed.
   const writes=await e.PLAYER_DB.batch([
    e.PLAYER_DB.prepare("UPDATE website_accounts SET password_hash=?,salt=?,iterations=?,updated_at=? WHERE id=? AND username<>'Atexur' COLLATE NOCASE AND EXISTS(SELECT 1 FROM website_password_resets WHERE account_id=website_accounts.id AND token_hash=? AND expires_at>? AND credential_salt=website_accounts.salt)").bind(pwd,salt,iterations,date(),row.account_id,tokenHash,date()),
    e.PLAYER_DB.prepare("DELETE FROM website_account_sessions WHERE account_id=? AND EXISTS(SELECT 1 FROM website_accounts WHERE id=? AND salt=?)").bind(row.account_id,row.account_id,salt),
    e.PLAYER_DB.prepare("DELETE FROM website_password_resets WHERE account_id=? AND EXISTS(SELECT 1 FROM website_accounts WHERE id=? AND salt=?)").bind(row.account_id,row.account_id,salt)
   ]);
   if(!writes[0].meta.changes)return fail("This reset link is invalid or expired. Request a new link.");
   return json({passwordReset:true});
  }catch{console.error(JSON.stringify({event:"civis.reset_redeem_failed"}));return fail("Password reset is temporarily unavailable. Please contact Discord support.",503);}
 }
 if(path==="/api/public/account/notifications"){
  const account=await currentAccount(r,e);
  if(!account)return fail("Sign in to manage notifications.",401);
  try{
   if(method==="POST"){
    if(!account.email)return fail("Add your email address first.",400);
    const body=await data(r);
    if(!body||typeof body.returnInvites!=="boolean"||typeof body.weeklyReports!=="boolean"||typeof body.majorAnnouncements!=="boolean"||typeof body.factionUpdates!=="boolean"||typeof body.emporiumPatronage!=="boolean")return fail("Invalid notification preferences.");
    await e.PLAYER_DB.prepare("INSERT INTO website_notification_preferences(account_id,return_invites,weekly_reports,major_announcements,faction_updates,emporium_patronage,updated_at) VALUES(?,?,?,?,?,?,?) ON CONFLICT(account_id) DO UPDATE SET return_invites=excluded.return_invites,weekly_reports=excluded.weekly_reports,major_announcements=excluded.major_announcements,faction_updates=excluded.faction_updates,emporium_patronage=excluded.emporium_patronage,updated_at=excluded.updated_at").bind(account.id,Number(body.returnInvites),Number(body.weeklyReports),Number(body.majorAnnouncements),Number(body.factionUpdates),Number(body.emporiumPatronage),date()).run();
   }
   const prefs=await e.PLAYER_DB.prepare("SELECT return_invites,weekly_reports,major_announcements,faction_updates,emporium_patronage FROM website_notification_preferences WHERE account_id=?").bind(account.id).first<{return_invites:number;weekly_reports:number;major_announcements:number;faction_updates:number;emporium_patronage:number}>();
   return json({preferences:{returnInvites:!!prefs?.return_invites,weeklyReports:!!prefs?.weekly_reports,majorAnnouncements:!!prefs?.major_announcements,factionUpdates:!!prefs?.faction_updates,emporiumPatronage:!!prefs?.emporium_patronage},hasEmail:!!account.email});
  }catch{console.error("Notification preference storage unavailable");return fail("Notification preferences are temporarily unavailable.",503);}
 }
 if(path==="/api/public/account/minecraft"&&method==="GET"){
  const account=await currentAccount(r,e);
  if(!account)return fail("Log in to your website account to view Minecraft data.",401);
  if(!account.discordUserId)return json({linked:false,reason:"website_discord_unverified",minecraft:null});
  // Account linkage is verified using both sides: website Discord OAuth and
  // the authoritative DiscordSRV Minecraft UUID -> Discord ID snapshot.
  const matches=await e.PLAYER_DB.prepare(
   "SELECT p.uuid,p.username,p.last_seen,link.updated_at AS linked_synced_at "+
   "FROM player_fields link JOIN players p ON p.uuid=link.uuid "+
   "WHERE link.field_key='integration.discord' AND json_valid(link.value_json) "+
   "AND json_extract(link.value_json,'$.id')=? LIMIT 2"
  ).bind(account.discordUserId).all<{uuid:string,username:string,last_seen:string,linked_synced_at:string}>();
  const found=matches.results||[];
  if(found.length>1)return json({linked:false,reason:"ambiguous_discordsrv_link",minecraft:null});
  if(!found.length)return json({linked:false,reason:"awaiting_discordsrv_sync",minecraft:null});
  const player=found[0];
  const rows=await e.PLAYER_DB.prepare(
   "SELECT field_key,value_json,updated_at FROM player_fields WHERE uuid=? "+
   "AND field_key IN ('integration.towny','integration.luckperms','permissions.primary_group','integration.skills','integration.economy')"
  ).bind(player.uuid).all<{field_key:string,value_json:string,updated_at:string}>();
  const values:Record<string,unknown>={};const updated:Record<string,string>={};
  for(const field of rows.results||[]){
   try{values[field.field_key]=JSON.parse(field.value_json);updated[field.field_key]=field.updated_at}catch{}
  }
  return json({linked:true,minecraft:{
   uuid:player.uuid,username:player.username,lastSeen:player.last_seen,
   discordLinkSyncedAt:player.linked_synced_at,
   towny:values["integration.towny"]||null,
   primaryGroup:values["permissions.primary_group"]||null,
   luckperms:values["integration.luckperms"]||null,
   skills:values["integration.skills"]||null,
   economy:values["integration.economy"]||null,
   townySyncedAt:updated["integration.towny"]||null
  }});
 }
 if(path==="/api/public/account/me"&&method==="GET"){
  const account=await currentAccount(r,e);
  return json({account:account?accountView(account):null});
 }
 if(path==="/api/public/account/register"&&method==="POST"){
  let stage="rate_limit";
  try{
   const t=await throttle(r,e);if(t.blocked)return fail("Too many attempts. Try later.",429);
   stage="validation";
   const body=await data(r),email=normalizeEmail(body?.email),password=body?.password;
   if(!email)return fail("Enter a valid email address.");
   if(!passwordValid(password))return fail(websitePasswordPolicy);
   // Public registration never creates or recovers the reserved owner identity.
   // Internal usernames remain unique for compatibility, but are not user-facing credentials.
   const username="p_"+random().slice(0,22);
   stage="password_hash";
   const salt=hex(crypto.getRandomValues(new Uint8Array(16))),pwd=await passwordHash(password as string,salt);
   const session=random(),sessionHash=await sha(session);
   stage="create_account_and_session";
   try{
    // D1 batch is transactional: a failed session write cannot leave an orphaned account.
    const [result]=await e.PLAYER_DB.batch([
     e.PLAYER_DB.prepare("INSERT INTO website_accounts(username,email,password_hash,salt,iterations) VALUES(?,?,?,?,?)").bind(username,email,pwd,salt,iterations),
     e.PLAYER_DB.prepare("INSERT INTO website_account_sessions(token_hash,account_id,expires_at) SELECT ?,id,? FROM website_accounts WHERE username=?").bind(sessionHash,expiry(lifetime),username),
     e.PLAYER_DB.prepare("DELETE FROM website_login_limits WHERE ip_hash=?").bind(t.key)
    ]);
    return json({account:{id:Number(result.meta.last_row_id),username,email,role:"player"}},200,{"set-cookie":cookie(session,lifetime)});
   }catch(cause){
    const detail=cause instanceof Error?cause.message:"";
    if(/UNIQUE constraint failed:\s*website_accounts\.email\b/i.test(detail)||/UNIQUE constraint failed:\s*index ['"]idx_website_accounts_email['"]/i.test(detail)){
     stage="duplicate_email_rate_limit";
     await failLogin(e,t);
     return fail("Could not create an account with this email. Sign in or contact support.",409);
    }
    throw cause;
   }
  }catch(cause){
   const detail=cause instanceof Error?cause.message:"";
   const category=/no such table|no such column|has no column named/i.test(detail)?"schema_missing":/SQLITE_CONSTRAINT|constraint failed/i.test(detail)?"database_constraint":/D1_ERROR|SQLITE|database/i.test(detail)?"database_error":"unexpected_error";
   const reference=crypto.randomUUID();
   // Log only allowlisted diagnostic fields; never log request bodies, emails,
   // credentials, tokens, raw database errors or IP addresses.
   console.error(JSON.stringify({event:"civis.registration_failed",reference,stage,category}));
   return fail("Account registration is temporarily unavailable. Please try again later or contact staff with reference "+reference+".",503);
  }
 }
 if(path==="/api/public/account/login"&&method==="POST"){
  const t=await throttle(r,e);if(t.blocked)return fail("Too many attempts. Try later.",429);
  const body=await data(r),identifier=body?.email??body?.username,password=body?.password;
  const email=normalizeEmail(identifier),legacy=typeof identifier==="string"?identifier.trim():"";
  if((!email&&!nameValid(legacy))||typeof password!=="string"||password.length>256){await failLogin(e,t);return fail("Invalid email or password.",401)}
  const account=await e.PLAYER_DB.prepare(email?"SELECT id,username,email,password_hash,salt,iterations FROM website_accounts WHERE email=? COLLATE NOCASE":"SELECT id,username,email,password_hash,salt,iterations FROM website_accounts WHERE username=? COLLATE NOCASE AND email IS NULL").bind(email||legacy).first<{id:number,username:string,email:string|null,password_hash:string,salt:string,iterations:number}>();
  const salt=account?.salt||"00000000000000000000000000000000";
  const candidate=await passwordHash(password,salt,account?.iterations||iterations);
  if(!account||!compare(candidate,account.password_hash)){await failLogin(e,t);return fail("Invalid email or password.",401)}
  await e.PLAYER_DB.prepare("DELETE FROM website_login_limits WHERE ip_hash=?").bind(t.key).run();
  return json({account:{id:account.id,username:account.username,email:account.email,role:account.username.toLowerCase()==="atexur"?"owner":"player"}},200,{"set-cookie":await signIn(e,account.id)});
 }
 if(path==="/api/public/account/logout"&&method==="POST"){
  const t=tokenFrom(r);if(t)await e.PLAYER_DB.prepare("DELETE FROM website_account_sessions WHERE token_hash=?").bind(await sha(t)).run();
  return json({account:null},200,{"set-cookie":cookie("",0)});
 }
 const account=await currentAccount(r,e);
 if(!account)return fail("Sign in to your RomeCraft II account first.",401);
 if(path==="/api/public/account/email"&&method==="POST"){
  // Existing accounts may attach an email after re-authenticating.
  const t=await throttle(r,e);if(t.blocked)return fail("Too many attempts. Try later.",429);
  if(account.email)return fail("An email is already set. Contact support to change it.",409);
  const body=await data(r),email=normalizeEmail(body?.email),password=body?.currentPassword;
  if(!email||typeof password!=="string"||password.length>256)return fail("Enter a valid email address and your current password.");
  const row=await e.PLAYER_DB.prepare("SELECT password_hash,salt,iterations FROM website_accounts WHERE id=?").bind(account.id).first<{password_hash:string,salt:string,iterations:number}>();
  if(!row||!compare(await passwordHash(password,row.salt,row.iterations),row.password_hash)){await failLogin(e,t);return fail("Current password is incorrect.",403)}
  try{
   const result=await e.PLAYER_DB.prepare("UPDATE website_accounts SET email=?,updated_at=? WHERE id=? AND email IS NULL").bind(email,date(),account.id).run();
   if(!result.meta.changes)return fail("Email already set.",409);
  }catch{return fail("Could not use this email address.",409)}
  await e.PLAYER_DB.prepare("DELETE FROM website_login_limits WHERE ip_hash=?").bind(t.key).run();
  return json({emailAdded:true});
 }
 if(path==="/api/public/account/password"&&method==="POST"){
  const t=await throttle(r,e);if(t.blocked)return fail("Too many attempts. Try later.",429);
  const body=await data(r),oldPassword=body?.currentPassword,newPassword=body?.newPassword;
  if(typeof oldPassword!=="string"||oldPassword.length>256)return fail("Enter your current password.");
  if(!passwordValid(newPassword))return fail(websitePasswordPolicy);
  const row=await e.PLAYER_DB.prepare("SELECT password_hash,salt,iterations FROM website_accounts WHERE id=?").bind(account.id).first<{password_hash:string,salt:string,iterations:number}>();
  if(!row||!compare(await passwordHash(oldPassword,row.salt,row.iterations),row.password_hash)){await failLogin(e,t);return fail("Current password is incorrect.",403)}
  const salt=hex(crypto.getRandomValues(new Uint8Array(16))),pwd=await passwordHash(newPassword as string,salt);
  const session=random();await e.PLAYER_DB.batch([e.PLAYER_DB.prepare("UPDATE website_accounts SET password_hash=?,salt=?,iterations=?,updated_at=? WHERE id=?").bind(pwd,salt,iterations,date(),account.id),e.PLAYER_DB.prepare("DELETE FROM website_account_sessions WHERE account_id=?").bind(account.id),e.PLAYER_DB.prepare("INSERT INTO website_account_sessions(token_hash,account_id,expires_at) VALUES(?,?,?)").bind(await sha(session),account.id,expiry(lifetime)),e.PLAYER_DB.prepare("DELETE FROM website_login_limits WHERE ip_hash=?").bind(t.key)]);
  return json({passwordChanged:true},200,{"set-cookie":cookie(session,lifetime)});
 }
 return fail("Not found",404);
}
