import {authenticate,body,db,reply,type Req,type Res} from '../../lib/common.js';
export default async function handler(req:Req,res:Res){
 if(req.method!=='POST')return reply(res,405,{error:'Method not allowed'});
 try{await authenticate(req);const b=body(req);
 if(typeof b.deviceId!=='string'||!/^[0-9a-f-]{36}$/i.test(b.deviceId))return reply(res,400,{error:'Invalid device'});
 const r=await db(req,'smart_home_devices?select=id,kind,provider,external_id&id=eq.'+encodeURIComponent(b.deviceId));
 if(!r.ok)return reply(res,503,{error:'Database unavailable'});
 const [d]=await r.json();if(!d)return reply(res,404,{error:'Device not found'});
 const valid=(b.action==='power'&&typeof b.value==='boolean')||(d.kind==='light'&&b.action==='brightness'&&Number.isInteger(b.value)&&Number(b.value)>=0&&Number(b.value)<=100)||(d.kind==='fan'&&b.action==='speed'&&Number.isInteger(b.value)&&Number(b.value)>=1&&Number(b.value)<=5)||(d.kind==='ac'&&b.action==='temperature'&&typeof b.value==='number'&&b.value>=18&&b.value<=30);
 if(!valid)return reply(res,400,{error:'Unsupported command'});
 const url=d.provider==='tuya'?process.env.TUYA_BRIDGE_URL:process.env.MQTT_BRIDGE_URL;
 const key=d.provider==='tuya'?process.env.TUYA_BRIDGE_TOKEN:process.env.MQTT_BRIDGE_TOKEN;
 if(!url||!key||new URL(url).protocol!=='https:')return reply(res,503,{error:'Device bridge not configured'});
 const result=await fetch(url,{method:'POST',redirect:'error',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},body:JSON.stringify({deviceId:d.external_id,action:b.action,value:b.value}),signal:AbortSignal.timeout(8000)});
 if(!result.ok)return reply(res,502,{error:'Device bridge rejected command'});
 return reply(res,202,{status:'submitted',deviceId:d.id});
 }catch(e){return reply(res,e instanceof Error&&e.message==='unauthorized'?401:503,{error:'Request unavailable'});}
}