const fs=require("node:fs");
function parse(text){
 if(typeof text!=="string"||text.length>6000)throw Error("Use up to 6000 characters.");
 const map=new Map();
 for(const line of text.split(/\r?\n/)){
   if(!line.trim())continue;
   const parts=line.split("=").map(x=>x.normalize("NFC").trim().replace(/\s+/g," "));
   if(parts.length!==2||parts.some(x=>!x||x.length>80||/[\x00-\x1f]/.test(x)))throw Error("Use one heard = intended pair per line, up to 80 characters each.");
   const key=parts[0].toLowerCase();
   if(map.has(key)||map.size>=60)throw Error("Use up to 60 unique phrases.");
   map.set(key,parts[1]);
 }
 return map;
}
function create(path){
 let text="",map=new Map(),bad=false;
 try{text=fs.readFileSync(path,"utf8");map=parse(text)}catch(e){bad=e.code!=="ENOENT"}
 return {
 read(){return {text,error:bad?"Could not load saved dictionary. Check the file.":""}},
 save(value){
   try{
    const next=parse(value);
    fs.writeFileSync(path+".tmp",value);fs.renameSync(path+".tmp",path);
    map=next;text=value;bad=false;return {count:map.size};
   }catch(e){return {error:e.code?"Could not save to E drive.":e.message}}
 },
 correct(q){
   if(!map.size)return q;
   const words=q.normalize("NFC").trim().split(/\s+/),out=[];
   for(let i=0;i<words.length;){
     let end=i+1,match=words[i],phrase="";
     for(let j=i;j<words.length;j++){
       phrase+=(j===i?"":" ")+words[j].toLowerCase();
       if(phrase.length>80)break;
       if(map.has(phrase)){match=map.get(phrase);end=j+1}
     }
     out.push(match);i=end;
   }
   return out.join(" ");
 }
 };
}
module.exports={create};