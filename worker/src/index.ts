import {treasuryRoute,publicSponsorships} from "./treasury";
import {patreonPublicRoute,syncPatreonMemberships} from "./patreon";
import {drainNotifications} from "./notifications";
import {playerCustos,importCustos} from "./custos";
import {accountRoute,currentAccount,configureOwnerWebsiteAccount,passwordValid,websitePasswordPolicy} from "./accounts";
import {oauthReady,roleReady,getDiscordIdentity,discordPublicRoute,grantRoleForRequest,grantWhitelistedRole} from "./discord";
// RomeCraft player-data API; Cloudflare deploys the worker/ directory with a committed npm lockfile.

interface Env { PATREON_CLIENT_ID?:string; PATREON_CLIENT_SECRET?:string; PATREON_CAMPAIGN_ID?:string; PATREON_VERIFICATION_ENABLED?:string; PATREON_CREATOR_ACCESS_TOKEN?:string; PLAYER_DB:D1Database; TABULARIUM_DB?:D1Database; ASSETS:Fetcher; ADMIN_PASSWORD:string; GAME_SERVER_TOKEN:string; CURATOR_READ_TOKEN?:string; PUBLIC_REQUESTS_ENABLED?:string; DISCORD_CLIENT_ID?:string; DISCORD_CLIENT_SECRET?:string; DISCORD_BOT_TOKEN?:string; DISCORD_ROLE_ASSIGNMENT_ENABLED?:string; RESEND_API_KEY?:string; EMAIL_FROM?:string; PASSWORD_RESET_FROM?:string; PASSWORD_RESET_ENABLED?:string; ACCOUNT_NOTIFICATIONS_ENABLED?:string }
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

type Role="owner"|"admin"|"moderator"|"helper";
type Staff={role:Role;username:string;id:number|null;treasury:boolean;operations:boolean;department:string;position:string};
const canPlayers=(role:Role)=>role!=="helper";
const canViewWebsiteAccounts=(role:Role)=>role==="owner"||role==="admin";
const canEditPlayers=(role:Role)=>role==="owner"||role==="admin";
const canReview=(role:Role,type:string)=>role!=="helper"||type==="support";
async function staffIdentity(r:Request,e:Env):Promise<Staff|null>{
 if(await admin(r,e))return {username:"Owner",role:"owner",id:null,treasury:true,operations:true,department:"Executive Administration",position:"Owner"};
 const t=getCookie(r);if(!t)return null;
 try{
  const row=await e.PLAYER_DB.prepare("SELECT a.id,a.username,a.role,a.treasury_access,a.operations_access,a.department,a.position FROM staff_sessions s JOIN staff_accounts a ON a.id=s.staff_id WHERE s.token_hash=? AND s.expires_at>? AND a.active=1").bind(await hash(t),now()).first<{id:number,username:string,role:Role,treasury_access:number,operations_access:number,department:string,position:string}>();
  return row?{id:row.id,username:row.username,role:row.role,treasury:row.treasury_access===1,operations:row.operations_access===1,department:row.department,position:row.position}:null;
 }catch{return null}
}
// Cloudflare hosted Workers WebCrypto PBKDF2 is capped at 100,000 iterations.
const pwIterations=100000;
const hex=(bytes:Uint8Array)=>Array.from(bytes,b=>b.toString(16).padStart(2,"0")).join("");
function unhex(s:string){return Uint8Array.from({length:s.length/2},(_,i)=>parseInt(s.slice(i*2,i*2+2),16))}
async function derivePassword(password:string,salt:string,iterations:number=pwIterations){
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(password),"PBKDF2",false,["deriveBits"]);
 return hex(new Uint8Array(await crypto.subtle.deriveBits({name:"PBKDF2",salt:unhex(salt),iterations,hash:"SHA-256"},key,256)));
}
function staffProfile(d:any,prior?:{department:string;position:string;treasury_access:number;operations_access:number}){
 const department=d?.department===undefined?(prior?.department||""):d.department;
 const position=d?.position===undefined?(prior?.position||""):d.position;
 const treasury=d?.treasury===undefined?(prior?.treasury_access===1):d.treasury;
 const operations=d?.operations===undefined?(prior?prior.operations_access===1:true):d.operations;
 if(typeof department!=="string"||department.length>80||typeof position!=="string"||position.length>80||typeof treasury!=="boolean"||typeof operations!=="boolean"||(!treasury&&!operations))return null;
 return {department:department.trim(),position:position.trim(),treasury:treasury?1:0,operations:operations?1:0};
}
async function staffAccountsRoute(r:Request,e:Env,path:string,method:string,actor:Staff):Promise<Response>{
 if(actor.role!=="owner")return error("Only the owner can manage staff accounts",403);
 if(path==="/api/admin/staff"&&method==="GET"){
  const rows=await e.PLAYER_DB.prepare("SELECT id,username,role,active,department,position,treasury_access,operations_access,created_at,updated_at FROM staff_accounts ORDER BY username COLLATE NOCASE").all();
  return success({staff:rows.results||[]});
 }
 if(path==="/api/admin/staff"&&method==="POST"){
  const d=await parse(r),username=cleanText(d?.username,32),password=asString(d?.password,256),role=d?.role;
  if(!/^[A-Za-z0-9_.-]{3,32}$/.test(username))return error("Invalid staff username");
  if(!password||password.length<14)return error("Staff password must have at least 14 characters");
  if(!["admin","moderator","helper"].includes(role))return error("Invalid role");
   const profile=staffProfile(d);if(!profile)return error("Invalid department or access settings");
  const salt=hex(crypto.getRandomValues(new Uint8Array(16))),digest=await derivePassword(password,salt);
  try{
   await e.PLAYER_DB.batch([
     e.PLAYER_DB.prepare("INSERT INTO staff_accounts(username,password_hash,salt,iterations,role,department,position,treasury_access,operations_access) VALUES(?,?,?,?,?,?,?,?,?)").bind(username,digest,salt,pwIterations,profile.operations?role:"helper",profile.department,profile.position,profile.treasury,profile.operations),
     e.PLAYER_DB.prepare("INSERT INTO staff_account_audit(actor,action,target_id,details) SELECT ?,?,id,? FROM staff_accounts WHERE username=? COLLATE NOCASE").bind(actor.username,"staff.create",JSON.stringify({username,role:profile.operations?role:"helper",...profile}),username)
    ]);
   return success({created:true});
  }catch{return error("Username already in use or accounts not initialized",409)}
 }
 const match=path.match(/^\/api\/admin\/staff\/(\d+)$/);
 if(!match||method!=="PATCH")return error("Not found",404);
 const id=Number(match[1]);
 const prior=await e.PLAYER_DB.prepare("SELECT id,username,role,active,department,position,treasury_access,operations_access FROM staff_accounts WHERE id=?").bind(id).first<{id:number,username:string,role:string,active:number,department:string,position:string,treasury_access:number,operations_access:number}>();
 if(!prior)return error("Staff member not found",404);
 const d=await parse(r);
 if(!d)return error("Invalid request");
 const role=d.role===undefined?prior.role:d.role;
 const active=d.active===undefined?prior.active:(d.active===true?1:d.active===false?0:-1);
 if(!["admin","moderator","helper"].includes(role)||active<0)return error("Invalid role or status");
 const profile=staffProfile(d,prior);if(!profile)return error("Invalid department or access settings");
 const effectiveRole=profile.operations?role:"helper";
 const writes:D1PreparedStatement[]=[];
 if(d.password!==undefined){
  const password=asString(d.password,256);
  if(!password||password.length<14)return error("Password must have at least 14 characters");
  const salt=hex(crypto.getRandomValues(new Uint8Array(16))),digest=await derivePassword(password,salt);
  writes.push(e.PLAYER_DB.prepare("UPDATE staff_accounts SET role=?,active=?,password_hash=?,salt=?,iterations=?,department=?,position=?,treasury_access=?,operations_access=?,updated_at=? WHERE id=?").bind(effectiveRole,active,digest,salt,pwIterations,profile.department,profile.position,profile.treasury,profile.operations,now(),id));
 }else{
  writes.push(e.PLAYER_DB.prepare("UPDATE staff_accounts SET role=?,active=?,department=?,position=?,treasury_access=?,operations_access=?,updated_at=? WHERE id=?").bind(effectiveRole,active,profile.department,profile.position,profile.treasury,profile.operations,now(),id));
 }
 writes.push(e.PLAYER_DB.prepare("DELETE FROM staff_sessions WHERE staff_id=?").bind(id));
 writes.push(e.PLAYER_DB.prepare("INSERT INTO staff_account_audit(actor,action,target_id,details) VALUES(?,?,?,?)").bind(actor.username,"staff.update",id,JSON.stringify({role:effectiveRole,active,...profile,passwordReset:d.password!==undefined,previous:{role:prior.role,active:prior.active,department:prior.department,position:prior.position,treasury:prior.treasury_access,operations:prior.operations_access}})));
 await e.PLAYER_DB.batch(writes);
 return success({updated:true});
}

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
 if(row&&row.value_json===JSON.stringify(value))return;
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

