function route(raw){
 const s=String(raw).toLowerCase().replace(/don[?']t/g,"dont").replace(/[^\p{L}\p{N}\s]/gu," ").replace(/\s+/g," ").trim();
 if(/\b(?:not|dont|never|mat|nahi|nhe|nahin)\b/.test(s))return;
 const words=s.split(" ");
 const has=r=>r.test(s);
 const volume=has(/\b(?:volume|sound|awaj|awaz|awaaz|audio)\b/);
 const up=has(/\b(?:increase|raise|louder|up|badha\w*|zyada|jada|zada|tez)\b/);
 const down=has(/\b(?:decrease|lower|quieter|down|kam|reduce|slow)\b/);
 if(volume&&up!==down)return up?"volume up":"volume down";
 if(volume&&has(/\b(?:mute|silent|band)\b/))return "mute";
 const app=words.find(w=>["spotify","youtube","chrome","notepad","calculator"].includes(w));
 const open=has(/\b(?:open|launch|start|kholo|khol|chalu)\b/);
 const close=has(/\b(?:close|exit|quit|band|bandh)\b/);
 if(app&&open!==close){if(open)return "open "+app;if(["spotify","youtube"].includes(app))return "close "+app;}
}
module.exports={route};
