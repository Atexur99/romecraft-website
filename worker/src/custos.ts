// Staff-only, read-only Custos data. Caller must enforce staff authorization.
export async function playerCustos(db:D1Database, playerDb:D1Database, uuid:string, username:string, page:number){
 const limit=25, offset=(page-1)*limit;
 const vwhere="resolved_uuid=?";
 const [summary,punishments,cases,violations,punishmentRows,caseRows,candidates,link,imports]=await Promise.all([
  db.prepare("SELECT COUNT(*) AS total, COALESCE(SUM(network_context='connection_or_server_review'),0) AS network_review, COALESCE(SUM(network_context='unknown'),0) AS unknown_network FROM custos_violation_review WHERE "+vwhere).bind(uuid).first(),
  db.prepare("SELECT COUNT(*) AS total FROM custos_punishments WHERE player_uuid=?").bind(uuid).first(),
  db.prepare("SELECT COUNT(*) AS total, COALESCE(SUM(status='closed' AND outcome='confirmed'),0) AS confirmed, COALESCE(SUM(status='closed' AND outcome='false_positive'),0) AS false_positive, COALESCE(SUM(status!='closed'),0) AS open FROM custos_cases WHERE player_uuid=?").bind(uuid).first(),
  db.prepare("SELECT id,occurred_at,time_basis,check_name,check_type,violation_level,ping_ms,tps,network_context FROM custos_violation_review WHERE "+vwhere+" ORDER BY occurred_at DESC,id DESC LIMIT ? OFFSET ?").bind(uuid,limit,offset).all(),
  db.prepare("SELECT id,occurred_at,time_basis,check_name,check_type,action,ping_ms,tps FROM custos_punishments WHERE player_uuid=? ORDER BY occurred_at DESC,id DESC LIMIT ? OFFSET ?").bind(uuid,limit,offset).all(),
  db.prepare("SELECT id,status,outcome,opened_at,closed_at FROM custos_cases WHERE player_uuid=? ORDER BY opened_at DESC,id DESC LIMIT ? OFFSET ?").bind(uuid,limit,offset).all(),
  db.prepare("SELECT COUNT(*) AS total FROM custos_violation_review WHERE resolved_uuid IS NULL AND player_name=? COLLATE NOCASE").bind(username).first(),
  db.prepare("SELECT website_account_id,discord_user_id,verified_at FROM custos_identity_links WHERE player_uuid=? AND revoked_at IS NULL").bind(uuid).first<{website_account_id:number,discord_user_id:string|null,verified_at:string}>(),
  db.prepare("SELECT COUNT(*) AS total, COALESCE(SUM(expected_violations),0) AS expected_violations, COALESCE(SUM(expected_punishments),0) AS expected_punishments, (SELECT COUNT(*) FROM custos_violations WHERE import_id IS NOT NULL) AS imported_violations, (SELECT COUNT(*) FROM custos_punishments WHERE import_id IS NOT NULL) AS imported_punishments FROM custos_imports").first<{total:number,expected_violations:number,expected_punishments:number,imported_violations:number,imported_punishments:number}>()
 ]);
 const account=link?await playerDb.prepare("SELECT id,discord_user_id,discord_verified_at FROM website_accounts WHERE id=?").bind(link.website_account_id).first<{id:number,discord_user_id:string|null,discord_verified_at:string|null}>():null;
 const identity={websiteLinked:!!account,discordVerified:!!(account?.discord_verified_at&&link?.discord_user_id&&account.discord_user_id===link.discord_user_id),verifiedAt:account?link?.verified_at:null};
 return {summary,punishments,cases,violations:violations.results||[],punishmentRows:punishmentRows.results||[],caseRows:caseRows.results||[],unverifiedNameMatches:candidates?.total||0,identity,imports:imports?.total||0,importCoverage:imports,page,limit};
}

