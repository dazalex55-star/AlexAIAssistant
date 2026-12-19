import { authenticate, body, reply, type Req, type Res } from '../lib/common.js';
export default async function handler(req:Req,res:Res) {
 if(req.method!=='POST') return reply(res,405,{error:'Method not allowed'});
 try {
 const user=await authenticate(req);
 const b=body(req);
 if(typeof b.message!=='string'||!b.message.trim()||b.message.length>8000) return reply(res,400,{error:'Invalid message'});
 const providers=[
 {name:'nim',url:'https://integrate.api.nvidia.com/v1/chat/completions',key:process.env.NVIDIA_API_KEY,model:process.env.NVIDIA_MODEL},
 {name:'gemini',url:'https://generativelanguage.googleapis.com/v1beta/openai/chat/completions',key:process.env.GEMINI_API_KEY,model:process.env.GEMINI_MODEL},
 {name:'groq',url:'https://api.groq.com/openai/v1/chat/completions',key:process.env.GROQ_API_KEY,model:process.env.GROQ_MODEL}];
 const own=req.headers['x-provider-key'];
 if(own!==undefined && (typeof own!=='string'||own.length>512||!providers.some(p=>p.name===b.provider))) return reply(res,400,{error:'Invalid BYOK configuration'});
 const available=providers.filter(p=>own?p.name===b.provider&&p.model:p.key&&p.model);
 if(!available.length)return reply(res,503,{error:'Provider configuration required'});
 const secret=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!secret)return reply(res,503,{error:'Quota service unavailable'});
 const q=await fetch(process.env.SUPABASE_URL+'/rest/v1/rpc/consume_chat_quota',{method:'POST',headers:{apikey:secret,Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:JSON.stringify({p_user:user.id}),signal:AbortSignal.timeout(5000)});
 if(!q.ok)return reply(res,503,{error:'Quota service unavailable'});
 if(await q.json()!==true)return reply(res,429,{error:'Daily quota reached'});
 for(const p of available){try{
 const r=await fetch(p.url,{method:'POST',headers:{Authorization:'Bearer '+(own||p.key),'Content-Type':'application/json'},body:JSON.stringify({model:p.model,messages:[{role:'user',content:b.message}],max_tokens:512}),signal:AbortSignal.timeout(7000)});
 if(r.ok){const j=await r.json();const answer=j.choices?.[0]?.message?.content;if(typeof answer==='string')return reply(res,200,{answer,provider:p.name});}
 }catch{/* fallback without logging credentials */}}
 return reply(res,502,{error:'AI providers unavailable'});
 }catch(e){return reply(res,e instanceof Error&&e.message==='unauthorized'?401:503,{error:'Request unavailable'});}
}