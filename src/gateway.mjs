// Worker-side authentication gateway for the future standalone pilot.
// Tokens are kept in HttpOnly, Secure cookies and are never returned to client JS.
const MAX_AUTH=16*1024;
const PUBLIC_ORIGIN='https://temiz-public-website.nncdecdgc.workers.dev';
const AUTH_CALLBACK=`${PUBLIC_ORIGIN}/auth/callback`;
const NO_STORE={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const json=(v,status=200,headers={})=>new Response(JSON.stringify(v),{status,headers:{...NO_STORE,'Content-Type':'application/json; charset=utf-8',...headers}});
const b64url=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const cookies=req=>Object.fromEntries((req.headers.get('Cookie')||'').split(';').map(x=>x.trim()).filter(Boolean).map(x=>{const p=x.indexOf('=');return p<0?[x,'']:[x.slice(0,p),x.slice(p+1)];}));
const sameOrigin=req=>{const origin=req.headers.get('Origin');return !!origin && origin===new URL(req.url).origin;};
const clearCookie=name=>`${name}=; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=0`;
const cookie=(name,value,age)=>`${name}=${value}; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=${age}`;
const validToken=v=>typeof v==='string'&&v.length>0&&v.length<8192&&/^[A-Za-z0-9._-]+$/.test(v);

async function newPkce() {
 const verifier=b64url(crypto.getRandomValues(new Uint8Array(32)));
 const challenge=b64url(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))));
 return {verifier,challenge};
}

async function bodyJson(req) {
 if(!/^application\/json(?:;|$)/i.test(req.headers.get('Content-Type')||'')||!req.body)throw new Error('invalid_input');
 const reader=req.body.getReader(),parts=[];let size=0;
 for(;;){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>MAX_AUTH){await reader.cancel();throw new Error('too_large');}parts.push(value);}
 const data=new Uint8Array(size);let offset=0;for(const p of parts){data.set(p,offset);offset+=p.length;}
 const parsed=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(data));
 if(!parsed||typeof parsed!=='object'||Array.isArray(parsed))throw new Error('invalid_input');return parsed;
}
function sessionResponse(tokens,redirect=false) {
 if(!validToken(tokens.access_token)||!validToken(tokens.refresh_token)||!tokens.user?.email_confirmed_at) return json({error:'email_not_verified'},403);
 const headers=new Headers({...NO_STORE,'Content-Type':'application/json; charset=utf-8'});
 headers.append('Set-Cookie',cookie('__Host-ti_access',tokens.access_token,Math.min(Math.max(Number(tokens.expires_in)||3600,60),3600)));
 headers.append('Set-Cookie',cookie('__Host-ti_refresh',tokens.refresh_token,2592000));
 headers.append('Set-Cookie',clearCookie('__Host-ti_pkce'));
 if(redirect){headers.set('Location','/business');return new Response(null,{status:303,headers});}
 return new Response(JSON.stringify({authenticated:true}),{status:200,headers});
}
function authFailureRedirect() {
 const headers=new Headers({...NO_STORE,Location:'/business?auth_error=1'});
 headers.append('Set-Cookie',clearCookie('__Host-ti_pkce'));
 return new Response(null,{status:303,headers});
}