// Historical imports are restricted to an authenticated owner and same-origin requests by the caller.
// Only fixed, bound INSERT statements are accepted; no arbitrary SQL or account-link changes.
export async function importCustos(db:D1Database, body:unknown, actor:string){
 const bad=(message:string)=>({error:message});
 if(!body||typeof body!=="object")return bad("Invalid import payload");
 const d=body as Record<string,any>, m=d.metadata;
 const text=(v:unknown,max:number)=>typeof v==="string"&&v.length>0&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
 const num=(v:unknown,min:number,max:number)=>typeof v==="number"&&Number.isFinite(v)&&v>=min&&v<=max;
 const integer=(v:unknown,min:number,max:number)=>num(v,min,max)&&Number.isInteger(v);
 const optText=(v:unknown,max:number)=>v===null||text(v,max);
 const optNum=(v:unknown,min:number,max:number)=>v===null||num(v,min,max);
 if(d.format!=="romecraft-custos-history-v1"||!m||typeof m!=="object"||
   typeof m.source_sha256!=="string"||!/^[a-f0-9]{64}$/.test(m.source_sha256)||m.id!=="vulcan-"+m.source_sha256||
   !text(m.source_name,200)||!integer(m.expected_violations,0,100000)||!integer(m.expected_punishments,0,100000)||m.source_timezone!==null)
  return bad("Invalid historical import metadata");
 const kind=d.kind;
 if(kind!=="violations"&&kind!=="punishments"&&kind!=="verify")return bad("Invalid import kind");
 const existing=await db.prepare("SELECT source_name,source_sha256,expected_violations,expected_punishments,source_timezone FROM custos_imports WHERE id=?").bind(m.id).first<Record<string,unknown>>();
 if(existing&&["source_name","source_sha256","expected_violations","expected_punishments","source_timezone"].some(k=>existing[k]!==m[k]))return bad("Source metadata conflicts with an existing import");
 if(kind==="verify"){
  const counts=await db.prepare("SELECT (SELECT COUNT(*) FROM custos_violations WHERE import_id=?) AS violations,(SELECT COUNT(*) FROM custos_punishments WHERE import_id=?) AS punishments").bind(m.id,m.id).first<{violations:number,punishments:number}>();
  const complete=!!existing&&counts?.violations===m.expected_violations&&counts?.punishments===m.expected_punishments;
  if(complete)await db.prepare("INSERT INTO custos_audit_log(id,actor,actor_service,action,target_type,target_id,after_json) VALUES(?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING").bind(m.id+"-verified",actor,"staff_portal","import.verified","import",m.id,JSON.stringify(counts)).run();
  return {complete,counts};
 }
 if(!Array.isArray(d.rows)||d.rows.length<1||d.rows.length>20)return bad("Import batches must contain 1–20 rows");
 const expected=kind==="violations"?m.expected_violations:m.expected_punishments;
 const statements=[db.prepare("INSERT INTO custos_imports(id,source_name,source_sha256,expected_violations,expected_punishments,source_timezone) VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING").bind(m.id,m.source_name,m.source_sha256,m.expected_violations,m.expected_punishments,null)];
 const seen=new Set<number>();
 for(const r of d.rows){
  if(!r||typeof r!=="object"||!integer(r.source_ordinal,1,expected)||seen.has(r.source_ordinal)||
   typeof r.occurred_at!=="string"||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(r.occurred_at)||!Number.isFinite(Date.parse(r.occurred_at+"Z"))||r.time_basis!=="server_local_unknown"||
   typeof r.player_name!=="string"||!/^[A-Za-z0-9_]{1,16}$/.test(r.player_name)||!text(r.check_name,80)||!text(r.check_type,20)||
   !optNum(r.ping_ms,0,1000000)||!optNum(r.tps,0,100)||!optText(r.client_version,80)||!optText(r.client_brand,120)||
   typeof r.context_json!=="string"||r.context_json.length>4000)return bad("Invalid historical row");
  try{const ctx=JSON.parse(r.context_json);if(!ctx||typeof ctx!=="object"||Array.isArray(ctx))return bad("Invalid context JSON")}catch{return bad("Invalid context JSON")}
  seen.add(r.source_ordinal);
  const id=m.id+(kind==="violations"?"-v-":"-p-")+r.source_ordinal;
  if(kind==="violations"){
   if(!num(r.violation_level,0,1000000)||r.player_uuid!==undefined&&r.player_uuid!==null)return bad("Invalid violation record; historical detections cannot assert UUID ownership");
   statements.push(db.prepare("INSERT INTO custos_violations(id,import_id,source_ordinal,occurred_at,time_basis,player_name,check_name,check_type,violation_level,ping_ms,tps,client_version,client_brand,context_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING").bind(id,m.id,r.source_ordinal,r.occurred_at,r.time_basis,r.player_name,r.check_name,r.check_type,r.violation_level,r.ping_ms,r.tps,r.client_version,r.client_brand,r.context_json));
  }else{
   if(typeof r.player_uuid!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(r.player_uuid)||r.action!=="unknown"||!optNum(r.transaction_ping_ms,0,1000000))return bad("Invalid punishment record");
   statements.push(db.prepare("INSERT INTO custos_punishments(id,import_id,source_ordinal,occurred_at,time_basis,player_name,player_uuid,check_name,check_type,action,ping_ms,transaction_ping_ms,tps,client_version,client_brand,context_json) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(id) DO NOTHING").bind(id,m.id,r.source_ordinal,r.occurred_at,r.time_basis,r.player_name,r.player_uuid.toLowerCase(),r.check_name,r.check_type,r.action,r.ping_ms,r.transaction_ping_ms,r.tps,r.client_version,r.client_brand,r.context_json));
  }
 }
 const auditId=crypto.randomUUID();
 statements.push(db.prepare("INSERT INTO custos_audit_log(id,actor,actor_service,action,target_type,target_id,after_json) VALUES(?,?,?,?,?,?,?)").bind(auditId,actor,"staff_portal","import.batch","import",m.id,JSON.stringify({kind,ordinals:[...seen]})));
 const results=await db.batch(statements);
 return {accepted:d.rows.length,inserted:results.slice(1,-1).reduce((sum,r)=>sum+Number(r.meta.changes||0),0)};
}
