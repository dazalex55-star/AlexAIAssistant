async function answer(q,cloud,history=[]){
 const hi=/[\u0900-\u097f]|\b(kya|kaise|batao|hota|hai|karo|lagade)\b/i.test(q);
 try{const d=await cloud("Reply briefly in the same language as the user: Hindi in Devanagari, Hinglish in Roman script, or English. Prior conversation: "+JSON.stringify(history.slice(-3))+" Current user: "+q);if(typeof d.answer!=="string"||!d.answer.trim())throw Error("Empty answer");return d.answer;}
 catch(e){

 const auth=/sign in|auth|unauthorized|jwt/i.test(String(e.message));
 const prefix=auth?(hi?"Cloud AI ke liye Profile mein sign in karein. ":"Sign in through Profile to use cloud AI. "):(hi?"Cloud AI abhi unavailable hai. ":"Cloud AI is currently unavailable. ");
 if(/photosynthesis|\u092a\u094d\u0930\u0915\u093e\u0936 \u0938\u0902\u0936\u094d\u0932\u0947\u0937\u0923/i.test(q))return prefix+(hi?"Offline help: Paudhe sunlight, water aur carbon dioxide se glucose banate hain aur oxygen chhodte hain.":"Offline help: Plants use sunlight, water and carbon dioxide to make glucose and release oxygen.");
 if(/\bjoke\b|chutkula/i.test(q))return prefix+"Offline joke: Why did the computer get cold? It left its Windows open.";
 return prefix+(hi?"Offline mein alarm, timer aur supported PC commands try karein.":"Offline, try alarms, timers and supported PC commands.");
 }}
module.exports={answer};