const publicOrigins=new Set(["https://romecraft2.com","https://www.romecraft2.com"]);
function publicCors(r:Request):Record<string,string>{
 const origin=r.headers.get("Origin");
 return origin&&publicOrigins.has(origin)?{"Access-Control-Allow-Origin":origin,"Vary":"Origin","Access-Control-Allow-Methods":"GET, POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type","Access-Control-Max-Age":"86400","Access-Control-Allow-Credentials":"true"}:{};
}
function withPublicCors(response:Response,r:Request){
 const headers=new Headers(response.headers);
 for(const [key,value] of Object.entries(publicCors(r)))headers.set(key,value);
 return new Response(response.body,{status:response.status,statusText:response.statusText,headers});
}
// Whitelist applications are deliberately open. Other request categories retain
// their existing Cloudflare configuration gate. This avoids stale deployment
// variables silently closing the whitelist.
function submissionEnabled(e:Env,type:string="whitelist"){return type==="whitelist"||e.PUBLIC_REQUESTS_ENABLED==="true"}
function cleanText(value:unknown,max:number){return typeof value==="string"?value.trim().slice(0,max+1):""}
type WhitelistApplication={id:number;status:string;username:string;created_at:string;updated_at:string;reviewed_at:string|null;discord_role_status:string|null;applicant_feedback:string|null};
async function ensureWhitelistOwnership(e:Env){
 // Accommodate D1 deployments where migrations have not yet been applied.
 // A migration file also records this schema change for fresh installations.
 const cols=await e.PLAYER_DB.prepare("PRAGMA table_info(staff_requests)").all<{name:string}>();
 if(!(cols.results||[]).some(c=>c.name==="website_account_id")){
  try{await e.PLAYER_DB.prepare("ALTER TABLE staff_requests ADD COLUMN website_account_id INTEGER").run();}
  catch(err){
   const checked=await e.PLAYER_DB.prepare("PRAGMA table_info(staff_requests)").all<{name:string}>();
   if(!(checked.results||[]).some(c=>c.name==="website_account_id"))throw err;
  }
 }
 await e.PLAYER_DB.prepare("CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_whitelist_active_website_account ON staff_requests(website_account_id) WHERE request_type='whitelist' AND website_account_id IS NOT NULL AND status <> 'denied'").run();
}
async function whitelistForAccount(e:Env,account:{id:number;discordUserId:string|null}):Promise<WhitelistApplication|null>{
 // Older submissions were recorded under the verified Discord identity.
 // Include them in the history without allowing one account to read another's data.
 return await e.PLAYER_DB.prepare("SELECT id,status,username,created_at,updated_at,reviewed_at,discord_role_status,(SELECT staff_note FROM staff_request_history WHERE request_id=staff_requests.id AND action='applicant.feedback' ORDER BY id DESC LIMIT 1) AS applicant_feedback FROM staff_requests WHERE request_type='whitelist' AND (website_account_id=? OR (website_account_id IS NULL AND discord_user_id=?)) ORDER BY CASE WHEN status <> 'denied' THEN 0 ELSE 1 END, id DESC LIMIT 1")
  .bind(account.id,account.discordUserId||"").first<WhitelistApplication>();
}
async function publicRoute(r:Request,e:Env,path:string,method:string):Promise<Response>{
 if(path==="/api/public/whitelist/me"&&method==="GET"){
  const account=await currentAccount(r,e);
  if(!account)return error("Sign in to see your whitelist application.",401);
  try{
   await ensureWhitelistOwnership(e);
   return success({application:await whitelistForAccount(e,account)});
  }catch(err){console.error("Whitelist account status setup failed",err);return error("Whitelist application status is temporarily unavailable. No new application can be submitted until the database is ready.",503)}
 }
 if(path==="/api/public/status"&&method==="GET")return success({acceptingRequests:submissionEnabled(e),discordConfigured:oauthReady(e),roleGrantsEnabled:roleReady(e),allowedTypes:["whitelist","ban_appeal","support","report"]});
 if(path!=="/api/public/requests"||method!=="POST")return error("Not found",404);
 const origin=r.headers.get("Origin");
 if(!origin||!publicOrigins.has(origin))return error("Use the official RomeCraft website to submit a request",403);
 const contentLength=Number(r.headers.get("Content-Length")||0);
 if(contentLength>12000)return error("Submission is too large",413);
 const data=await parse(r);
 if(!data||typeof data!=="object"||Array.isArray(data))return error("Invalid request");
 if(data.website)return success({received:true}); // harmless honeypot
 const requestType=cleanText(data.type,24);
 if(!["whitelist","ban_appeal","support","report"].includes(requestType))return error("Invalid request type");
 if(!submissionEnabled(e,requestType))return error("Online submissions are not open yet",503);
 const username=cleanText(data.username,16);
 if(!/^[A-Za-z0-9_]{3,16}$/.test(username))return error("Enter a valid Minecraft Java username");
 const subject=cleanText(data.subject,120);
 const message=cleanText(data.message,2000);
 const contribution=cleanText(data.contribution,1500);
 const extra=cleanText(data.extra,1500);
 const playstyle=cleanText(data.playstyle,80);
 if(!message||message.length>2000||contribution.length>1500||extra.length>1500||playstyle.length>80||subject.length>120)return error("Please complete the required fields within their limits");
 if(requestType==="whitelist"&&(!contribution||!playstyle||data.rulesAccepted!==true||data.termsAccepted!==true))return error("Whitelist applications require playstyle, contribution, and agreement to the Terms & Conditions and Community Rules");
 const websiteAccount=requestType==="whitelist"?await currentAccount(r,e):null;
 if(requestType==="whitelist"&&!websiteAccount)return error("Sign in to your RomeCraft II website account before submitting",401);
 if(requestType==="whitelist"&&websiteAccount){
  try{
   await ensureWhitelistOwnership(e);
   const application=await whitelistForAccount(e,websiteAccount);
   if(application&&application.status!=="denied")return error("Your existing whitelist application is "+application.status.replaceAll("_"," ")+". You may apply again only after it has been denied.",409);
  }catch(err){
   console.error("Whitelist account ownership check failed",err);
   return error("Whitelist database is not ready. Your application was not submitted; please contact staff.",503);
  }
 }
 const verified=websiteAccount?.discordUserId?{id:websiteAccount.discordUserId,username:websiteAccount.discordUsername||"Verified"}:null;
 if(requestType==="whitelist"&&!verified)return error("Please verify your Discord account before submitting a whitelist application",401);
 if(requestType!=="whitelist"&&!subject)return error("Please enter a subject");
 // Daily limit protects the free D1 tier from casual automated spam.
 const ipHash=await hash((r.headers.get("CF-Connecting-IP")||"unknown")+"|"+e.GAME_SERVER_TOKEN);
 const windowStart=new Date(Date.now()-86400000).toISOString();
 const time=now();
 await e.PLAYER_DB.prepare("INSERT INTO public_request_limits(ip_hash,window_start,submission_count) VALUES(?,?,1) ON CONFLICT(ip_hash) DO UPDATE SET submission_count=CASE WHEN window_start<? THEN 1 ELSE submission_count+1 END,window_start=CASE WHEN window_start<? THEN excluded.window_start ELSE window_start END").bind(ipHash,time,windowStart,windowStart).run();
 const limit=await e.PLAYER_DB.prepare("SELECT submission_count FROM public_request_limits WHERE ip_hash=?").bind(ipHash).first<{submission_count:number}>();
 if((limit?.submission_count||0)>3)return error("Too many submissions from this connection today; please try again later",429);
 if(requestType==="whitelist"){
  try{
   const created=await e.PLAYER_DB.prepare("INSERT INTO staff_requests(request_type,username,playstyle,subject,message,contribution,extra,discord_user_id,discord_username,website_account_id) VALUES(?,?,?,?,?,?,?,?,?,?)")
    .bind(requestType,username,playstyle||null,subject||null,message,contribution||null,extra||null,verified!.id,verified!.username,websiteAccount!.id).run();
   return success({received:true,application:{id:created.meta.last_row_id,status:"pending",username,created_at:now(),reviewed_at:null}});
  }catch(err){
   console.error("Account-bound whitelist submission failed",err);
   const existing=await whitelistForAccount(e,websiteAccount!);
   if(existing&&existing.status!=="denied")return error("A whitelist application is already on file for this account. Please check its status.",409);
   return error("Your whitelist application could not be saved. Please retry later.",503);
  }
 }
 await e.PLAYER_DB.prepare("INSERT INTO staff_requests(request_type,username,playstyle,subject,message,contribution,extra,discord_user_id,discord_username) VALUES(?,?,?,?,?,?,?,?,?)").bind(requestType,username,playstyle||null,subject||null,message,contribution||null,extra||null,verified?.id||null,verified?.username||null).run();
 return success({received:true});
}
async function staffRequestsRoute(r:Request,e:Env,path:string,method:string,actor:Staff):Promise<Response>{
 if(path==="/api/admin/requests"&&method==="GET"){
  const params=new URL(r.url).searchParams;
  const type=cleanText(params.get("type"),24),status=cleanText(params.get("status"),24),search=cleanText(params.get("search"),80);
  if(type&&!["whitelist","ban_appeal","support","report"].includes(type))return error("Invalid type");
  if(status&&!["pending","in_review","approved","denied","closed"].includes(status))return error("Invalid status");
  const conditions=["(instr(lower(username),lower(?))>0 OR instr(lower(coalesce(subject,'')),lower(?))>0)"],values=[search,search];
  if(type){conditions.push("request_type=?");values.push(type)}
  if(status){conditions.push("status=?");values.push(status)}
  if(actor.role==="helper")conditions.push("request_type=?"),values.push("support");
  const where=" WHERE "+conditions.join(" AND ");
  const page=Math.min(1000,Math.max(1,Number.parseInt(params.get("page")||"1",10)||1));
  const count=await e.PLAYER_DB.prepare("SELECT COUNT(*) AS total FROM staff_requests"+where).bind(...values).first<{total:number}>();
  const rows=await e.PLAYER_DB.prepare("SELECT id,request_type,username,subject,status,created_at,updated_at FROM staff_requests"+where+" ORDER BY CASE WHEN status='pending' THEN 0 WHEN status='in_review' THEN 1 ELSE 2 END,created_at DESC LIMIT 40 OFFSET ?").bind(...values,(page-1)*40).all();
  return success({requests:rows.results||[],total:count?.total||0,page,limit:40});
 }
 if(path==="/api/admin/request-counts"&&method==="GET"){
  const result=await e.PLAYER_DB.prepare(actor.role==="helper"?"SELECT request_type,status,COUNT(*) AS count FROM staff_requests WHERE request_type=\'support\' GROUP BY request_type,status":"SELECT request_type,status,COUNT(*) AS count FROM staff_requests GROUP BY request_type,status").all();
  return success({counts:result.results||[]});
 }
 const retry=path.match(/^\/api\/admin\/requests\/(\d+)\/grant-role$/);
 if(retry&&method==="POST"){
  if(actor.role==="helper")return error("Insufficient permission",403);
  const id=Number(retry[1]);
  const grant=await grantRoleForRequest(e,id,actor.username);
  return success({discordGrant:grant});
 }
 const m=path.match(/^\/api\/admin\/requests\/(\d+)$/);
 if(!m)return error("Not found",404);
 const id=Number(m[1]);if(!Number.isSafeInteger(id)||id<=0)return error("Invalid request id");
 if(method==="GET"){
  const request=await e.PLAYER_DB.prepare("SELECT * FROM staff_requests WHERE id=?").bind(id).first();
  if(!request)return error("Request not found",404);
  if(!canReview(actor.role,String(request.request_type)))return error("Not permitted to review this type of request",403);
  const history=await e.PLAYER_DB.prepare("SELECT action,old_status,new_status,staff_note,actor,created_at FROM staff_request_history WHERE request_id=? ORDER BY id DESC LIMIT 30").bind(id).all();
  const feedback=request.request_type==="whitelist"?await e.PLAYER_DB.prepare("SELECT staff_note FROM staff_request_history WHERE request_id=? AND action=\'applicant.feedback\' ORDER BY id DESC LIMIT 1").bind(id).first<{staff_note:string}>():null;
  return success({request,history:history.results||[],applicantFeedback:feedback?.staff_note||""});
 }
 if(method!=="PATCH")return error("Not found",404);
 const data=await parse(r);
 const status=cleanText(data?.status,24),note=cleanText(data?.note,2000),feedback=cleanText(data?.applicantFeedback,2000);
 if(!["pending","in_review","approved","denied","closed"].includes(status))return error("Invalid status");
 if(note.length>2000||feedback.length>2000)return error("Review note or applicant feedback is too long");
 const previous=await e.PLAYER_DB.prepare("SELECT status,request_type,discord_user_id FROM staff_requests WHERE id=?").bind(id).first<{status:string,request_type:string,discord_user_id:string|null}>();
 if(!previous)return error("Request not found",404);
 if(!canReview(actor.role,previous.request_type))return error("Not permitted to review this type of request",403);
 if(actor.role==="helper"&&["approved","denied"].includes(status))return error("Helpers cannot approve or deny requests",403);
 let discordGrant:{status:string,error:string|null}|null=null;
 if(status==="approved"&&previous.request_type==="whitelist"){
  // Grant before recording approval so no player is marked Accepted without
  // Discord confirming the Whitelisted role. PUT is idempotent for retry.
  if(!previous.discord_user_id)return error("This application has no verified Discord account. Ask the applicant to connect Discord before approval.",409);
  if(!roleReady(e))return error("Mercurius role grants are not ready. Configure DISCORD_BOT_TOKEN and enable DISCORD_ROLE_ASSIGNMENT_ENABLED before approval.",503);
  const result=await grantWhitelistedRole(e,previous.discord_user_id);
  discordGrant=result;
  if(result.status!=="granted"){
   await e.PLAYER_DB.prepare("UPDATE staff_requests SET discord_role_status=?,discord_role_error=?,discord_role_updated_at=? WHERE id=?").bind(result.status,result.error,now(),id).run();
   await e.PLAYER_DB.prepare("INSERT INTO staff_request_history(request_id,action,old_status,new_status,staff_note,actor) VALUES(?,?,?,?,?,?)").bind(id,"discord.role."+result.status,previous.status,previous.status,result.error,actor.username).run();
   return error("Approval not saved: Mercurius could not assign the Whitelisted role. "+(result.error||"Try again later."),409);
  }
 }
 const reviewWrites=[e.PLAYER_DB.prepare("UPDATE staff_requests SET status=?,staff_note=?,reviewed_at=?,reviewed_by=?,updated_at=? WHERE id=?").bind(status,note,now(),actor.username,now(),id),e.PLAYER_DB.prepare("INSERT INTO staff_request_history(request_id,action,old_status,new_status,staff_note,actor) VALUES(?,?,?,?,?,?)").bind(id,"status.review",previous.status,status,note,actor.username)];
 if(previous.request_type==="whitelist"&&typeof data?.applicantFeedback==="string")reviewWrites.push(e.PLAYER_DB.prepare("INSERT INTO staff_request_history(request_id,action,old_status,new_status,staff_note,actor) VALUES(?,?,?,?,?,?)").bind(id,"applicant.feedback",previous.status,status,feedback,actor.username));
 if(discordGrant?.status==="granted"){reviewWrites.push(e.PLAYER_DB.prepare("UPDATE staff_requests SET discord_role_status=?,discord_role_error=NULL,discord_role_updated_at=? WHERE id=?").bind("granted",now(),id),e.PLAYER_DB.prepare("INSERT INTO staff_request_history(request_id,action,old_status,new_status,staff_note,actor) VALUES(?,?,?,?,?,?)").bind(id,"discord.role.granted",previous.status,status,null,actor.username));}
 await e.PLAYER_DB.batch(reviewWrites);

 return success({updated:true,status,discordGrant});
}

