import {currentAccount} from "./accounts";
interface PatreonEnv {PLAYER_DB:D1Database;GAME_SERVER_TOKEN:string;PATREON_CLIENT_ID?:string;PATREON_CLIENT_SECRET?:string;PATREON_CAMPAIGN_ID?:string;PATREON_VERIFICATION_ENABLED?:string}
const website="https://romecraft2.com",redirect="https://api.romecraft2.com/api/public/patreon/callback",cookieName="rc_patreon_state";
const ready=(e:PatreonEnv)=>e.PATREON_VERIFICATION_ENABLED==="true"&&!!(e.PATREON_CLIENT_ID&&e.PATREON_CLIENT_SECRET&&e.PATREON_CAMPAIGN_ID);
const json=(data:object,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json","cache-control":"no-store"}});
const hex=(b:ArrayBuffer|Uint8Array)=>Array.from(new Uint8Array(b instanceof Uint8Array?b.buffer:b),n=>n.toString(16).padStart(2,"0")).join("");
const digest=async(s:string)=>hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));
const cookie=(value:string,age:number)=>cookieName+"="+value+"; Path=/api/public/patreon/; Max-Age="+age+"; HttpOnly; Secure; SameSite=Lax";
const finish=(status:string)=>new Response(null,{status:303,headers:{location:website+"/settings?patreon="+status,"set-cookie":cookie("",0),"cache-control":"no-store","referrer-policy":"no-referrer"}});
type Resource={id:string;type:string;attributes?:Record<string,unknown>;relationships?:{campaign?:{data?:{id:string;type:string}}}};
export async function patreonPublicRoute(r:Request,e:PatreonEnv,path:string,method:string):Promise<Response>{
 const account=await currentAccount(r,e);
 if(!account)return json({ok:false,error:"Sign in to RomeCraft II first."},401);
 if(path==="/api/public/patreon/me"&&method==="GET"){
  if(!ready(e))return json({ok:true,configured:false,connected:false});
  const link=await e.PLAYER_DB.prepare("SELECT paid_verified,verified_at FROM website_patreon_links WHERE account_id=?").bind(account.id).first<{paid_verified:number;verified_at:string}>();
  return json({ok:true,configured:true,connected:!!link,paidVerified:link?.paid_verified===1,verifiedAt:link?.verified_at??null});
 }
 if(!ready(e))return json({ok:false,error:"Patreon verification is not available yet."},503);
 if(path==="/api/public/patreon/start"&&method==="GET"){
  const state=hex(crypto.getRandomValues(new Uint8Array(32))),hash=await digest(state);
  await e.PLAYER_DB.batch([e.PLAYER_DB.prepare("DELETE FROM website_patreon_states WHERE expires_at<=? OR account_id=?").bind(Date.now(),account.id),e.PLAYER_DB.prepare("INSERT INTO website_patreon_states(state_hash,account_id,expires_at) VALUES(?,?,?)").bind(hash,account.id,Date.now()+600000)]);
  const url=new URL("https://www.patreon.com/oauth2/authorize");
  url.search=new URLSearchParams({response_type:"code",client_id:e.PATREON_CLIENT_ID!,redirect_uri:redirect,scope:"identity",state}).toString();
  return new Response(null,{status:302,headers:{location:url.toString(),"set-cookie":cookie(state,600),"cache-control":"no-store","referrer-policy":"no-referrer"}});
 }
 if(path==="/api/public/patreon/callback"&&method==="GET"){
  const url=new URL(r.url),state=url.searchParams.get("state")||"",code=url.searchParams.get("code")||"";
  const expected=(r.headers.get("Cookie")||"").match(/(?:^|;\s*)rc_patreon_state=([a-f0-9]{64})(?:;|$)/)?.[1];
  if(!expected||state!==expected||!code||url.searchParams.has("error"))return finish("cancelled");
  const consumed=await e.PLAYER_DB.prepare("DELETE FROM website_patreon_states WHERE state_hash=? AND account_id=? AND expires_at>?").bind(await digest(state),account.id,Date.now()).run();
  if(consumed.meta.changes!==1)return finish("expired");
  try{
   const exchange=await fetch("https://www.patreon.com/api/oauth2/token",{method:"POST",headers:{"content-type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"authorization_code",code,client_id:e.PATREON_CLIENT_ID!,client_secret:e.PATREON_CLIENT_SECRET!,redirect_uri:redirect})});
   if(!exchange.ok)return finish("unavailable");
   const token=await exchange.json() as {access_token?:string};
   if(!token.access_token)return finish("unavailable");
   const identity=new URL("https://www.patreon.com/api/oauth2/v2/identity");
   identity.search=new URLSearchParams({include:"memberships.campaign","fields[member]":"patron_status,last_charge_status,currently_entitled_amount_cents,is_free_trial,is_gifted"}).toString();
   const response=await fetch(identity,{headers:{Authorization:"Bearer "+token.access_token}});
   if(!response.ok)return finish("unavailable");
   const payload=await response.json() as {data?:Resource;included?:Resource[]};
   if(payload.data?.type!=="user"||!payload.data.id)return finish("unavailable");
   const member=payload.included?.find(x=>x.type==="member"&&x.relationships?.campaign?.data?.id===e.PATREON_CAMPAIGN_ID);
   const a=member?.attributes;
   const paid=a?.patron_status==="active_patron"&&a.last_charge_status==="Paid"&&typeof a.currently_entitled_amount_cents==="number"&&a.currently_entitled_amount_cents>0&&a.is_free_trial===false&&a.is_gifted===false;
   const existing=await e.PLAYER_DB.prepare("SELECT patreon_user_id FROM website_patreon_links WHERE account_id=?").bind(account.id).first<{patreon_user_id:string}>();
   if(existing&&existing.patreon_user_id!==payload.data.id)return finish("conflict");
   try{await e.PLAYER_DB.prepare("INSERT INTO website_patreon_links(account_id,patreon_user_id,paid_verified,verified_at) VALUES(?,?,?,?) ON CONFLICT(account_id) DO UPDATE SET paid_verified=excluded.paid_verified,verified_at=excluded.verified_at WHERE website_patreon_links.patreon_user_id=excluded.patreon_user_id").bind(account.id,payload.data.id,paid?1:0,new Date().toISOString()).run();}catch{return finish("conflict")}
   return finish(paid?"verified":"linked");
  }catch{return finish("unavailable")}
 }
 return json({ok:false,error:"Not found"},404);
}
