function videoIds(html){
 const ids=[];for(const m of html.matchAll(/"videoRenderer"\s*:\s*\{\s*"videoId"\s*:\s*"([A-Za-z0-9_-]{11})"/g)){if(!ids.includes(m[1]))ids.push(m[1]);}return ids.slice(0,10);
}
async function results(query){
 const r=await fetch("https://www.youtube.com/results?search_query="+encodeURIComponent(query),{signal:AbortSignal.timeout(8000),headers:{"Accept-Language":"en-IN,en;q=0.9"}});
 if(!r.ok)throw Error("YouTube search unavailable");return videoIds(await r.text());
}
module.exports={videoIds,results};
