import {createGateway} from './gateway.mjs';
export default {async fetch(request,env){
 const url=new URL(request.url);
 const headers={'X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin','Permissions-Policy':'camera=(),microphone=(),geolocation=()'};
 if(url.pathname.startsWith('/api/')||url.pathname==='/auth/callback'){
  if(!env.TEMIZ_SUPABASE_PUBLISHABLE_KEY)return new Response(JSON.stringify({error:'auth_not_configured'}),{status:503,headers:{...headers,'Content-Type':'application/json','Cache-Control':'no-store'}});
  const gateway=createGateway({SUPABASE_URL:'https://uqgeyeqoyoopikhjtgxi.supabase.co',SUPABASE_PUBLISHABLE_KEY:env.TEMIZ_SUPABASE_PUBLISHABLE_KEY});
  return (await gateway(request))||new Response('Not found',{status:404,headers});
 }
 if(url.pathname==='/business.html'&&(request.method==='GET'||request.method==='HEAD')) {
  const canonical=new URL(request.url);canonical.pathname='/business';
  return Response.redirect(canonical.toString(),308);
 }
 let assetRequest=request;
 if((url.pathname==='/business'||url.pathname==='/business/')&&(request.method==='GET'||request.method==='HEAD')){
  const assetUrl=new URL(request.url);assetUrl.pathname='/business.html';
  assetRequest=new Request(assetUrl,request);
 }
 const response=await env.ASSETS.fetch(assetRequest);const out=new Headers(response.headers);
 for(const [k,v] of Object.entries(headers))out.set(k,v);
 out.set('Content-Security-Policy',"default-src 'self'; img-src 'self' data: https:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; connect-src 'self' https://uqgeyeqoyoopikhjtgxi.supabase.co; base-uri 'self'; form-action 'self'; frame-ancestors 'none'; upgrade-insecure-requests");
 return new Response(response.body,{status:response.status,statusText:response.statusText,headers:out});
}};
