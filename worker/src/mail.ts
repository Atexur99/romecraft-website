// Server-side transactional mail. Never expose this binding or log message bodies.
export interface MailEnv {
 RESEND_API_KEY?:string;
 EMAIL_FROM?:string;
 PASSWORD_RESET_FROM?:string; // legacy configuration alias
}
export const mailFrom=(e:MailEnv)=>e.EMAIL_FROM?.trim()||e.PASSWORD_RESET_FROM?.trim();
export const mailReady=(e:MailEnv)=>!!e.RESEND_API_KEY?.trim()&&!!mailFrom(e);
export async function sendMail(e:MailEnv,message:{to:string;subject:string;text:string;html:string},idempotencyKey?:string):Promise<Response>{
 if(!mailReady(e))throw new Error("Transactional mail is not configured");
 return fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":"Bearer "+e.RESEND_API_KEY?.trim(),"Content-Type":"application/json",...(idempotencyKey?{"Idempotency-Key":idempotencyKey}:{})},body:JSON.stringify({from:mailFrom(e),to:[message.to],subject:message.subject,text:message.text,html:message.html}),signal:AbortSignal.timeout(10000)});
}
export function passwordResetMail(email:string,token:string){
 if(!/^[a-f0-9]{64}$/.test(token))throw new Error("Invalid reset token");
 const url="https://romecraft2.com/account?mode=reset#token="+token;
 const support="https://romecraft2.com/support";
 return {to:email,subject:"Reset your RomeCraft II password",text:"A password reset was requested for your RomeCraft II website account.\n\nSet a new password: "+url+"\n\nThis link expires in 30 minutes and can be used once. If you did not request this, ignore this message. Never share the link. For assistance visit "+support+".",html:`<!doctype html><html lang="en"><body style="margin:0;background:#f3eadb;color:#34241e;font-family:Arial,sans-serif"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3eadb"><tr><td align="center" style="padding:24px 12px"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fffaf0;border:1px solid #c8a36a"><tr><td align="center" style="background:#692c2b;color:#f4d399;padding:28px 16px;border-bottom:4px solid #c99b50"><div style="font-family:Georgia,serif;font-size:26px;font-weight:bold;letter-spacing:1px">ROMECRAFT II</div><div style="font-size:12px;letter-spacing:2px;margin-top:8px">SECURITAS · ACCOUNT SECURITY</div></td></tr><tr><td style="padding:30px 24px;font-size:16px;line-height:1.6"><h1 style="font-family:Georgia,serif;font-size:25px;color:#692c2b;margin:0 0 16px">Reset your password</h1><p>A password reset was requested for your RomeCraft II website account.</p><p style="margin:26px 0"><a href="${url}" style="display:inline-block;background:#692c2b;color:#fff4dc;border:1px solid #a67b45;padding:13px 22px;text-decoration:none;font-weight:bold">Set a new password</a></p><p>This link expires in <strong>30 minutes</strong> and can be used once. If you did not request this, ignore this message. Never share the link with anyone.</p><p style="font-size:13px;overflow-wrap:anywhere">If the button does not work, copy this address into your browser:<br><a href="${url}" style="color:#692c2b;word-break:break-all">${url}</a></p></td></tr><tr><td style="padding:20px 24px;border-top:1px solid #c8a36a;font-size:13px;color:#655047">RomeCraft II · Automated account notification<br>Need assistance? <a href="${support}" style="color:#692c2b">Contact support</a>.</td></tr></table></td></tr></table></body></html>`};
}
