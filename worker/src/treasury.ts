// USD invoice obligations and fundraising planning, not a payment processor.
type Actor={username:string;id:number|null;treasury:boolean};
const json=(data:Record<string,unknown>,status=200)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store","X-Content-Type-Options":"nosniff"}});
const fail=(error:string,status=400)=>json({ok:false,error},status);
const ok=(data:Record<string,unknown>={})=>json({ok:true,...data});
const str=(v:unknown,n:number)=>typeof v==="string"&&v.trim().length>0&&v.trim().length<=n?v.trim():null;
const cents=(v:unknown):v is number=>typeof v==="number"&&Number.isSafeInteger(v)&&v>0&&v<=100000000;
const date=(v:unknown):v is string=>typeof v==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const id=(v:unknown):v is string=>typeof v==="string"&&/^[a-f0-9-]{36}$/.test(v);
export async function publicSponsorships(db:D1Database){
 try{
  const rows=await db.prepare("SELECT id,title,category,description,outcome,target_cents,status FROM treasury_campaigns WHERE status IN ('published','completed') ORDER BY created_at DESC LIMIT 100").all();
  return ok({campaigns:rows.results||[],paymentsEnabled:false});
 }catch{return fail("Sponsorship information temporarily unavailable",503)}
}
export async function treasuryRoute(r:Request,db:D1Database,path:string,method:string,a:Actor):Promise<Response>{
 if(!a.treasury)return fail("Treasury access required",403);
 if(method!=="GET"&&r.headers.get("Origin")!==new URL(r.url).origin)return fail("Same-origin request required",403);
 try{
  if(path==="/api/admin/treasury"&&method==="GET"){
   const [expenses,campaigns,allocations,audit,totals]=await db.batch([
    db.prepare("SELECT e.*,COALESCE((SELECT SUM(amount_cents) FROM treasury_allocations WHERE expense_id=e.id),0) AS allocated_cents FROM treasury_expenses e ORDER BY due_date DESC LIMIT 200"),
    db.prepare("SELECT c.*,COALESCE((SELECT SUM(amount_cents) FROM treasury_allocations WHERE campaign_id=c.id),0) AS allocated_cents FROM treasury_campaigns c ORDER BY created_at DESC LIMIT 200"),
    db.prepare("SELECT * FROM treasury_allocations ORDER BY created_at DESC LIMIT 500"),
    db.prepare("SELECT * FROM treasury_audit ORDER BY id DESC LIMIT 50"),
    db.prepare("SELECT COALESCE(SUM(amount_cents),0) AS invoice_cents FROM treasury_expenses")
   ]);
   return ok({expenses:expenses.results,campaigns:campaigns.results,allocations:allocations.results,audit:audit.results,totals:totals.results[0]});
  }
  if(method!=="POST")return fail("Not found",404);
  if(Number(r.headers.get("Content-Length")||0)>12000)return fail("Request too large",413);
  const reader=r.body?.getReader();if(!reader)return fail("Missing request body");
  const decoder=new TextDecoder();let raw="",size=0;
  while(true){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>12000){await reader.cancel();return fail("Request too large",413)}raw+=decoder.decode(part.value,{stream:true});}
  raw+=decoder.decode();let d:any;try{d=JSON.parse(raw)}catch{return fail("Invalid JSON")}
  if(!d||typeof d!=="object"||Array.isArray(d))return fail("Invalid request");
  const actor=a.id===null?"Owner":a.username+" (#"+a.id+")";
  if(path==="/api/admin/treasury/expenses"){
   const vendor=str(d.vendor,120),reference=str(d.reference,100),description=str(d.description,1500),category=str(d.category,80);
   if(!vendor||!reference||!description||!category||!cents(d.amount_cents)||!date(d.due_date)||typeof d.recurring_monthly!=="boolean")return fail("Invalid invoice fields");
   const ps=d.period_start||null,pe=d.period_end||null;
   if((ps!==null&&!date(ps))||(pe!==null&&!date(pe))||(ps&&pe&&ps>pe))return fail("Invalid billing period");
   await db.prepare("INSERT INTO treasury_expenses(id,vendor,reference,description,category,amount_cents,due_date,period_start,period_end,recurring_monthly,actor) VALUES(?,?,?,?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),vendor,reference,description,category,d.amount_cents,d.due_date,ps,pe,d.recurring_monthly?1:0,actor).run();
   return ok({created:true});
  }
  if(path==="/api/admin/treasury/campaigns"){
   const title=str(d.title,120),category=str(d.category,80),description=str(d.description,2000),outcome=str(d.outcome,1000);
   if(!title||!category||!description||!outcome||!cents(d.target_cents))return fail("Invalid campaign fields");
   await db.prepare("INSERT INTO treasury_campaigns(id,title,category,description,outcome,target_cents,actor) VALUES(?,?,?,?,?,?,?)").bind(crypto.randomUUID(),title,category,description,outcome,d.target_cents,actor).run();
   return ok({created:true});
  }
  if(path==="/api/admin/treasury/allocations"){
   if(!id(d.expense_id)||!id(d.campaign_id)||!cents(d.amount_cents))return fail("Invalid allocation");
   await db.prepare("INSERT INTO treasury_allocations(id,expense_id,campaign_id,amount_cents,actor) VALUES(?,?,?,?,?)").bind(crypto.randomUUID(),d.expense_id,d.campaign_id,d.amount_cents,actor).run();
   return ok({created:true});
  }
  if(path==="/api/admin/treasury/campaign-status"){
   if(!id(d.id)||!["published","paused","completed","archived"].includes(d.status))return fail("Invalid status");
   const from:Record<string,string[]>={published:["draft","paused"],paused:["published"],completed:["published","paused"],archived:["draft","paused","completed"]};
   const allowed=from[d.status];
   const result=await db.prepare("UPDATE treasury_campaigns SET status=?,actor=? WHERE id=? AND status IN ("+allowed.map(()=>"?").join(",")+") AND (?<>'published' OR EXISTS(SELECT 1 FROM treasury_allocations WHERE campaign_id=treasury_campaigns.id))").bind(d.status,actor,d.id,...allowed,d.status).run();
   return result.meta.changes?ok({updated:true}):fail("Invalid transition or no documented expense allocation",409);
  }
  return fail("Not found",404);
 }catch(e){
  const message=e instanceof Error?e.message:"";
  if(/UNIQUE constraint|constraint failed|Expense overallocated|Campaign target exceeded|Expense or draft campaign/i.test(message))return fail("Duplicate record or allocation exceeds the available amount; refresh and review.",409);
  return fail("Treasury unavailable. Verify migration 0014 and review Worker logs.",503);
 }
}
