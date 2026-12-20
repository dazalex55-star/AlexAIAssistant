let cached, pending;
async function city(override){
 if(typeof override==="string" && override.trim() && override!=="local")return override.trim().slice(0,100);
 if(cached)return cached;
 if(!pending)pending=(async()=>{try{const r=await fetch("https://ipapi.co/json/",{signal:AbortSignal.timeout(3500)});if(!r.ok)throw Error();const d=await r.json();if(typeof d.city==="string"&&d.city.trim())return cached=d.city;}catch{}return "New Delhi";})().finally(()=>pending=null);
 return pending;
}
module.exports=city;
