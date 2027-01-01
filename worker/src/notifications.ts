import {mailReady,sendMail,type MailEnv} from "./mail";
export interface NotificationEnv extends MailEnv {PLAYER_DB:D1Database; ACCOUNT_NOTIFICATIONS_ENABLED?:string}
const root="https://romecraft2.com";
const copy:Record<string,{subject:string,title:string,body:string}>={
 application_under_review:{subject:"Your RomeCraft II application is under review",title:"Application under review",body:"Your whitelist application is with our staff. You can follow its progress in My account. There is no need to submit another application."},
 whitelisted:{subject:"Welcome to RomeCraft II",title:"Welcome to RomeCraft II",body:"Salve! Your whitelist application has been accepted and the Whitelisted Discord role has been granted. Explore our factions, learn about the world in the Bibliotheca, and follow the How to Join guide for Minecraft linking and current access instructions. Discord remains the official source for opening dates."},
 application_denied:{subject:"Your RomeCraft II application has been updated",title:"Application not accepted",body:"Our staff have reviewed your whitelist application. Sign in to My account to see any feedback and your options for applying again."},
 application_closed:{subject:"Your RomeCraft II application has been closed",title:"Application closed",body:"Your whitelist application is now closed. Visit My account or Contact support if you need assistance."}
};
type Job={id:number;account_id:number;request_id:number;event:string;created_at:string;attempts:number};
function template(to:string,event:string,returning:boolean){
 const c=event==="whitelisted"&&returning?{subject:"Your RomeCraft II whitelist is approved",title:"Whitelist approved",body:"Your whitelist application has been accepted and the Whitelisted Discord role has been granted. Visit My account and the How to Join guide for current access instructions."}:copy[event];
 const links=event==="whitelisted"?'<p><a href="'+root+'/join">How to Join</a> · <a href="'+root+'/factions">Factions</a> · <a href="'+root+'/bibliotheca">Bibliotheca</a></p>':"";
 const html='<!doctype html><html lang="en"><body style="margin:0;background:#f3eadb;color:#34241e;font-family:Arial,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fffaf0;border:1px solid #c8a36a"><tr><td align="center" style="background:#692c2b;color:#f4d399;padding:28px 16px;border-bottom:4px solid #c99b50"><div style="font-family:Georgia,serif;font-size:26px;font-weight:bold">ROMECRAFT II</div><div style="font-size:12px;letter-spacing:2px;margin-top:8px">PORTA · ACCOUNT STATUS</div></td></tr><tr><td style="padding:30px 24px;font-size:16px;line-height:1.6"><h1 style="font-family:Georgia,serif;color:#692c2b">'+c.title+'</h1><p>'+c.body+'</p><p><a href="'+root+'/settings" style="display:inline-block;background:#692c2b;color:#fff4dc;padding:13px 22px;text-decoration:none;font-weight:bold">My account</a></p>'+links+'</td></tr><tr><td style="padding:20px 24px;border-top:1px solid #c8a36a;font-size:13px">RomeCraft II · Essential account notification<br><a href="'+root+'/support">Contact support</a></td></tr></table></td></tr></table></body></html>';
 return {to,subject:c.subject,text:c.body+"\n\nMy account: "+root+"/settings"+(event==="whitelisted"?"\nHow to Join: "+root+"/join\nFactions: "+root+"/factions\nBibliotheca: "+root+"/bibliotheca":"")+"\nSupport: "+root+"/support",html};
}
export async function drainNotifications(e:NotificationEnv){
 if(e.ACCOUNT_NOTIFICATIONS_ENABLED!=="true"||!mailReady(e))return;
 const db=e.PLAYER_DB;
 // Do not send obsolete mail after a prolonged outage or retry outside Resend's idempotency window.
 await db.prepare("UPDATE website_notification_outbox SET state='skipped' WHERE state IN ('pending','sending') AND julianday(created_at)<julianday('now','-20 hours')").run();
 const rows=await db.prepare("SELECT id,account_id,request_id,event,created_at,attempts FROM website_notification_outbox WHERE (state='pending' OR (state='sending' AND julianday(claimed_at)<julianday('now','-10 minutes'))) AND attempts<4 ORDER BY id LIMIT 10").all<Job>();
 for(const j of rows.results||[]){
  const claim=await db.prepare("UPDATE website_notification_outbox SET state='sending',attempts=attempts+1,claimed_at=strftime('%Y-%m-%dT%H:%M:%fZ','now') WHERE id=? AND (state='pending' OR (state='sending' AND julianday(claimed_at)<julianday('now','-10 minutes'))) AND attempts<4").bind(j.id).run();
  if(!claim.meta.changes)continue;
  const finish=(state:string)=>db.prepare("UPDATE website_notification_outbox SET state=?,sent_at=CASE WHEN ?='sent' THEN strftime('%Y-%m-%dT%H:%M:%fZ','now') ELSE sent_at END WHERE id=?").bind(state,state,j.id).run();
  try{
   const a=await db.prepare("SELECT a.email,r.status,r.discord_role_status FROM website_accounts a JOIN staff_requests r ON r.id=? AND (r.website_account_id=a.id OR (r.website_account_id IS NULL AND r.discord_user_id=a.discord_user_id)) WHERE a.id=? AND NOT EXISTS(SELECT 1 FROM staff_requests newer WHERE newer.request_type='whitelist' AND newer.id>r.id AND (newer.website_account_id=a.id OR (newer.website_account_id IS NULL AND newer.discord_user_id=a.discord_user_id)))").bind(j.request_id,j.account_id).first<{email:string|null;status:string;discord_role_status:string|null}>();
   const expected=j.event==="application_under_review"?["pending","in_review"]:j.event==="whitelisted"?["approved"]:j.event==="application_denied"?["denied"]:["closed"];
   if(!a?.email||!expected.includes(a.status)||(j.event==="whitelisted"&&a.discord_role_status!=="granted")){await finish("skipped");continue;}
   const prior=j.event==="whitelisted"&&!!await db.prepare("SELECT id FROM website_notification_outbox WHERE account_id=? AND event='whitelisted' AND state='sent' AND id<>? LIMIT 1").bind(j.account_id,j.id).first();
   const result=await sendMail(e,template(a.email,j.event,prior),"rc-notification-"+j.id);
   if(result.ok)await finish("sent");else await finish((result.status===429||result.status>=500)&&j.attempts<3?"pending":"failed");
  }catch{await finish(j.attempts<3?"pending":"failed");}
 }
}
