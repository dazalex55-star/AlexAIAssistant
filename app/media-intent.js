function correctTitle(q){ for(const [title,aliases] of Object.entries(require("./vocabulary.json"))){if(aliases.some(a=>a.toLowerCase()===q.toLowerCase()))return title;}return q;}
function intent(raw,active=false){
 let s=String(raw).trim().replace(/[,.!?]+/g,"").replace(/\s+/g," ");
 const wake=/^(?:hey|hi|hello|okay|ok) (?:alex|ani|alice)\b\s*/i;
 if(!active&&!wake.test(s))return;
 s=s.replace(wake,"").trim().replace(/^(?:please|zara|jara|mujhe|mere liye)\s+(?=.+)/i,"");
 const yt=/^(?:on youtube|youtube (?:pe|par))\s+|\s+youtube (?:pe|par)\s+(?=chala|baja|laga|play|suna)/i;
 const youtube=yt.test(s);
 s=s.replace(yt," ").trim().replace(/^play safe songs?(?= on youtube$|$)/i,"play sad song");
 if(/^(play|resume|chalu karo)$/i.test(s))return {control:"resume"};
 if(/^(pause|roko)$/i.test(s))return {control:"pause"};
 if(/^(?:please )?(?:change (?:the |this )?(?:song|music|track)|(?:(?:ye|yeh|is)(?: wala)? )?(?:gaana|gana|song|music|track|video) (?:change(?: kar(?:o|na| do| de)?)?|badal(?: do| de|na)?|badlo)(?: please)?|next (?:song|track)(?: please)?|agla (?:gana|gaana|song) (?:lagao|chalao|bajao))$/i.test(s))return {control:"next track"};
 if(/^(change|change song|change music|agla gana|agla gaana|next song|next video|agla video chalao|agla gaana bajao|gana badlo|gaana badlo)$/i.test(s))return {control:"next track"};
 if(/^(pause|pause music|pause video|video pause karo|gana roko|gaana roko)$/i.test(s))return {control:"play pause"};
 if(/^(play music|play song|gana bajao|gaana bajao)$/i.test(s))return {control:"resume"};
 if(/^(?:(?:play|chalao) (?:the )?(?:first|second|third|fourth|fifth) video|(?:first|second|third|fourth|fifth) video chalao)$/i.test(s))return {selection:s};
 const selected=s.match(/^(?:play |select )?(?:the )?(first|second|third|fourth|fifth|1st|2nd|3rd|4th|5th|pehla|dusra|teesra) (?:video|result)(?: play karo| chalao| select karo)?$/i); if(selected){const names={ "1st":"first","2nd":"second","3rd":"third","4th":"fourth","5th":"fifth",pehla:"first",dusra:"second",teesra:"third"};return {selection:names[selected[1].toLowerCase()]||selected[1].toLowerCase()};}
 let m=s.match(/^(.+?)\s+(?:play kar(?:o|e|na|de)|play kar do|laga do|lagao|baja do|chala do|suna do|sunaao|sunao|chala dena|baja dena)$/i)||s.match(/^play\s+(.+?)(?:\s+on youtube)?$/i)||s.match(/^(.+?)\s+(?:bajao|chalao|play karo)$/i);
 if(m&&!/^(?:pause|music|song|first video|second video|third video)$/i.test(m[1]))return {query:correctTitle(m[1]),provider:youtube||/\bon youtube\b/i.test(s)?"youtube":undefined};
}
function source(query,spotifyAvailable=false){
 const video=/\b(video|vlog|gameplay|trailer|lecture|scout)\b/i.test(query);
 return {provider:spotifyAvailable&&!video?"spotify":"youtube",url:spotifyAvailable&&!video?"spotify:search:"+encodeURIComponent(query):"https://www.youtube.com/results?search_query="+encodeURIComponent(query)};
}
module.exports={intent,source};
