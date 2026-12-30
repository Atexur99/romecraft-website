// Fallback for a managed Minecraft host without a private Cloudflare Tunnel.
// Fixed origin only; no browser-provided upstream, credentials or mutating requests.
const HOST = 'map.romecraft2.com';
const headers = {'Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'};
const fail=(text,status)=>new Response(text,{status,headers});
export default {
 async fetch(request,env){
  const incoming=new URL(request.url);
  if(incoming.hostname!==HOST)return fail('Not found',404);
  if(!['GET','HEAD'].includes(request.method))return fail('Read-only map',405);
  // Block web-chat, account endpoints and unrecognized Dynmap update endpoints.
  let path;
  try{path=decodeURIComponent(incoming.pathname)}catch{return fail('Invalid path',400)}
  if(/[\\\\\x00-\x1f]/.test(path)||path.includes('..'))return fail('Invalid path',400);
  if(!/^\/(?:$|index\.html$|favicon\.ico$|version\.js$|(?:js|css|images|tiles|fonts)\/|up\/configuration$|up\/world\/)/.test(path))return fail('Not found',404);
  let origin;
  try{
   origin=new URL(env.DYNMAP_ORIGIN||'');
   if(!['http:','https:'].includes(origin.protocol)||origin.username||origin.password||origin.pathname!=='/'||origin.search||origin.hash||origin.hostname===HOST||origin.hostname.endsWith('.workers.dev')||!origin.hostname.includes('.')||/^[\d.]+$/.test(origin.hostname))throw Error();
  }catch{return fail('Map origin is not configured.',503)}
  const target=new URL(origin);
  target.pathname=incoming.pathname;target.search=incoming.search;
  const h=new Headers();
  for(const k of ['accept','accept-language','range','if-modified-since','if-none-match']){const v=request.headers.get(k);if(v)h.set(k,v)}
  try{
   const res=await fetch(target,{method:request.method,headers:h,redirect:'manual',cf:{cacheTtl:0}});
   if(res.status>=300&&res.status<400&&res.status!==304)return fail('Unexpected map origin redirect',502);
   const out=new Headers(res.headers);
   for(const k of ['set-cookie','location','server','x-powered-by','access-control-allow-origin','access-control-allow-credentials','cdn-cache-control','cloudflare-cdn-cache-control'])out.delete(k);
   for(const [k,v] of Object.entries(headers))out.set(k,v);
   return new Response(res.body,{status:res.status,headers:out});
  }catch{return fail('Map temporarily unavailable.',502)}
 }
};
