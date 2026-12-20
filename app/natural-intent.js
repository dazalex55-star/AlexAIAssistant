function route(raw){
 const s=String(raw).toLowerCase().replace(/don[?']t/g,"dont").replace(/[^\p{L}\p{M}\p{N}\s]/gu," ").replace(/\s+/g," ").trim();
 if(/\b(?:not|dont|never|mat|nahi|nhe|nahin)\b/.test(s))return;
 const words=s.split(" ");
 const has=r=>r.test(s);
 const volume=has(/\b(?:volume|sound|awaj|awaz|awaaz|audio)\b/);
 const up=has(/\b(?:increase|raise|louder|up|badha\w*|zyada|jada|zada|tez)\b/);
 const down=has(/\b(?:decrease|lower|quieter|down|kam|reduce|slow)\b/);
 if(volume&&up!==down)return up?"volume up":"volume down";
 if(volume&&has(/\b(?:mute|silent|band)\b/))return "mute";
 const app=words.find(w=>["spotify","youtube","chrome","notepad","calculator"].includes(w));
 const open=has(/\b(?:open|launch|start|kholo|kolo|khol|chalu)\b/);
 const close=has(/\b(?:close|exit|quit|band|bandh)\b/);
 if(app&&open!==close){if(open)return "open "+app;if(["spotify","youtube"].includes(app))return "close "+app;}
}
module.exports={route};


function alarmTime(raw, now=new Date()){
 const s=String(raw).toLowerCase().replace(/[\u0966-\u096f]/g,c=>String(c.charCodeAt(0)-2406));
 const numbers={one:1,two:2,three:3,four:4,five:5,six:6,seven:7,eight:8,nine:9,ten:10,eleven:11,twelve:12,ek:1,do:2,teen:3,chaar:4,paanch:5,chhe:6,saat:7,aath:8,nau:9,das:10,gyarah:11,barah:12};
 const hindi={"\u090f\u0915":1,"\u0926\u094b":2,"\u0924\u0940\u0928":3,"\u091a\u093e\u0930":4,"\u092a\u093e\u0902\u091a":5,"\u092a\u093e\u0901\u091a":5,"\u091b\u0939":6,"\u0938\u093e\u0924":7,"\u0906\u0920":8,"\u0928\u094c":9,"\u0926\u0938":10,"\u0917\u094d\u092f\u093e\u0930\u0939":11,"\u092c\u093e\u0930\u0939":12};
 const normalized=s.replace(/[\p{L}\p{M}]+/gu,w=>String(numbers[w]??hindi[w]??w)).replace(/\u092c\u091c\u0947/g," baje");

 const relative=normalized.match(/(?:^|\s)(\d{1,4})\s*(?:minutes?|mins?|मिनट|minute)\s*(?:baad|बाद|later|$)/u);
 if(relative)return +relative[1]>0&&+relative[1]<=1440?new Date(+now+60000*Number(relative[1])):null;
 const m=normalized.match(/\b(\d{1,2})(?:[: .](\d{2}))?\s*(?:baje|am|pm|o clock|$)/i)||normalized.match(/(\d{1,2})(?:[: .](\d{2}))?\s*\u092c\u091c\u0947/u);
 if(!m)return null;
 let h=Number(m[1]),min=Number(m[2]||0);
 if(h>23||min>59)return null;
 const quarter=/paune|पौने/.test(s);
 if(/saadhe|sadhe|साढ़े|साढ़े/.test(s))min=30;
 if(quarter)min=45;
 if(/subah|morning|\bam\b|\u0938\u0941\u092c\u0939/u.test(s)){if(h===12)h=0;}
 else if(/shaam|sham|evening|raat|रात|night|\bpm\b|\u0936\u093e\u092e/u.test(s)){if(h<12)h+=12;}
 else if(h<=12 && !quarter && min!==30)return null;
 if(quarter)h=(h+23)%24;
 const at=new Date(now);at.setHours(h,min,0,0);if(/tomorrow|कल|\bkal\b/.test(s)||at<=now)at.setDate(at.getDate()+1);return at;
}
function alarmRequest(s){return /(?:\\ballarm\\b|utha dena|उठा देना|\balarm\b|\balaram\b|\balarmm\b|\balam\b|\u0905\u0932\u093e\u0930\u094d\u092e)/iu.test(s)&&!/(?:cancel|delete|stop|mat|dont|nahi|मत|नहीं|बंद)/i.test(s);}
module.exports.alarmTime=alarmTime;module.exports.alarmRequest=alarmRequest;

function speechText(text){
 return text.normalize("NFC").trim().toLowerCase()
 .replace(/^(?:hello|hi|hey) annie\b/,"hey ani")
 .replace(/^(?:हे|हैलो|हेलो|हाय) (?:एलेक्स|अलेक्स)(?=\s|$)/u,"hey alex")
 .replace(/^(?:हे|हैलो|हेलो|हाय) (?:एनी|अनी)(?=\s|$)/u,"hey ani")
 .replace(/(^| )(?:गाना|गाने|गाना प्ले) (?:लगा दे|लगाओ|बजाओ|चला दो|बजा दो|चला दे)$/u,"$1gaana laga de")
 .replace(/(^| )(?:आज की न्यूज़ सुनाओ|आज की न्यूज सुनाओ|न्यूज़ बताओ|न्यूज बताओ)$/u,"$1news batao")
 .replace(/(^| )यूट्यूब खोलो$/u,"$1open youtube")
 .replace(/(^| )(?:बंद करो|रुको|बस करो|स्टॉप)$/u,"$1stop");
}
module.exports.speechText=speechText;
// A near miss may request clarification but cannot authorize an action.
function hearingCheck(raw, persona) {
 const heard=speechText(raw).replace(/[.,!?]/g,"").replace(/\s+/g," ");
 if(persona==="alex" && /^hey (?:a ?lex|lex) open you (?:door|do|too)$/.test(heard)){
   return "Did you mean YouTube? Say open YouTube or cancel.";
 }
}
module.exports.hearingCheck=hearingCheck;
