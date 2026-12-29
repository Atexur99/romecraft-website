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
  db.prepare("SELECT COUNT(*) AS total FROM custos_imports").first()
 ]);
 const account=link?await playerDb.prepare("SELECT id,discord_user_id,discord_verified_at FROM website_accounts WHERE id=?").bind(link.website_account_id).first<{id:number,discord_user_id:string|null,discord_verified_at:string|null}>():null;
 const identity={websiteLinked:!!account,discordVerified:!!(account?.discord_verified_at&&link?.discord_user_id&&account.discord_user_id===link.discord_user_id),verifiedAt:account?link?.verified_at:null};
 return {summary,punishments,cases,violations:violations.results||[],punishmentRows:punishmentRows.results||[],caseRows:caseRows.results||[],unverifiedNameMatches:candidates?.total||0,identity,imports:imports?.total||0,page,limit};
}
