// Local support only. Never dispatch an action from a help request.
const topics = [
  [/\b(mic|microphone|listening|sun nahi|sun nhi|sun nhe|wake word)\b/, "Check the mic indicator. If it is off, enable hands-free listening and allow desktop microphone access in Windows Privacy settings. Say Hey Alex and check the transcript.", "Mic indicator dekho. Mic off hai toh hands-free chalu karo aur Windows Privacy settings mein desktop mic access allow karo. Hey Alex bolkar transcript dekho."],
  [/\b(youtube|music|spotify|song|playback|gaana|gana)\b/, "Try Hey Alex, play Kesariya on YouTube. Then say Hey Alex, play second video or Hey Alex, next song. If the title changes without sound, check the player and Windows volume mixer.", "Hey Alex, play Kesariya on YouTube bolo. Phir Hey Alex, dusra video chalao bolo. Title badle par awaaz na aaye toh player aur Windows volume mixer dekho."],
  [/\b(login|log in|sign in|signup|sign up|password|account)\b/, "Open Profile and sign in with your email and password. Use sign up for a new account. Never share your password or verification code in chat.", "Profile mein email aur password se sign in karo. Naye account ke liye sign up karo. Chat mein password ya OTP mat bhejo."],
  [/\b(volume|sound|awaz|awaaz|awaj)\b/, "Try Hey Alex, volume up or Hey Alex, volume down. Check the selected Windows output device if audio is missing.", "Hey Alex, volume up ya volume down bolo. Awaaz na aaye toh Windows output device check karo."]
];
module.exports = function help(input) {
  const q=String(input).toLowerCase().replace(/[,.!?]+/g," ").trim().replace(/\s+/g," ").replace(/^(hey|hi|hello|okay|ok) (alex|ani) /,"");
  const hindi = /\b(?:nhe|nahi|nhi|galat|kar|raha|hai|sunta|sunraha|hara)\b/.test(q);
  if(/^(?:mic|microphone|alex|ani|app) (?:is )?(?:not (?:hearing me|listening)|(?:nahi|nhi|nhe) (?:sunraha|sun raha|sunta|chal raha)|galat sunta)(?: hai| ha)?$/.test(q))
    return hindi?"Voice Orb mein Test mic dabao aur signal dekho. Signal na mile toh Enable Hey Alex dabao. Signal hai par naam galat hai toh Music Dictionary mein spelling save karo.":"Open Voice Orb and test the mic. If no readings arrive, enable Hey Alex. If a song name is wrong, save it in Music Dictionary.";
  if(/^(?:song|music|gaana|gana|video|youtube) (?:is )?(?:not (?:playing|changing)|(?:play |change )?(?:nahi|nhi|nhe) (?:ho raha|hora|chal raha|baj raha|hua|chala))(?: hai| ha)?$/.test(q))
    return hindi?"Music page par player ka status dekho. Error aaye toh Retry video dabao. Gaana badalne ke liye Next video dabao.":"Check the player status on Music. Use Retry video after an error or Next video to switch results.";
  const explicit=/^(?:alexai |app )?(?:help|support|madad)(?:$| (?:with |for )?(?:mic|microphone|music|youtube|song|login|spotify|sound|volume|playback|account|password)$)/.test(q);
  if(!explicit && !/\b(?:how (?:do i|can i|to)|not working|won't play|kaise|nahi chal raha|nhe chal raha|help$|madad$)\b/.test(q))return;
  const topic=topics.find(([re])=>re.test(q));
  const hi=/\b(kaise|nahi|nhe|madad|gaana|awaz|awaaz)\b/.test(q);
  if(topic)return topic[hi?2:1];
  if(explicit)return hi?"Mic, music, login ya volume ke liye madad maango.":"Ask for mic help, music help, login help or volume help.";
};