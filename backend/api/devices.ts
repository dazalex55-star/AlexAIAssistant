import {authenticate, db, reply,type Req,type Res} from '../lib/common.js';
export default async function handler(req:Req,res:Res){
 if(req.method!=='GET')return reply(res,405,{error:'Method not allowed'});
 try{await authenticate(req);const r=await db(req,'smart_home_devices?select=id,name,room,kind,provider,device_states(*)');if(!r.ok)return reply(res,503,{error:'Database unavailable'});return reply(res,200,{devices:await r.json()});}catch{return reply(res,401,{error:'Authentication required'});}
}