import {currentAccount} from "./accounts";
interface PatreonEnv {PLAYER_DB:D1Database;GAME_SERVER_TOKEN:string;PATREON_CLIENT_ID?:string;PATREON_CLIENT_SECRET?:string;PATREON_CAMPAIGN_ID?:string;PATREON_VERIFICATION_ENABLED?:string;PATREON_CREATOR_ACCESS_TOKEN?:string}
const website="https://romecraft2.com",redirect="https://api.romecraft2.com/api/public/patreon/callback",cookieName="rc_patreon_state";
const ready=(e:PatreonEnv)=>e.PATREON_VERIFICATION_ENABLED==="true"&&!!(e.PATREON_CLIENT_ID&&e.PATREON_CLIENT_SECRET&&e.PATREON_CAMPAIGN_ID&&e.PATREON_CREATOR_ACCESS_TOKEN);
const json=(data:object,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json","cache-control":"no-store"}});
const hex=(b:ArrayBuffer|Uint8Array)=>Array.from(new Uint8Array(b instanceof Uint8Array?b.buffer:b),n=>n.toString(16).padStart(2,"0")).join("");
const digest=async(s:string)=>hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s)));
const cookie=(value:string,age:number)=>cookieName+"="+value+"; Path=/api/public/patreon/; Max-Age="+age+"; HttpOnly; Secure; SameSite=Lax";
const finish=(status:string)=>new Response(null,{status:303,headers:{location:website+"/settings?patreon="+status,"set-cookie":cookie("",0),"cache-control":"no-store","referrer-policy":"no-referrer"}});
type Ref={id:string;type:string};
type Resource={id:string;type:string;attributes?:Record<string,unknown>;relationships?:{user?:{data?:Ref|null};campaign?:{data?:Ref|null};currently_entitled_tiers?:{data?:Ref[]}}};
type Snapshot={memberId:string|null;paid:boolean;tiers:{id:string;title:string|null}[];lifetime:number|null;since:string|null;status:string};
type LinkRow={paid_verified:number;verified_at:string;membership_status:string;tier_json:string;synced_at:string|null};
const unknownMembership=():Snapshot=>({memberId:null,paid:false,tiers:[],lifetime:null,since:null,status:"unconfirmed"});
const fresh=(at:string|null)=>!!at&&Number.isFinite(Date.parse(at))&&Date.parse(at)<=Date.now()&&Date.now()-Date.parse(at)<=60*60*1000;
const textDate=(v:unknown)=>typeof v==="string"&&Number.isFinite(Date.parse(v))?new Date(v).toISOString():null;
// Use the creator's campaign endpoint rather than requesting patrons' other memberships,
// email addresses or payment credentials. Never store the patron's OAuth token.
async function campaignMembers(e:PatreonEnv):Promise<Map<string,Snapshot>>{
 const endpoint=new URL("https://www.patreon.com/api/oauth2/v2/campaigns/"+encodeURIComponent(e.PATREON_CAMPAIGN_ID!)+"/members");
 endpoint.search=new URLSearchParams({include:"user,currently_entitled_tiers","fields[member]":"patron_status,last_charge_status,currently_entitled_amount_cents,is_free_trial,is_gifted,campaign_lifetime_support_cents,pledge_relationship_start","fields[tier]":"title","page[count]":"1000"}).toString();
 let next:URL|null=endpoint;
 const result=new Map<string,Snapshot>(),seen=new Set<string>();
 for(let page=0;next&&page<10;page++){
  if(next.origin!==endpoint.origin||next.pathname!==endpoint.pathname||seen.has(next.href))throw Error("Invalid Patreon pagination");
  seen.add(next.href);
  const response=await fetch(next,{headers:{Authorization:"Bearer "+e.PATREON_CREATOR_ACCESS_TOKEN!},redirect:"error"});
  if(!response.ok)throw Error("Patreon membership lookup failed");
  const data=await response.json() as {data?:Resource[];included?:Resource[];links?:{next?:string|null};meta?:{pagination?:{cursors?:{next?:string|null}}}};
  if(!Array.isArray(data.data))throw Error("Invalid Patreon membership response");
  const titles=new Map((data.included||[]).filter(x=>x.type==="tier").map(x=>[x.id,typeof x.attributes?.title==="string"?x.attributes.title.slice(0,100):null]));
  for(const m of data.data){
   if(m.type!=="member"||typeof m.id!=="string")throw Error("Invalid Patreon member");
   const user=m.relationships?.user?.data;
   if(!user||user.type!=="user"||!user.id)continue; // Respect hidden identities; never infer links.
   if(result.has(user.id))throw Error("Ambiguous Patreon identity");
   const a=m.attributes||{};
   const tierRefs=m.relationships?.currently_entitled_tiers?.data;
   const tiers=Array.isArray(tierRefs)?tierRefs.filter(t=>t.type==="tier"&&typeof t.id==="string").map(t=>({id:t.id,title:titles.get(t.id)??null})):[];
   const paid=a.patron_status==="active_patron"&&a.last_charge_status==="Paid"&&typeof a.currently_entitled_amount_cents==="number"&&a.currently_entitled_amount_cents>0&&a.is_free_trial===false&&a.is_gifted===false&&tiers.length>0;
   const lifetime=typeof a.campaign_lifetime_support_cents==="number"&&Number.isSafeInteger(a.campaign_lifetime_support_cents)&&a.campaign_lifetime_support_cents>=0?a.campaign_lifetime_support_cents:null;
   const status=paid?"paid":a.patron_status==="declined_patron"?"declined":a.patron_status==="former_patron"?"former":a.is_free_trial===true?"trial":a.is_gifted===true?"gifted":a.patron_status==="active_patron"?"unconfirmed":"free_or_inactive";
   result.set(user.id,{memberId:m.id,paid,tiers:paid?tiers:[],lifetime,since:textDate(a.pledge_relationship_start),status});
  }
  const cursor=data.meta?.pagination?.cursors?.next;
  if(data.links?.next)next=new URL(data.links.next,endpoint);
  else if(cursor){next=new URL(endpoint);next.searchParams.set("page[cursor]",cursor);}
  else next=null;
 }
 if(next)throw Error("Patreon membership pagination incomplete");
 return result;
}
function snapshotValues(s:Snapshot,at:string){return [s.paid?1:0,at,s.memberId,JSON.stringify(s.tiers),s.lifetime,s.since,s.status,at];}
const snapshotSet="paid_verified=?,verified_at=?,member_id=?,tier_json=?,lifetime_support_cents=?,supporting_since=?,membership_status=?,synced_at=?";
export async function syncPatreonMemberships(e:PatreonEnv){
 if(!ready(e))return;
 const links=await e.PLAYER_DB.prepare("SELECT account_id,patreon_user_id FROM website_patreon_links").all<{account_id:number;patreon_user_id:string}>();
 if(!links.results?.length)return;
 const at=new Date().toISOString(),members=await campaignMembers(e);
 // Only write after all pages have been read successfully; never interpret an outage as cancellation.
 for(let i=0;i<links.results.length;i+=40){
  const statements=links.results.slice(i,i+40).map(link=>e.PLAYER_DB.prepare("UPDATE website_patreon_links SET "+snapshotSet+" WHERE account_id=? AND patreon_user_id=? AND (synced_at IS NULL OR synced_at<=?)").bind(...snapshotValues(members.get(link.patreon_user_id)??unknownMembership(),at),link.account_id,link.patreon_user_id,at));
  await e.PLAYER_DB.batch(statements);
 }
}
export async function patreonPublicRoute(r:Request,e:PatreonEnv,path:string,method:string):Promise<Response>{
 const account=await currentAccount(r,e);
 if(!account)return json({ok:false,error:"Sign in to RomeCraft II first."},401);
 if(path==="/api/public/patreon/me"&&method==="GET"){
  if(!ready(e))return json({ok:true,configured:false,connected:false});
  const link=await e.PLAYER_DB.prepare("SELECT paid_verified,verified_at,membership_status,tier_json,synced_at FROM website_patreon_links WHERE account_id=?").bind(account.id).first<LinkRow>();
  const isFresh=fresh(link?.synced_at??null);
  return json({ok:true,configured:true,connected:!!link,paidVerified:isFresh&&link?.paid_verified===1,verifiedAt:link?.synced_at??null,membershipStatus:!link?"unlinked":!isFresh?"stale":link.membership_status,tiers:isFresh&&link?.paid_verified===1?JSON.parse(link.tier_json):[]});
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
   const identity=await fetch("https://www.patreon.com/api/oauth2/v2/identity",{headers:{Authorization:"Bearer "+token.access_token},redirect:"error"});
   if(!identity.ok)return finish("unavailable");
   const payload=await identity.json() as {data?:Resource};
   if(payload.data?.type!=="user"||!payload.data.id)return finish("unavailable");
   const userId=payload.data.id;
   const existing=await e.PLAYER_DB.prepare("SELECT patreon_user_id FROM website_patreon_links WHERE account_id=?").bind(account.id).first<{patreon_user_id:string}>();
   if(existing&&existing.patreon_user_id!==userId)return finish("conflict");
   const at=new Date().toISOString(),members=await campaignMembers(e),s=members.get(userId)??unknownMembership();
   try{
    const result=await e.PLAYER_DB.prepare("INSERT INTO website_patreon_links(account_id,patreon_user_id,paid_verified,verified_at,member_id,tier_json,lifetime_support_cents,supporting_since,membership_status,synced_at) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(account_id) DO UPDATE SET "+snapshotSet+" WHERE website_patreon_links.patreon_user_id=excluded.patreon_user_id AND (website_patreon_links.synced_at IS NULL OR website_patreon_links.synced_at<=excluded.synced_at)").bind(account.id,userId,...snapshotValues(s,at),...snapshotValues(s,at)).run();
    if(result.meta.changes!==1){
     const current=await e.PLAYER_DB.prepare("SELECT patreon_user_id,paid_verified FROM website_patreon_links WHERE account_id=?").bind(account.id).first<{patreon_user_id:string;paid_verified:number}>();
     if(current?.patreon_user_id!==userId)return finish("conflict");
     return finish(current.paid_verified===1?"verified":"linked");
    }
   }catch{return finish("conflict")}
   return finish(s.paid?"verified":"linked");
  }catch{return finish("unavailable")}
 }
 return json({ok:false,error:"Not found"},404);
}
