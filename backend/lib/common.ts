import type {IncomingMessage,ServerResponse} from 'node:http';
export type Req=IncomingMessage & {body?:unknown};
export type Res=ServerResponse;
export function reply(res:Res,status:number,data:unknown){res.statusCode=status;res.setHeader('Content-Type','application/json');res.setHeader('Cache-Control','no-store');res.end(JSON.stringify(data));}
export function body(req:Req):Record<string,unknown>{const b=typeof req.body==='string'?JSON.parse(req.body):req.body;return b&&typeof b==='object'&&!Array.isArray(b)?b:{};}
function headers(req:Req){const key=process.env.SUPABASE_PUBLISHABLE_KEY;const token=req.headers.authorization;if(!key||!process.env.SUPABASE_URL)throw new Error('configuration');if(!token?.startsWith('Bearer '))throw new Error('unauthorized');return {apikey:key,Authorization:token};}
export async function authenticate(req:Req):Promise<{id:string}>{const r=await fetch(process.env.SUPABASE_URL+'/auth/v1/user',{headers:headers(req),signal:AbortSignal.timeout(5000)});if(!r.ok)throw new Error('unauthorized');const u=await r.json();if(typeof u.id!=='string')throw new Error('unauthorized');return u;}
export function db(req:Req,path:string){return fetch(process.env.SUPABASE_URL+'/rest/v1/'+path,{headers:headers(req),signal:AbortSignal.timeout(5000)});}