export function createGateway(config,http=fetch) {
 const base=config.SUPABASE_URL,key=config.SUPABASE_PUBLISHABLE_KEY;
 if(!base||!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(base)||!key?.startsWith('sb_publishable_'))throw new Error('server_not_configured');
 // Workers supports manual redirect handling, not the Fetch "error" mode.
 // Never follow redirects carrying an API key, session token or password.
 async function auth(path,body) {
  return await http(`${base}/auth/v1/${path}`,{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'manual',signal:AbortSignal.timeout(10000)});
 }
 async function googleEnabled() {
  const r=await http(`${base}/auth/v1/settings`,{headers:{apikey:key},cache:'no-store',redirect:'manual',signal:AbortSignal.timeout(10000)});
  if(!r.ok)throw new Error('provider_settings_unavailable');
  const settings=await r.json();return settings?.external?.google===true;
 }
 return async function handle(req) {
  const target=new URL(req.url),path=target.pathname,jar=cookies(req);
  try {
   if(path==='/auth/callback'&&req.method==='GET'){
    const code=target.searchParams.get('code'),verifier=jar['__Host-ti_pkce'];
    if(!code||!validToken(code)||!validToken(verifier))return authFailureRedirect();
    const r=await auth('token?grant_type=pkce',{auth_code:code,code_verifier:verifier});
    if(!r.ok)return authFailureRedirect();
    return sessionResponse(await r.json(),true);
   }
   if(path==='/api/auth/providers'&&req.method==='GET')return json({google:await googleEnabled()});
   if(path==='/api/auth/session'&&req.method==='GET'){
    const token=jar['__Host-ti_access'];if(!validToken(token))return json({authenticated:false},401);
    const r=await http(`${base}/auth/v1/user`,{headers:{apikey:key,Authorization:`Bearer ${token}`},redirect:'manual',signal:AbortSignal.timeout(10000)});
    if(!r.ok)return json({authenticated:false},401);
    const u=await r.json();if(!u.id||!u.email_confirmed_at)return json({authenticated:false},401);
    return json({authenticated:true,user:{id:u.id,email:u.email}});
   }
   if(path.startsWith('/api/auth/')&&req.method==='POST'){
    if(!sameOrigin(req))return json({error:'origin_denied'},403);
    if(path==='/api/auth/google'){
     if(!await googleEnabled())return json({error:'google_unavailable'},503);
     const {verifier,challenge}=await newPkce(),authorize=new URL(`${base}/auth/v1/authorize`);
     authorize.searchParams.set('provider','google');
     authorize.searchParams.set('redirect_to',AUTH_CALLBACK);
     authorize.searchParams.set('flow_type','pkce');
     authorize.searchParams.set('code_challenge',challenge);
     authorize.searchParams.set('code_challenge_method','s256');
     const headers=new Headers({...NO_STORE,'Content-Type':'application/json; charset=utf-8'});
     headers.append('Set-Cookie',cookie('__Host-ti_pkce',verifier,600));
     return new Response(JSON.stringify({url:authorize.toString()}),{headers});
    }
    if(path==='/api/auth/logout'){
     const token=jar['__Host-ti_access'];if(validToken(token))try{await http(`${base}/auth/v1/logout?scope=local`,{method:'POST',headers:{apikey:key,Authorization:`Bearer ${token}`},redirect:'manual',signal:AbortSignal.timeout(10000)});}catch{}
     const headers=new Headers({...NO_STORE,'Content-Type':'application/json; charset=utf-8'});
     for(const n of ['__Host-ti_access','__Host-ti_refresh','__Host-ti_pkce'])headers.append('Set-Cookie',clearCookie(n));
     return new Response(JSON.stringify({authenticated:false}),{headers});
    }
    if(path==='/api/auth/change-password'){
     const token=jar['__Host-ti_access'];
     if(!validToken(token))return json({error:'not_signed_in'},401);
     let data;try{data=await bodyJson(req);}catch{return json({error:'invalid_input'},400);}
     if(typeof data.current_password!=='string'||!data.current_password||data.current_password.length>128||
        typeof data.new_password!=='string'||data.new_password.length<12||data.new_password.length>128)
       return json({error:'invalid_input'},400);
     const result=await http(`${base}/auth/v1/user`,{
       method:'PUT',headers:{apikey:key,Authorization:`Bearer ${token}`,'Content-Type':'application/json'},
       body:JSON.stringify({current_password:data.current_password,password:data.new_password}),
       redirect:'manual',signal:AbortSignal.timeout(12000)
     });
     if(!result.ok)return json({error:result.status===401?'not_signed_in':'invalid_current_password'},result.status===401?401:400);
     return json({ok:true});
    }
    if(path==='/api/auth/refresh'){
     const token=jar['__Host-ti_refresh'];if(!validToken(token))return json({error:'not_signed_in'},401);
     const r=await auth('token?grant_type=refresh_token',{refresh_token:token});if(!r.ok)return json({error:'session_expired'},401);
     return sessionResponse(await r.json());
    }
    if(path!=='/api/auth/login'&&path!=='/api/auth/signup')return json({error:'not_found'},404);
    let data;try{data=await bodyJson(req);}catch{return json({error:'invalid_input'},400);}
    const email=typeof data.email==='string'?data.email.trim().toLowerCase():'';
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email.length>254||typeof data.password!=='string'||data.password.length>128||data.password.length<(path.endsWith('/signup')?12:1))return json({error:'invalid_input'},400);
    if(path==='/api/auth/login'){
     const r=await auth('token?grant_type=password',{email,password:data.password});if(!r.ok)return json({error:'login_failed'},r.status===429?429:401);
     return sessionResponse(await r.json());
    }
    const {verifier,challenge}=await newPkce();
    const redirectTo=AUTH_CALLBACK;
    const r=await auth(`signup?redirect_to=${encodeURIComponent(redirectTo)}`,{email,password:data.password,code_challenge:challenge,code_challenge_method:'s256'});
    if(!r.ok){
     let code='';try{const detail=await r.json();code=typeof detail?.error_code==='string'?detail.error_code:'';}catch{}
     if(code==='email_address_not_authorized')return json({error:'signup_email_unavailable'},503);
     if(r.status===429||code==='over_email_send_rate_limit')return json({error:'signup_rate_limited'},429);
     return json({error:'registration_unavailable'},400);
    }
    const headers=new Headers({...NO_STORE,'Content-Type':'application/json; charset=utf-8'});
    headers.append('Set-Cookie',cookie('__Host-ti_pkce',verifier,600));
    return new Response(JSON.stringify({confirmation_required:true}),{headers});
   }
   // Public product photos are served only if their offer is active and its
   // partner approved. The separate Edge Function never accepts a Drive file ID.
   if(path.startsWith('/api/public/offer-photo/')||path.startsWith('/api/public/announcement-media/')){
    if(req.method!=='GET'&&req.method!=='HEAD')return json({error:'method_not_allowed'},405);
    const announcement=path.startsWith('/api/public/announcement-media/');
    const prefix=announcement?'/api/public/announcement-media/':'/api/public/offer-photo/';
    const id=path.slice(prefix.length);
    if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id))return json({error:'not_found'},404);
    const endpoint=announcement?'announcement-media':'offer-photo';
    const result=await http(`${base}/functions/v1/eco-public/${endpoint}/${id}`,{
     method:req.method,headers:{apikey:key},redirect:'manual',signal:AbortSignal.timeout(25000)
    });
    if(!result.ok)return json({error:'public_media_unavailable'},result.status===404?404:503);
    const mime=result.headers.get('Content-Type');
    const allowed=announcement?['image/png','image/jpeg','image/webp','video/mp4','video/webm']:['image/png','image/jpeg','image/webp'];
    if(!allowed.includes(mime||''))return json({error:'invalid_public_media'},503);
    return new Response(req.method==='HEAD'?null:result.body,{status:200,headers:{
      'Content-Type':mime,'Cache-Control':'public, max-age=300','X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"default-src 'none'; sandbox"
    }});
   }
   // Public discovery returns only a curated, read-only list. Never use
   // service-role credentials or relax the authenticated application routes.
   if(path==='/api/public/offers'||path==='/api/public/spots'||path==='/api/public/announcements'){
    if(req.method!=='GET'&&req.method!=='HEAD')return json({error:'method_not_allowed'},405);
    const rpcName=path==='/api/public/offers'?'eco_public_catalog':path==='/api/public/spots'?'eco_public_spots':'eco_public_announcements';
    const source=await http(`${base}/rest/v1/rpc/${rpcName}`,{
     method:'GET',headers:{apikey:key,Accept:'application/json'},
     redirect:'manual',signal:AbortSignal.timeout(12000)
    });
    if(!source.ok)return json({error:'public_catalog_unavailable'},503);
    const value=await source.json();
    if(!Array.isArray(value)||value.length>500)return json({error:'invalid_public_result'},503);
    return json(path==='/api/public/offers'?{offers:value}:path==='/api/public/spots'?{spots:value}:{announcements:value.map(row=>({...row,media_url:'/api/public/announcement-media/'+row.id}))});
   }
   if(path.startsWith('/api/app/')){
    if(!['GET','HEAD','POST'].includes(req.method))return json({error:'method_not_allowed'},405);
    if(req.method==='POST'&&!sameOrigin(req))return json({error:'origin_denied'},403);
    const token=jar['__Host-ti_access'];if(!validToken(token))return json({error:'not_signed_in'},401);
    const suffix=path.slice('/api/app'.length);
    if(!/^\/[a-z0-9/-]+$/i.test(suffix))return json({error:'not_found'},404);
    const insights=/^\/(?:insights|ranking-(?:week|month)-(?:world|tr)|ranking-visibility|ai-claim)$/.test(suffix);
    const destination=new URL(`${base}/functions/v1/${insights?'eco-insights':'eco-api'}${suffix}`);
    if(suffix.startsWith('/photo/') && target.searchParams.has('kind')) destination.searchParams.set('kind',target.searchParams.get('kind'));
    const headers=new Headers({apikey:key,Authorization:`Bearer ${token}`});
    const type=req.headers.get('Content-Type');if(type)headers.set('Content-Type',type);
    const result=await http(destination,{method:req.method,headers,body:req.method==='POST'?req.body:undefined,redirect:'manual',signal:AbortSignal.timeout(60000)});
    if(result.status>=300&&result.status<400)return json({error:'upstream_redirect'},502);
    const out=new Headers();for(const name of ['Content-Type','Content-Security-Policy','X-Content-Type-Options']){const v=result.headers.get(name);if(v)out.set(name,v);}
    out.set('Cache-Control','private, no-store');return new Response(result.body,{status:result.status,headers:out});
   }
   return null;
  } catch {return json({error:'service_unavailable'},503);}
 };
}
