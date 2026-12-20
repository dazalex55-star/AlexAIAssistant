// Called only after the listener's wake or active session check.
function interrupt(child,raw){
 if(!child)return true;
 if(!/^(?:(?:hey|hi|hello|okay|ok) (?:alex|ani)\b|(?:stop|stop speaking|chup ho jao|bas karo|close youtube|youtube band karo)$)/i.test(raw.trim()))return false;
 return child.exitCode!=null || child.killed || child.kill();
}
module.exports=interrupt;