function authRoute(r:Request,e:Env,path:string,method:string){
 return (async()=>{
 if(path==="/api/admin/login"&&method==="POST"){
  if(!e.ADMIN_PASSWORD)return error("ADMIN_PASSWORD is not configured",503);
  const ip=r.headers.get("CF-Connecting-IP")||"unknown";const ipHash=await hash(ip);
  const attempt=await e.PLAYER_DB.prepare("SELECT failures,reset_at FROM admin_login_attempts WHERE ip_hash=?").bind(ipHash).first<{failures:number,reset_at:string}>();
  if(attempt&&attempt.failures>=8&&attempt.reset_at>now())return error("Too many attempts; try later",429);
  const data=await parse(r);const pwd=asString(data?.password,512);
  const staffUsername=cleanText(data?.username,32);
  let loggedIn=false,staffId:number|null=null;
  if(staffUsername){
   try{
    const a=await e.PLAYER_DB.prepare("SELECT id,password_hash,salt,iterations,active FROM staff_accounts WHERE username=? COLLATE NOCASE").bind(staffUsername).first<{id:number,password_hash:string,salt:string,iterations:number,active:number}>();
    const candidate=await derivePassword(pwd||"",a?.salt||"00000000000000000000000000000000",a?.iterations||pwIterations);
    loggedIn=!!a&&a.active===1&&compare(candidate,a.password_hash);
    if(loggedIn)staffId=a!.id;
   }catch{return error("Staff accounts require D1 migration 0003",503)}
  }else loggedIn=!!pwd&&compare(pwd,e.ADMIN_PASSWORD);
  if(!loggedIn){
   const failures=attempt&&attempt.reset_at>now()?attempt.failures+1:1;
   await e.PLAYER_DB.prepare("INSERT INTO admin_login_attempts(ip_hash,failures,reset_at) VALUES(?,?,?) ON CONFLICT(ip_hash) DO UPDATE SET failures=excluded.failures,reset_at=excluded.reset_at").bind(ipHash,failures,new Date(Date.now()+15*60000).toISOString()).run();
   return error("Invalid password",401);
  }
  await e.PLAYER_DB.prepare("DELETE FROM admin_login_attempts WHERE ip_hash=?").bind(ipHash).run();
  const t=token(),h=await hash(t),expiry=new Date(Date.now()+7*86400000).toISOString();
  if(staffId!==null)await e.PLAYER_DB.prepare("INSERT INTO staff_sessions(token_hash,staff_id,expires_at) VALUES(?,?,?)").bind(h,staffId,expiry).run();
  else await e.PLAYER_DB.prepare("INSERT INTO admin_sessions(token_hash,expires_at) VALUES(?,?)").bind(h,expiry).run();
  return success({authenticated:true},{"Set-Cookie":cookie(t,604800)});
 }
 if(path==="/api/admin/logout"&&method==="POST"){
  const t=getCookie(r);
  if(t){
   const h=await hash(t);
   await e.PLAYER_DB.prepare("DELETE FROM admin_sessions WHERE token_hash=?").bind(h).run();
   try{await e.PLAYER_DB.prepare("DELETE FROM staff_sessions WHERE token_hash=?").bind(h).run()}catch{}
  }
  return success({authenticated:false},{"Set-Cookie":cookie("",0)});
 }
 // Owner website account setup is limited to the original ADMIN_PASSWORD
 // owner session. Staff usernames (including any staff role) cannot use it.
 if(path==="/api/admin/owner-website-account"){
  if(method!=="GET"&&method!=="POST")return error("Method not allowed",405);
  if(!await admin(r,e))return error("Only the authenticated primary owner can configure Atexur.",403);
  if(method==="POST"&&r.headers.get("Origin")!==new URL(r.url).origin)return error("Origin not allowed",403);
  try{
   const tables=await e.PLAYER_DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('website_accounts','website_account_sessions')").all<{name:string}>();
   const present=new Set((tables.results||[]).map(row=>row.name));
   const missing=["website_accounts","website_account_sessions"].filter(name=>!present.has(name));
   if(missing.length)return error("Website account database setup is incomplete (missing "+missing.join(", ")+"). Check D1 migration 0005 on the production database.",503);
   if(method==="GET")return success({ready:true});
   if(Number(r.headers.get("Content-Length")||0)>4000)return error("Request too large",413);
   const payload=await parse(r),password=payload?.password;
   if(!passwordValid(password))return error(websitePasswordPolicy,400);
   await configureOwnerWebsiteAccount(e,password);
   return success({username:"Atexur",configured:true});
  }catch(cause){
   console.error("Owner website account setup failed",cause);
   const detail=cause instanceof Error?cause.message:"";
   if(/no such table|no such column|has no column|SQLITE_ERROR|D1_ERROR/i.test(detail))
    return error("The production D1 account schema rejected this operation. Confirm migration 0005 was applied to minecraft-player-data. No password was exposed.",503);
   return error("Unable to set Atexur website credentials. Check the latest minecraft-data-api Worker logs for the owner account setup failure.",503);
  }
 }
 const actor=await staffIdentity(r,e);
 if(!actor)return error("Unauthorized",401);
 if(path==="/api/admin/me"&&method==="GET")return success({authenticated:true,role:actor.operations?actor.role:"finance",username:actor.username,department:actor.department,position:actor.position,permissions:{manageStaff:actor.role==="owner",configureWebsiteOwner:actor.role==="owner"&&actor.id===null,viewRequests:actor.operations,viewPlayers:actor.operations&&canPlayers(actor.role),viewWebsiteAccounts:actor.operations&&canViewWebsiteAccounts(actor.role),viewCustos:actor.operations&&["owner","admin","moderator"].includes(actor.role),editPlayers:actor.operations&&canEditPlayers(actor.role),reviewAll:actor.operations&&actor.role!=="helper",treasury:actor.treasury}});
 if(path==="/api/admin/treasury"||path.startsWith("/api/admin/treasury/")){
  if(!actor.treasury)return error("Treasury access required",403);
  return await treasuryRoute(r,e.PLAYER_DB,path,method,actor);
 }
 if(!actor.operations)return error("Operations access required",403);
 if(path==="/api/admin/custos/import"){
  if(actor.role!=="owner"||actor.id!==null)return error("Owner access required",403);
  if(method!=="POST")return error("Method not allowed",405);
  if(r.headers.get("Origin")!==new URL(r.url).origin)return error("Same-origin request required",403);
  if(!e.TABULARIUM_DB)return error("Tabularium is not connected",503);
  const declared=Number(r.headers.get("Content-Length")||0);
  if(declared>120000)return error("Import batch too large",413);
  const raw=await r.text();
  if(raw.length>120000)return error("Import batch too large",413);
  let body:unknown;try{body=JSON.parse(raw)}catch{return error("Invalid JSON")}
  try{const result=await importCustos(e.TABULARIUM_DB,body,actor.username);return "error" in result?error(String(result.error)):success(result)}
  catch{return error("Import failed. Confirm the Custos schema is installed; retrying identical records is safe.",503)}
 }
 if(path==="/api/admin/staff"||path.startsWith("/api/admin/staff/"))return await staffAccountsRoute(r,e,path,method,actor);
 if(path.startsWith("/api/admin/requests")||path==="/api/admin/request-counts")return await staffRequestsRoute(r,e,path,method,actor);
 if(path==="/api/admin/website-accounts"){
  if(!canViewWebsiteAccounts(actor.role))return error("Website account access not permitted",403);
  if(method!=="GET")return error("Website account directory is read-only",405);
  const params=new URL(r.url).searchParams;
  const q=(params.get("search")||"").trim().slice(0,254);
  const filter=params.get("discord")||"";
  const page=Math.min(9999,Math.max(1,Number.parseInt(params.get("page")||"1",10)||1)),limit=50;
  const where=["(instr(lower(a.username),lower(?))>0 OR instr(lower(coalesce(a.email,'')),lower(?))>0 OR instr(lower(coalesce(a.discord_username,'')),lower(?))>0 OR instr(coalesce(a.discord_user_id,''),?)>0 OR cast(a.id as text)=?)"];
  if(filter==="linked")where.push("a.discord_user_id IS NOT NULL");
  else if(filter==="unlinked")where.push("a.discord_user_id IS NULL");
  const from=" FROM website_accounts a WHERE "+where.join(" AND ");
  try{
   const count=await e.PLAYER_DB.prepare("SELECT COUNT(*) AS total"+from).bind(q,q,q,q,q).first<{total:number}>();
   // Explicit allowlist: never select password hashes, salts, sessions or recovery tokens.
   const rows=await e.PLAYER_DB.prepare("SELECT a.id,a.username,a.email,a.discord_username,a.discord_user_id,a.discord_verified_at,a.created_at,a.updated_at,"+
    "(SELECT s.status FROM staff_requests s WHERE s.request_type='whitelist' AND (s.website_account_id=a.id OR (s.website_account_id IS NULL AND a.discord_user_id IS NOT NULL AND s.discord_user_id=a.discord_user_id)) ORDER BY CASE WHEN s.status <> 'denied' THEN 0 ELSE 1 END,s.id DESC LIMIT 1) AS application_status,"+
    "(SELECT COUNT(*) FROM player_fields f JOIN players p ON p.uuid=f.uuid WHERE f.field_key='integration.discord' AND CASE WHEN json_valid(f.value_json) THEN json_extract(f.value_json,'$.id') END=a.discord_user_id) AS minecraft_matches,"+
    "(SELECT p.username FROM player_fields f JOIN players p ON p.uuid=f.uuid WHERE f.field_key='integration.discord' AND CASE WHEN json_valid(f.value_json) THEN json_extract(f.value_json,'$.id') END=a.discord_user_id LIMIT 1) AS minecraft_username"+
    from+" ORDER BY a.created_at DESC,a.id DESC LIMIT ? OFFSET ?").bind(q,q,q,q,q,limit,(page-1)*limit).all();
   const accounts=(rows.results||[]).map(row=>({...row,minecraft_username:Number(row.minecraft_matches)===1?row.minecraft_username:null}));
   return success({accounts,total:count?.total||0,page,limit});
  }catch{return error("Website account directory unavailable. Confirm the account and whitelist migrations are installed.",503);}
 }
 if(!canPlayers(actor.role))return error("Player access not permitted",403);
 if(method!=="GET"&&!canEditPlayers(actor.role))return error("Player editing requires administrator role",403);
 const custosMatch=path.match(/^\/api\/admin\/players\/([a-f0-9-]+)\/custos$/i);
 if(custosMatch){
  if(!["owner","admin","moderator"].includes(actor.role))return error("Custos access not permitted",403);
  if(method!=="GET")return error("Custos profile is read-only",405);
  const id=custosMatch[1].toLowerCase();
  if(!validUuid(id))return error("Invalid UUID");
  const player=await e.PLAYER_DB.prepare("SELECT uuid,username FROM players WHERE uuid=?").bind(id).first<{uuid:string,username:string}>();
  if(!player)return error("Player not found",404);
  if(!e.TABULARIUM_DB)return error("Tabularium is not connected",503);
  const page=Math.min(1000,Math.max(1,Number.parseInt(new URL(r.url).searchParams.get("page")||"1",10)||1));
  try{return success(await playerCustos(e.TABULARIUM_DB,e.PLAYER_DB,player.uuid,player.username,page))}
  catch{return error("Custos data is unavailable. Confirm the Tabularium schema has been installed.",503)}
 }
 if(path==="/api/admin/players"&&method==="GET"){
  const params=new URL(r.url).searchParams;
  const q=(params.get("search")||"").trim().slice(0,64);
  const group=(params.get("group")||"").slice(0,64);
  const sort=params.get("sort")||"last_desc";
  const page=Math.min(9999,Math.max(1,Number.parseInt(params.get("page")||"1",10)||1));
  const limit=50,offset=(page-1)*limit;
  const groupColumn="CASE WHEN json_valid(f.value_json) THEN json_extract(f.value_json,'$') ELSE NULL END";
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
  const distinct=await e.PLAYER_DB.prepare("SELECT DISTINCT json_extract(value_json,'$') AS name FROM player_fields WHERE field_key='permissions.primary_group' AND json_valid(value_json) AND json_type(value_json)='text' ORDER BY name COLLATE NOCASE").all<{name:string}>();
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
  if(!await setName(e,id,name,actor.username))return error("Player not found",404);
  return success({player:await getPlayer(e,id)});
 }
 if(match[2]==="fields"){
  const key=decodeURIComponent(match[3]||"");if(!validKey(key))return error("Invalid field key");
  if(!await exists(e,id))return error("Player not found",404);
  if(key==="permissions.primary_group"||key.startsWith("integration."))return error("This field is managed by the Minecraft server",403);
  if(method==="PUT"){const d=await parse(r);if(!validValue(d))return error("Invalid or oversized field value");await setField(e,id,key,d!.value,actor.username);return success({player:await getPlayer(e,id)})}
  if(method==="DELETE"){await removeField(e,id,key,actor.username);return success({player:await getPlayer(e,id)})}
 }
 return error("Not found",404);
 })();
}
async function serverRoute(r:Request,e:Env,path:string,method:string){
 if(!gameServer(r,e))return error("Unauthorized",401);
 if(path==="/api/v1/server/plugin-inventory"&&method==="POST"){
  const raw=await r.text();
  if(raw.length>160000)return error("Inventory too large",413);
  let d:any;try{d=JSON.parse(raw)}catch{return error("Invalid JSON")}
  const text=(v:unknown,max:number):v is string=>typeof v==="string"&&v.trim().length>0&&v.length<=max&&!/[\x00-\x1f\x7f]/.test(v);
  if(!d||!text(d.minecraft,80)||!text(d.paper,200)||!Array.isArray(d.plugins)||d.plugins.length>300)return error("Invalid inventory");
  const names=new Set<string>(),plugins=[];
  for(const p of d.plugins){
   if(!p||!text(p.name,80)||!text(p.version,120)||typeof p.enabled!=="boolean"||!Array.isArray(p.dependencies)||p.dependencies.length>100||p.dependencies.some((v:unknown)=>!text(v,80))||names.has(p.name.toLowerCase()))return error("Invalid plugin inventory entry");
   names.add(p.name.toLowerCase());plugins.push({name:p.name,version:p.version,enabled:p.enabled,dependencies:p.dependencies});
  }
  const receivedAt=now();
  await e.PLAYER_DB.prepare("INSERT INTO server_plugin_inventory(id,received_at,minecraft,paper,plugins_json) VALUES(1,?,?,?,?) ON CONFLICT(id) DO UPDATE SET received_at=excluded.received_at,minecraft=excluded.minecraft,paper=excluded.paper,plugins_json=excluded.plugins_json").bind(receivedAt,d.minecraft,d.paper,JSON.stringify(plugins)).run();
  return success({receivedAt,pluginCount:plugins.length});
 }
 if(path==="/api/v1/server/players"&&method==="GET"){
  const params=new URL(r.url).searchParams;
  const q=(params.get("search")||"").trim().slice(0,64);
  const group=(params.get("group")||"").slice(0,64);
  const sort=params.get("sort")||"last_desc";
  const page=Math.min(9999,Math.max(1,Number.parseInt(params.get("page")||"1",10)||1));
  const limit=28,offset=(page-1)*limit;
  const groupColumn="CASE WHEN json_valid(f.value_json) THEN json_extract(f.value_json,'$') ELSE NULL END";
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
  const distinct=await e.PLAYER_DB.prepare("SELECT DISTINCT json_extract(value_json,'$') AS name FROM player_fields WHERE field_key='permissions.primary_group' AND json_valid(value_json) AND json_type(value_json)='text' ORDER BY name COLLATE NOCASE").all<{name:string}>();
  return success({players:players.results||[],total:count?.total||0,groups:(distinct.results||[]).map(row=>row.name),page,limit});
 }
 const historyMatch=path.match(/^\/api\/v1\/server\/players\/([^/]+)\/history$/);
 if(historyMatch&&method==="GET"){
  const id=historyMatch[1].toLowerCase();
  if(!validUuid(id))return error("Invalid UUID");
  if(!await exists(e,id))return error("Player not found",404);
  const history=await e.PLAYER_DB.prepare("SELECT actor,action,field_key,created_at FROM audit_log WHERE uuid=? ORDER BY id DESC LIMIT 30").bind(id).all();
  return success({history:history.results||[]});
 }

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
export default {async scheduled(_event:ScheduledController,env:Env,ctx:ExecutionContext){ctx.waitUntil(drainNotifications(env).catch(()=>console.error("Notification outbox processing failed")));ctx.waitUntil(syncPatreonMemberships(env).catch(()=>console.error("Patreon membership synchronization failed")));},async fetch(request:Request,env:Env,ctx:ExecutionContext):Promise<Response>{
 try{
  const url=new URL(request.url),path=url.pathname,method=request.method.toUpperCase();
  if(path.startsWith("/api/")){
   if(method==="OPTIONS"&&path.startsWith("/api/public/"))return new Response(null,{status:204,headers:publicCors(request)});
   if(!["GET","POST","PUT","PATCH","DELETE"].includes(method))return error("Method not allowed",405);
   if(!path.startsWith("/api/public/")&&!csrfSafe(request))return error("Origin not allowed",403);
   if(path==="/api/v1/curator/inventory"&&method==="GET"){
    if(!env.CURATOR_READ_TOKEN||env.CURATOR_READ_TOKEN===env.GAME_SERVER_TOKEN||!compare(request.headers.get("Authorization")||"","Bearer "+env.CURATOR_READ_TOKEN))return error("Unauthorized",401);
    const row=await env.PLAYER_DB.prepare("SELECT received_at,minecraft,paper,plugins_json FROM server_plugin_inventory WHERE id=1").first<{received_at:string; minecraft:string;paper:string;plugins_json:string}>();
    if(!row)return error("No inventory received",404);
    return success({receivedAt:row.received_at,minecraft:row.minecraft,paper:row.paper,plugins:JSON.parse(row.plugins_json)});
   }
   if(path==="/api/health"&&method==="GET")return success({service:"minecraft-data-api"});
   if(path==="/api/public/sponsorships"&&method==="GET")return withPublicCors(await publicSponsorships(env.PLAYER_DB),request);
   if(path.startsWith("/api/public/account/"))return withPublicCors(await accountRoute(request,env,path,method,ctx),request);
   if(path.startsWith("/api/public/patreon/"))return withPublicCors(await patreonPublicRoute(request,env,path,method),request);
   if(path.startsWith("/api/public/discord/"))return withPublicCors(await discordPublicRoute(request,env,path,method),request);
   if(path.startsWith("/api/public/"))return withPublicCors(await publicRoute(request,env,path,method),request);
   if(path.startsWith("/api/admin/"))return await authRoute(request,env,path,method);
   if(path.startsWith("/api/v1/server/"))return await serverRoute(request,env,path,method);
   return error("Not found",404);
  }
  return env.ASSETS.fetch(request);
 }catch(e){console.error("API request failed",e);return error("Internal server error",500)}
}};
