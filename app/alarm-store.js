const fs=require("node:fs");
const {randomUUID}=require("node:crypto");
module.exports=function store(file,ring) {
  let entries=[],timer,blocked=false;
  try{
    const saved=JSON.parse(fs.readFileSync(file,"utf8"));
    if(!Array.isArray(saved)||!saved.every(x=>Number.isSafeInteger(x?.at)&&typeof x.id==="string"))throw Error();
    entries=saved;
  }catch(e){blocked=e.code!=="ENOENT";}
  function commit(list){
    if(blocked)throw Error("Check alarm storage");
    const data=JSON.stringify(list);
    fs.writeFileSync(file+".tmp",data,{mode:0o600});
    fs.renameSync(file+".tmp",file);
    if(fs.readFileSync(file,"utf8")!==data)throw Error("Alarm write failed");
    entries=list;
    schedule();
  }
  function schedule(){
    clearTimeout(timer);
    if(!entries.length)return;
    const next=Math.min(...entries.map(x=>x.at));
    timer=setTimeout(()=>{
      if(next>Date.now())return schedule();
      const now=Date.now(),due=entries.filter(x=>x.at<=now);
      try{commit(entries.filter(x=>x.at>now));}catch{console.error("Alarm storage unavailable");return;}
      for(const alarm of due)ring(alarm);
    },Math.min(60000,Math.max(0,next-Date.now())));
    timer.unref();
  }
  schedule();
  return {list:()=>entries.slice(),add(date){
    if(!(date instanceof Date)||!Number.isFinite(+date)||+date<=Date.now())throw Error("Invalid alarm");
    const alarm={at:+date,id:randomUUID()};
    commit([...entries,alarm].sort((a,b)=>a.at-b.at));
    return alarm;
  },remove(id){if(!entries.some(x=>x.id===id))return false;commit(entries.filter(x=>x.id!==id));return true;},close(){clearTimeout(timer);}};
};
