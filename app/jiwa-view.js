const $ = (id) => document.getElementById(id),
  all = (q) => document.querySelectorAll(q);
const icons = {
  home: "M3 10 12 3 21 10V21H15V14H9V21H3Z",
  mic: "M9 6a3 3 0 0 1 6 0v5a3 3 0 0 1-6 0ZM5 10a7 7 0 0 0 14 0M12 17v4",
  link: "M9 14l6-6M7 10l-2 2a5 5 0 0 0 7 7l2-2M10 7l2-2a5 5 0 0 1 7 7l-2 2",
  clock: "M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0M12 7v5l4 2",
  float: "M2 5h20v14H2ZM11 11h8v5h-8Z",
  settings:
    "M3 7h4m4 0h10M3 17h10m4 0h4M7 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  arrow: "M12 20V4M5 11l7-7 7 7",
};
for (const i of all("[data-icon]"))
  i.innerHTML =
    '<svg viewBox="0 0 24 24"><path d="' + icons[i.dataset.icon] + '"/></svg>';
for (let i = 0; i < 5; i++) $("wave").append(document.createElement("b"));
let modeChosen = false;
let current = {},
  toastTimer,
  lab = false,
  dictating = false;
function tab(id) {
  if(id==="news" && !$("newsList").dataset.loaded){$("newsList").dataset.loaded="1";$("newsRead").click();}
  if(id==="weather" && $("tempNow").textContent==="Weather")$("alexWeather").click();
  for (const s of all("section")) s.hidden = s.id !== id;
  for (const b of all("nav button"))
    b.classList.toggle("selected", b.dataset.tab === id);
}
function toast(msg) {
  $("toast").hidden = false;
  $("toast").textContent = msg;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => ($("toast").hidden = true), 4500);
}
function mode() {
  const name=current.persona==="ani"?"Ani":"Alex";
  const live = $("mode").value === "live";
  $("modeInfo").textContent = live
    ? 'Say "Hey '+name+'"'
    : "Only the listed commands run. No cloud audio. After 15 seconds of silence, say Hey "+name+" again.";
}
function paintUpdate(d) {
  const { phase, version, percent } = d.update || {};
  const button = $("upgrade");
  const labels = {
    checking: "Checking…",
    available: "Install & restart",
    downloading: "Downloading " + percent + "%",
    installing: "Restarting…",
    waiting: "Restart to update",
    manual: "View release ↗",
    retry: "Retry install",
    offline: "Retry check",
  };
  const label = labels[phase] || "Check for updates";
  const downloading = phase === "downloading";
  const box = $("updates");
  box.dataset.phase = phase || "idle";
  button.setAttribute("aria-label", label);
  button.disabled = ["checking", "downloading", "installing"].includes(phase);
  button.classList.toggle("new", !!version && !button.disabled);
  const titles = {
    current: "Up to date",
    offline: "Could not connect",
    retry: "Update failed",
    waiting: "Ready to restart",
    available: "Update available",
    manual: "Manual update",
    checking: "Checking for updates…",
    installing: "Restarting Jiwa…",
    downloading: "Downloading update",
  };
  const hints = {
    available: "Click to install and restart Jiwa.",
    current: "Click to check again.",
    waiting: "End your session, then click to restart.",
    downloading:
      "Alex will restart after the download unless a session is active.",
    offline: "Check your connection and click to retry.",
    retry: "Click to retry the installation.",
    manual: "Click to open the release page.",
  };
  $("release").textContent = titles[phase] || label;
  $("updatePercent").textContent = downloading ? percent + "%" : "";
  $("updateBar").hidden = !downloading;
  $("updateBar").value = percent || 0;
  $("updateHint").textContent =
    "Jiwa " +
    (version || d.version) +
    (hints[phase] ? " · " + hints[phase] : "");
  $("daily").checked = d.daily && d.packaged;
  $("daily").parentElement.hidden = !d.packaged;
}
$("upgrade").onclick = () => {
  const version = current?.update?.version;
  return version ? action("install", version) : action("scan");
};
$("daily").onchange = () => action("daily", $("daily").checked);
function paint(d) {
  if (!d || typeof d.wake !== "string") return;
  const name=d.persona==="ani"?"Ani":"Alex";
  const changed=document.body.dataset.persona!==name.toLowerCase();
  document.body.dataset.persona=name.toLowerCase();
  if(changed || /^Try Hello /.test($("lastWords").textContent)) $("lastWords").textContent="Try Hello "+name;
  $("enableLocalMic").textContent=(d.wake==="off"?"Enable ":"Turn off ")+"Hey "+name+" on this device";
  $("personaToggle").textContent=name.toUpperCase()+" / Switch";
  paintUpdate(d);
  $("routine").checked = d.review === "never";
  $("routine").disabled = !!d.active;
  $("spaceCard").hidden = !d.spaceSupported;
  $("desktopCard").hidden = d.provider === "minicpm";
  for (const id of ["spaceShortcuts", "shareDesktop"]) {
    $(id).disabled = !!d.active;
    $(id).checked = !!d[id];
  }
  $("chooseFile").disabled = !!d.active;
  $("forgetFile").disabled = !!d.active;
  $("showFile").disabled = !!d.active;
  $("showFile").hidden = $("forgetFile").hidden = !d.taskFile;
  $("taskFile").textContent =
    d.taskFile ||
    "Saved screenshots and chosen files appear here until you clear them or quit.";
  $("routineInfo").textContent =
    d.review === "never"
      ? "Hands-free is on. Jiwa never asks for approval and fixes its own mistakes. Press Esc to stop."
      : "Jiwa asks before some actions. Turn on hands-free to let it do everything you ask.";
  $("analyticsCard").hidden = !d.analyticsSupported;
  $("analytics").checked = !!d.analyticsEnabled;
  if(current.wake!==d.wake)void pilot.send("voice-ui",d.wake);
  current = d;
  const names = {
    gemini: "Gemini Live",
    api: "OpenAI Realtime",
    openai: "OpenAI",
    chatgpt: "ChatGPT via Codex",
    google: "Google Gemini",
    routerlive: "Gemini via OpenRouter",
    custom: "Custom endpoint",
    local: "Local commands",
  };
  $("model").textContent = $("provider").textContent =
    "AlexAI Cloud";
  $("detail").textContent = d.configured
    ? (d.model || "Default model") +
      " · " +
      (d.direct
        ? "Direct voice available"
        : "Text and screenshots · Local dictation")
    : "No API key required for built-in commands.";
  $("hotkey").textContent = d.shortcut || "Use the sidebar";
  for (const button of all('[data-op="bar"]')) {
    button.setAttribute("aria-pressed", String(!!d.barVisible));
    button.title = d.barVisible ? "Hide floating bar" : "Show floating bar";
  }
  $("review").textContent =
    "Approvals: " +
    ({
      all: "Clicks & keys",
      clicks: "Clicks",
      never: "Never (hands-free)",
      matters: "Sensitive actions",
    }[d.review] || "Settings");
  $("hands").hidden = d.review !== "never";
  // Hey Alex and local dictation use Windows speech; the Freefall test needs
  // the developer's Python environment.
  for (const el of all("[data-windows]")) el.hidden = d.windows === false;
  $("demo").hidden = !d.lab;
  if (typeof d.sound === "boolean") $("sound").checked = d.sound;
  // With a live voice model, Hey Alex should start the AI by default.
  if (
    false && !modeChosen &&
    d.direct &&
    $("mode").value !== "live" &&
    d.wake === "off"
  ) {
    $("mode").value = "live";
    mode();
  }
  for (const b of all("[data-theme]"))
    b.classList.toggle("selected", d.theme === b.dataset.theme);
  if (d.kind === "lab") lab = true;
  if (d.kind === "dictating") dictating = true;
  if (["stop", "error", "done", "dictated"].includes(d.kind)) {
    lab = false;
    dictating = false;
  }
  const wake = ["standby","awake","speaking","armed"].includes(d.wake),
    listening = d.voice || dictating || d.wake === "awake";
  $("privacy").textContent = d.wake === "recovering" ? "Mic reconnecting" : d.wake === "starting" ? "Mic starting" : listening ? "Mic on - Listening" : wake ? "MIC ON \u00b7 HEY "+name.toUpperCase() : "Mic off";
  $("privacy").classList.toggle("on", wake || listening);
  $("state").textContent = d.wake === "speaking" ? "Speaking…" : d.wake === "recovering" ? "Reconnecting microphone…" : d.wake === "starting" ? "Starting microphone..." : listening ? "Listening..." : d.active ? "Working..." : wake ? 'Say "Hey '+name+'"' : "What can I do for you?";
  $("hint").textContent = d.startingMic
    ? "Wait for Listening before speaking."
    : d.muted
      ? "Nothing you say reaches the AI. Tap Space once to unmute."
      : lab
        ? "Scripted offline session"
        : d.voice
          ? "Voice and screen sharing active"
          : dictating
            ? "Speak one English command."
            : d.wake === "awake"
              ? "Try “open calculator” or “scroll down”."
              : wake
                ? d.wake === "armed"
                  ? "Wake to start AI voice and screen sharing."
                  : "Follow up within 15 seconds without repeating Hey "+name+"."
                : "Type a command or use the microphone.";
  $("wave").classList.toggle("active", !!(listening || d.active || lab));
  const micModel =
    d.provider === "chatgpt" &&
    d.direct &&
    (d.chatAudioModels?.includes(d.model) ? d.model : d.chatAudioModels?.[0]);
  $("mic").title = micModel
    ? "Start voice and share screen with " + micModel
    : d.direct
      ? "Start AI voice and share screen"
      : "Dictate one English command";
  if (micModel && micModel !== d.model)
    $("detail").textContent = "Text: " + d.model + " · Voice: " + micModel;
  for (const b of all("[data-start]"))
    b.textContent = (wake ? 'Turn off "Hey ' : 'Enable "Hey ')+name+'"';
  $("mode").disabled = wake;
  $("liveReplies").checked = d.liveReplies !== false;
  if (d.kind === "heard") {
    $("hint").textContent = "Heard · " + d.text;
    return;
  }
  if (d.kind === "dictating" && d.text.startsWith("Say your"))
    $("hint").textContent = d.text;
  if (d.text) {
    const row = document.createElement("div"),
      time = document.createElement("time");
    row.textContent = d.text;
    row.className = d.kind;
    time.textContent = new Date().toLocaleTimeString("en-GB");
    row.append(time);
    $("feed").prepend(row);
    if ($("feed").children.length > 60) $("feed").lastChild.remove();
    $("latest").textContent = d.text + "  ›";
    if (d.kind === "error" || d.text.startsWith("Try open")) toast(d.text);
  }
}
async function action(op, data) {
  try {
    const d = await pilot.send(op, data);
    if (typeof d === "string") {
      toast(d);
      return false;
    }
    if (d) paint(d);
    return true;
  } catch {
    toast("Could not complete that action. Check Settings.");
    return false;
  }
}
pilot.watch(paint);
$("routine").onchange = async () => {
  await action("routine", $("routine").checked);
  await action("state");
};
for (const id of ["chooseFile", "showFile", "forgetFile"])
  $(id).onclick = () => action(id);
$("analytics").onchange = async () => {
  const box = $("analytics");
  box.disabled = true;
  try {
    if (!(await action("analytics", box.checked))) await action("state");
  } finally {
    box.checked = !!current.analyticsEnabled;
    box.disabled = false;
  }
};
let micMax=0,micSamples=0,micTimeout;
const micMeter=$("inputPeak"),micStats=$("micStats");
$("enableLocalMic").onclick=()=>action(current.wake && current.wake!=="off"?"wake-off":"enable-local-mic");
$("testInput").onclick=()=>{micMax=micSamples=0;$("micResult").textContent="Listening for 5 seconds...";setTimeout(()=>$("micResult").textContent=micSamples?"Peak "+micMax+"%":"No listener data",5000);};
let acknowledgement;
pilot.transcript((s) => {
  if(s==="ACK_STOP"){acknowledgement?.stop();return;}
  if(s.startsWith("ACK_AUDIO ")){
    acknowledgement?.stop();
    const {id,data}=JSON.parse(s.slice(10));
    const url=URL.createObjectURL(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:"audio/mpeg"}));
    const audio=new Audio(url);
    const clip=acknowledgement={stop(){
      audio.pause();URL.revokeObjectURL(url);
      if(clip===acknowledgement)acknowledgement=null;
    }};
    const signal=stage=>{
      if(clip!==acknowledgement)return;
      if(stage!=="playing")clip.stop();
      void pilot.send("cached-audio",{id,stage});
    };
    audio.onplaying=()=>signal("playing");
    audio.onended=()=>signal("ended");
    audio.onerror=()=>signal("failure");
    audio.play().catch(()=>signal("failure"));return;
  }
  if(s==="ALARMS_CHANGED"){showAlarms();return;}
  if(s.startsWith("VOICE_ACTION ")){
    const {action,value,id}=JSON.parse(s.slice(13));
    const report=ok=>pilot.send("voice-result",{id,ok});
    if(action==="note"){
      try{noteId=null;saveNote(value);report(JSON.parse(localStorage.getItem("alex-notes-v3"))[0]?.body===value);tab("notes");}catch{report(false);}
    }else if(action==="video"&&/^[A-Za-z0-9_-]{11}$/.test(value)){
      const status=$("ytStatus");
      const observer=new MutationObserver(()=>{
        const msg=status.textContent;
        if(/^(Playing|YouTube error|Playback unconfirmed|Player closed)/.test(msg)){
          observer.disconnect();report(msg.startsWith("Playing"));
        }
      });
      observer.observe(status,{childList:true,subtree:true,characterData:true});
      setTimeout(()=>observer.disconnect(),12000);
      tab("music");$("ytUrl").value="https://www.youtube.com/watch?v="+value;$("ytPlay").click();
    }else report(false);
    return;
  }
  if(s.startsWith("VOICE_REPLY ")){const d=JSON.parse(s.slice(12));for(const id of ["sideMessages","alexHistory"]){const h=$(id);if(!h)continue;if(h.textContent==="Start a conversation")h.textContent="";for(const [cls,value] of [["alex-user",d.question],["alex-reply",d.answer]]){const el=document.createElement("div");el.className=cls;el.textContent=value;h.append(el);}h.scrollTop=h.scrollHeight;}return;}

  if(s.startsWith("AGENT_GOAL ")){tab("agent");$("agentGoal").value=s.slice(11);$("agentPlan").click();return;}
  if(s==="NOTE_DELETE"){tab("notes");deleteNote();return;}
  if(s.startsWith("NOTE_SAVE ")){noteId=null;saveNote(s.slice(10));tab("notes");return;}
  if(s.startsWith("PERSONA ")){action("state");return;}
  if(s.startsWith("MICLEVEL ")){const n=Number(s.split(" ")[1]);if(micMeter)micMeter.value=n;if(micStats)micStats.textContent="Mic "+n+"%";$("signal").value=n;$("micNow").textContent="Mic "+n+"%";micMax=Math.max(micMax,n);micSamples++;clearTimeout(micTimeout);micTimeout=setTimeout(()=>{if(micMeter)micMeter.value=0;if(micStats)micStats.textContent="No recent listener data";$("signal").value=0;$("micNow").textContent="Waiting for audio";},4000);return;}
  if(s.startsWith("LOCAL_HEARD ")||s==="ARMED_LOCAL"){$("lastWords").textContent=s==="ARMED_LOCAL"?"Listening - say your command":"Heard: "+s.slice(12);return;}
  if(s.startsWith("MEDIA_CONTROL ")){window.alexEmbeddedControl?.(s.slice(14));return;}
  if(s==="MEDIA_CLOSE"){$("ytStop").click();return;}
  if(s.startsWith("MEDIA_VIDEO ")){const id=s.slice(12);if(/^[A-Za-z0-9_-]{11}$/.test(id)){tab("music");$("ytUrl").value="https://www.youtube.com/watch?v="+id;$("ytPlay").click();}return;}
  if(s.startsWith("TRANSCRIPT ")||s.startsWith("MICERROR ")){return;}

  tab("home");
  $("prompt").value = s;
  $("prompt").focus();
});
for (const b of all("[data-tab]")) b.onclick = () => tab(b.dataset.tab);
for (const b of all("[data-op]")) b.onclick = () => action(b.dataset.op);
for (const b of all("[data-theme]"))
  b.onclick = () => action("theme", b.dataset.theme);
for (const b of all("[data-text]"))
  b.onclick = () => {
    $("prompt").value = b.dataset.text;
    $("prompt").focus();
  };
const dialog = document.querySelector("dialog:not(#paletteDialog):not(#vipDialog)");
  for (const b of all("[data-start]")) b.onclick=()=>action(current.wake && current.wake!=="off"?"wake-off":"enable-local-mic");
$("cancel").onclick = () => dialog.close();
$("allow").onclick = () => {
  dialog.close();
  tab("home");
  if($("mode").value!=="live")localStorage.setItem("alex-mic-consent","yes"); action("wake", $("mode").value);
};
$("mode").onchange = () => {
  modeChosen = true;
  mode();
};
$("sound").onchange = () => action("sound", $("sound").checked);
mode();
$("speak").onchange = () => action("speak", $("speak").checked);
for (const id of ["spaceShortcuts", "shareDesktop"])
  $(id).onchange = async () => {
    if (!(await action(id, $(id).checked))) $(id).checked = !!current[id];
  };
$("liveReplies").onchange = () =>
  action("liveReplies", $("liveReplies").checked);
$("copy").onclick = async () => {
  try {
    await navigator.clipboard.writeText("http://localhost:11434/v1");
    toast("Copied http://localhost:11434/v1");
  } catch {
    toast("http://localhost:11434/v1");
  }
};
$("clear").onclick = () => {
  $("feed").replaceChildren();
  $("latest").textContent = "View activity";
};
document.querySelector("form").onsubmit = async (e) => {
  e.preventDefault();
  const v = $("prompt").value;
  if (v.trim() && (await action("send", v)) && $("prompt").value === v)
    $("prompt").value = "";
};
document.onkeydown = (e) => {
  if (e.key === "Escape" && !dialog.open) action("stop");
};
action("state");
for (const b of all("[data-command]")) b.onclick = () => action("send", b.dataset.command);
async function showAlarms(){
 const entries=await alexCall("alarm-list");
 if(!Array.isArray(entries))return;
 $("alarmStatus").textContent=entries.length?entries.map(x=>new Date(x.at).toLocaleString()).join(" · "):"No alarms";
 $("alarmCancel").disabled=!entries.length;
 $("alarmCancel").textContent="Cancel next alarm";
}
async function scheduleTimer(n){
 if(!Number.isInteger(n)||n<1||n>1440)throw Error("Enter 1–1440 whole minutes.");
 const saved=await alexCall("alarm-add",n);
 if(!saved?.id)throw Error("Could not save timer");
 await showAlarms();
}
$("alarmStart").onclick=()=>scheduleTimer(Number($("alarmMinutes").value)).catch(e=>toast(e.message));
$("alarmCancel").onclick=async()=>{const entries=await alexCall("alarm-list");if(entries?.length)await alexCall("alarm-delete",entries[0].id);await showAlarms();};
showAlarms();
window.addEventListener("focus",showAlarms);
async function alexCall(op,data){return pilot.send(op,data);}
async function alexAuth(signup){const password=$("alexPassword").value;$("alexPassword").value="";const d=await alexCall("alex-auth",{email:$("alexEmail").value,password,signup});$("alexAuthStatus").textContent=d.error||d.message;}
$("alexLogin").onclick=()=>alexAuth(false);
$("alexSignup").onclick=()=>alexAuth(true);
$("alexLogout").onclick=async()=>{await alexCall("alex-logout");$("alexAuthStatus").textContent="Signed out";$("alexDeviceList").replaceChildren();};
$("alexAsk").onclick=async()=>{$("alexAnswer").textContent="Thinking...";const d=await alexCall("alex-chat",$("alexQuestion").value);$("alexAnswer").textContent=d.error||d.answer;};

$("alexDevices").onclick=async()=>{const d=await alexCall("alex-devices");const list=$("alexDeviceList");list.replaceChildren();if(d.error){list.textContent=d.error;return;}if(!d.devices.length){list.textContent="No registered devices";return;}for(const dev of d.devices){const row=document.createElement("p");row.textContent=dev.name+" ";for(const value of [true,false]){const b=document.createElement("button");b.textContent=value?"On":"Off";b.onclick=async()=>{const r=await alexCall("alex-control",{deviceId:dev.id,action:"power",value});toast(r.error||"Command submitted");};row.append(b);}const spec={light:["brightness",0,100],fan:["speed",1,5],ac:["temperature",18,30]}[dev.kind];if(spec){const slider=document.createElement("input");slider.type="range";slider.min=spec[1];slider.max=spec[2];slider.setAttribute("aria-label",spec[0]);slider.onchange=async()=>{const r=await alexCall("alex-control",{deviceId:dev.id,action:spec[0],value:Number(slider.value)});toast(r.error||"Command submitted; device confirmation pending");};row.append(slider);}list.append(row);}};
 $("alexChatLogin").onclick=()=>document.querySelector("[data-tab=models]").click();
$("alexGoogle").onclick=()=>{$("alexAuthStatus").textContent="Google sign-in requires OAuth provider configuration. Email and password are available."};
$("alexNotes").value=localStorage.getItem("alex-notes")||"";
$("alexSaveNote").onclick=()=>{localStorage.setItem("alex-notes",$("alexNotes").value);toast("Note saved locally");};
$("alexAsk").onclick=async()=>{const q=$("alexQuestion").value.trim();if(!q)return;const h=$("alexHistory");const u=document.createElement("div");u.className="alex-user";u.textContent=q;h.append(u);$("alexQuestion").value="";$("alexAnswer").textContent="Thinking...";try{const d=await alexCall("alex-chat",q);const a=document.createElement("div");a.className="alex-reply";a.textContent=d.error||d.answer;h.append(a);$("alexAnswer").textContent="";}catch(e){$("alexAnswer").textContent=e.message;}};
new MutationObserver(()=>{$("alexVoicePhase").textContent=$("privacy").textContent;}).observe($("privacy"),{childList:true,subtree:true,characterData:true});
$("personaToggle").onclick=async(e)=>{e.preventDefault();e.stopPropagation();const next=document.body.dataset.persona==="ani"?"alex":"ani";await action("alex-persona",next);};
$("privacy").onclick=()=>action(current.wake && current.wake!=="off"?"wake-off":"enable-local-mic");
const themes={"Midnight Navy":["#070B19","#142139b8","#eaf7ff","#12334b"],"Deep Obsidian Black":["#08090c","#191b22cc","#eeeeff","#252735"],"Cyber Slate Dark":["#18232e","#273849cc","#eaf7ff","#344c60"],"Frosted Light Mode":["#e8f1fa","#ffffffcc","#172a42","#b9d9ee"],"Pure OLED Dark":["#000000","#101010dd","#ffffff","#101820"]};
const accents={"Cyan-Violet":["#00e5ff","#aa73ff"],"Emerald-Teal":["#36efa0","#00bfc7"],"Sunset Gold-Amber":["#ffd36a","#ff8730"],"Ruby-Crimson":["#ff5577","#b91e58"],"Electric Blue":["#4199ff","#635bff"]};
function applyPalette(){const t=themes[$("themePick").value]||themes["Midnight Navy"],a=accents[$("accentPick").value]||accents["Cyan-Violet"];for(const [k,v] of Object.entries({"--surface":t[0],"--glass":t[1],"--fg":t[2],"--glow":t[3],"--orbA":a[0],"--orbB":a[1],"--bg":t[0],"--rail":t[1],"--ink":t[2],"--accent":a[0]}))document.body.style.setProperty(k,v,"important");localStorage.setItem("alex-theme",$("themePick").value);localStorage.setItem("alex-accent",$("accentPick").value);}
$("themePick").value=localStorage.getItem("alex-theme")||"Midnight Navy";$("accentPick").value=localStorage.getItem("alex-accent")||"Cyan-Violet";$("themePick").onchange=$("accentPick").onchange=applyPalette;applyPalette();$("palette").onclick=()=>$("paletteDialog").showModal();$("paletteDone").onclick=()=>$("paletteDialog").close();
$("sideSend").onclick=async()=>{const q=$("sideQuestion").value.trim();if(!q)return;$("sideQuestion").value="";const u=document.createElement("p");u.className="alex-user";u.textContent=q;$("sideMessages").append(u);try{const d=await alexCall("alex-chat",q);const r=document.createElement("p");r.className="alex-reply";r.textContent=d.error||d.answer;$("sideMessages").append(r);}catch(e){toast(e.message);}};
$("sideClose").onclick=async()=>{const d=await alexCall("alex-close-youtube");if(d.ok){mediaTitle.textContent="Nothing playing";mediaInfo.textContent="";mediaProgress.value=0;}toast(d.message);};
const canvas=$("orbCanvas"),ctx=canvas.getContext("2d");let orbTime=0;function drawOrb(ms){if(document.hidden||$("home").hidden||ms-orbTime<40){requestAnimationFrame(drawOrb);return}orbTime=ms;const t=ms/1000,st=getComputedStyle(document.body),a=st.getPropertyValue("--orbA").trim(),b=st.getPropertyValue("--orbB").trim();ctx.clearRect(0,0,480,480);const g=ctx.createLinearGradient(70,100,410,380);g.addColorStop(0,a);g.addColorStop(1,b);ctx.strokeStyle=g;ctx.shadowColor=a;ctx.shadowBlur=0;for(let j=0;j<20;j++){ctx.beginPath();for(let i=0;i<=180;i++){const z=i*Math.PI/90,r=164+Math.min(24,$("signal").value*.6)+18*Math.sin(z*3+t*1.6+j*.19)+9*Math.cos(z*5-t+j*.23),x=240+Math.cos(z)*r,y=240+Math.sin(z)*r*Math.cos(j*.055)+Math.sin(z*2+t+j*.2)*22;if(i===0)ctx.moveTo(x,y);else ctx.lineTo(x,y);}ctx.globalAlpha=.54+j*.02;ctx.stroke();}ctx.globalAlpha=1;requestAnimationFrame(drawOrb);}requestAnimationFrame(drawOrb);
$("paletteSettings").onclick=()=>$("paletteDialog").showModal();
const mediaTitle=$("mediaTitle"),mediaInfo=document.createElement("p"),mediaProgress=document.createElement("progress");mediaProgress.max=1;mediaProgress.value=0;mediaProgress.style.width="100%";mediaTitle.after(mediaInfo,mediaProgress);
mediaTitle.textContent="Nothing playing";
async function refreshMedia(){try{const d=await alexCall("alex-media-state");if($("ytPlayer").firstElementChild)return;mediaTitle.textContent=d.available?d.title:"Nothing playing";const art=document.querySelector(".mediaArt");if(art){art.replaceChildren();if(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(d.artwork||"")){const img=document.createElement("img");img.src=d.artwork;img.alt="Current media artwork";img.style.cssText="width:100%;max-height:130px;object-fit:contain;border-radius:8px";art.append(img);}else art.textContent="♫";}mediaInfo.textContent=d.available?[d.artist,d.status].filter(Boolean).join(" � "):"";mediaProgress.max=d.duration>0?d.duration:1;mediaProgress.value=Math.max(0,d.position||0);}catch{}finally{setTimeout(refreshMedia,1500);}}refreshMedia();
for(const b of document.querySelectorAll("#alexRight [data-command],#music [data-command]")){const map={"play pause":"toggle","next track":"next","previous track":"previous","volume up":"volumeup","volume down":"volumedown"};const op=map[b.dataset.command];if(op)b.onclick=async()=>{const d=await alexCall("alex-media-action",op);if(!d.ok)toast("Media action unavailable");};}
function youtubeId(value){try{const u=new URL(value);if(u.protocol!=="https:")return null;const id=u.hostname==="youtu.be"?u.pathname.slice(1):["www.youtube.com","youtube.com","m.youtube.com"].includes(u.hostname)&&u.pathname==="/watch"?u.searchParams.get("v"):null;return /^[A-Za-z0-9_-]{11}$/.test(id||"")?id:null;}catch{return null;}}
{
 const el=id=>document.getElementById(id), status=el("ytStatus"), host=el("ytPlayer");
 const origin="https://www.youtube-nocookie.com";
 let current=null,timer,probe,last="",retried=false;
 window.alexEmbeddedControl=op=>{if(!current)return;if(op==="next"||op==="previous")choose(op==="next"?1:-1);else command(op==="pause"?"pauseVideo":op==="resume"?"playVideo":status.textContent.startsWith("Playing")?"pauseVideo":"playVideo");};
 function clear(){clearTimeout(timer);clearInterval(probe)}
 function stop(){clear();current=null;host.replaceChildren();status.textContent="Player closed.";mediaTitle.textContent="Nothing playing";mediaInfo.textContent="";mediaProgress.value=0;alexCall("yt-release")}
 function post(msg){current?.contentWindow?.postMessage(JSON.stringify(msg),origin)}
 function command(func){post({event:"command",func,args:[]})}
 function play(id){
   if(!/^[A-Za-z0-9_-]{11}$/.test(id||"")){status.textContent="Enter a valid YouTube video link.";return}
   $("localAudio").pause();clear();last=id;retried=false;
   const frame=current=document.createElement("iframe");
   frame.title="YouTube player";frame.width="100%";frame.height="320";
   frame.allow="autoplay; encrypted-media; fullscreen; picture-in-picture";frame.allowFullscreen=true;
   frame.src=origin+"/embed/"+id+"?autoplay=1&enablejsapi=1&playsinline=1";
   el("ytUrl").value="https://www.youtube.com/watch?v="+id;
   status.textContent="Connecting to YouTube...";mediaTitle.textContent="Connecting to YouTube...";mediaInfo.textContent="";mediaProgress.value=0;host.replaceChildren(frame);
   alexCall("yt-current",id);
   probe=setInterval(()=>post({event:"listening",id:1,channel:"widget"}),350);
   timer=setTimeout(()=>{clear();status.textContent="Playback unconfirmed. Press Play in the video or retry."},9000);
 }
 window.addEventListener("message",e=>{
   if(!current||e.origin!==origin||e.source!==current.contentWindow)return;
   let d;try{d=typeof e.data==="string"?JSON.parse(e.data):e.data}catch{return}
   if(d?.event==="onError"){clear();status.textContent="YouTube error "+String(d.info)+". Try Next.";return}
   if(!["infoDelivery","initialDelivery","onStateChange"].includes(d?.event))return;
   const state=d.event==="onStateChange"?d.info:d.info?.playerState;
   if(!Number.isInteger(state))return;
   clearInterval(probe);
   if(state===-1&&!retried){retried=true;command("playVideo");return}
   if(![0,1,2,3,5].includes(state))return;
   if(state!==3)clearTimeout(timer);
   const title=d.info?.videoData?.title;
   if(title)current.title=String(title).slice(0,180);
   mediaTitle.textContent=current.title;mediaInfo.textContent=[d.info?.videoData?.author,({0:"Ended",1:"Playing",2:"Paused",3:"Buffering",5:"Ready"})[state]].filter(Boolean).join(" - ");
   status.textContent=({0:"Ended",1:"Playing",2:"Paused",3:"Buffering",5:"Ready"})[state]+" - "+current.title;
 });
 el("ytStop").onclick=stop;
 el("ytPlay").onclick=()=>play(youtubeId(el("ytUrl").value));
 el("ytRetry").onclick=()=>play(last||youtubeId(el("ytUrl").value));
 el("ytToggle").onclick=()=>{if(current)command(status.textContent.startsWith("Playing")?"pauseVideo":"playVideo")};
 async function choose(step){
   const r=await alexCall("yt-step",step);
   if(r?.id)play(r.id);else status.textContent="No more results. Try a new search.";
 }
 el("ytPrev").onclick=()=>choose(-1);el("ytNext").onclick=()=>choose(1);
 el("ytSearch").onclick=async()=>{
   const q=el("ytQuery").value.trim();if(!q)return;
   el("ytSearch").disabled=true;status.textContent="Searching YouTube...";
   try{const r=await alexCall("yt-search",q);if(r?.id)play(r.id);else status.textContent="No video found."}
   catch{status.textContent="Search unavailable. Try again."}finally{el("ytSearch").disabled=false}
 };
 el("ytQuery").onkeydown=e=>{if(e.key==="Enter"){e.preventDefault();el("ytSearch").click()}};
}


{
 document.body.classList.add("studio");
 function look(bright){
   document.body.classList.toggle("bloom",bright);
   if(bright){
     for(const [k,val] of Object.entries({surface:"#eef2ff",fg:"#18264b",glass:"#ffffffee",glow:"#cedcff",orbA:"#0075bf",orbB:"#713df0",accent:"#315edb",ink:"#18264b",rail:"#ffffff",bg:"#eef2ff",muted:"#435787"}))document.body.style.setProperty("--"+k,val,"important");
   }else{document.body.style.removeProperty("--muted");applyPalette()}
   $("switchLook").textContent=bright?"Night":"Daylight";
   localStorage.setItem("a3-look",bright?"day":"night");
 }
 look(localStorage.getItem("a3-look")==="day");
 $("switchLook").onclick=()=>look(!document.body.classList.contains("bloom"));
 for(const key of ["themePick","accentPick"])$(key).addEventListener("change",()=>look(false));
 $("micQuick").onclick=()=>{tab("voice");$("testInput").scrollIntoView({block:"center"});$("testInput").click()};
 $("quickSearch").onclick=()=>{tab("music");$("music").scrollTop=0};
 $("quickPC").onclick=()=>tab("pc");
 $("quickWeather").onclick=()=>tab("weather");
 $("quickChat").onclick=()=>tab("chat");
 $("quickNotes").onclick=()=>tab("notes");
 let sequence=0;
 async function forecast(){
   const city=$("alexCity").value.trim()||"local",id=++sequence;
   $("skyPlace").textContent=city;$("tempNow").textContent="Updating...";$("skyInfo").textContent="";$("alexForecast").textContent="";
   let timer;
   try{
     const d=await Promise.race([alexCall("alex-weather",city),new Promise((_,reject)=>timer=setTimeout(()=>reject(Error("Weather timed out. Try again.")),12000))]);
     if(sequence!==id)return;
     if(d.error||!Number.isFinite(d.temperature_2m))throw Error(d.error||"Weather unavailable");
     $("skyPlace").textContent=d.city+", "+d.country;$("tempNow").textContent=Math.round(d.temperature_2m)+" \u00b0C";
     $("skyInfo").textContent="Humidity "+d.relative_humidity_2m+"%    /    Wind "+d.wind_speed_10m+" km/h";
     $("alexForecast").textContent="Updated "+new Date().toLocaleTimeString();
   }catch(e){if(id===sequence){$("tempNow").textContent="Unavailable";$("skyInfo").textContent=e.message}}
   finally{clearTimeout(timer)}
 }
 $("alexWeather").onclick=forecast;
 $("alexCity").onkeydown=e=>{if(e.key==="Enter")forecast()};
 document.querySelectorAll("#cityRow button").forEach(b=>b.onclick=()=>{$("alexCity").value=b.textContent;forecast()});
}

{
 const player=$("localAudio"),files=$("localFiles"),title=$("localTitle");
 let tracks=[],index=-1,url;
 function renderQueue(){const list=$("localQueue");list.replaceChildren();tracks.forEach((file,i)=>{const li=document.createElement("li"),b=document.createElement("button");b.textContent=(i===index?"Playing: ":"")+file.name;b.onclick=()=>select(i);li.append(b);list.append(li);});}
 function clearTrack(){
   player.pause();player.removeAttribute("src");player.load();
   if(url)URL.revokeObjectURL(url);url=null;
 }
 function select(n){
   if(!tracks.length){title.textContent="Choose audio files first.";return}
   clearTrack();index=(n+tracks.length)%tracks.length;
   if($("ytPlayer").firstElementChild)$("ytStop").click();
   url=URL.createObjectURL(tracks[index]);player.src=url;
   title.textContent=(index+1)+" / "+tracks.length+"   "+tracks[index].name;renderQueue();
   player.play().catch(()=>{if(player.error)title.textContent="File unavailable. Try Next."});
 }
 files.onchange=()=>{if(!files.files.length)return;const empty=!tracks.length;tracks.push(...Array.from(files.files));files.value="";if(empty)select(0);else renderQueue()};
 $("localNext").onclick=()=>select(index+1);
 $("localPrev").onclick=()=>select(index-1);
 $("localClear").onclick=()=>{clearTrack();tracks=[];index=-1;files.value="";renderQueue();title.textContent="Choose songs from this PC"};
 player.onended=()=>{if(index+1<tracks.length)select(index+1)};
 window.addEventListener("pagehide",clearTrack);
}
// Phase 3: reuse existing authenticated chat IPC.
let quiz=[],quizIndex=0,quizScore=0;
async function study(quizMode){const q=$("studyQuestion").value.trim();if(!q)return;const out=$("studyAnswer");out.textContent="Thinking...";$("quizReply").hidden=$("quizNext").hidden=true;try{const d=await alexCall("alex-chat",$("studySubject").value+": "+(quizMode?"Return only JSON array of exactly three objects with question, answer, explanation strings for this topic: ":"Explain step by step, with examples: ")+q);if(d.error){$("studyLogin").hidden=!/sign in|auth/i.test(d.error);throw Error(d.error);}if(!quizMode){out.textContent=d.answer;return;}quiz=JSON.parse(d.answer.replace(/^\s*```(?:json)?|\`\`\`\s*$/g,"").trim());if(!Array.isArray(quiz)||quiz.length!==3||!quiz.every(x=>typeof x.question==="string"&&typeof x.answer==="string"&&typeof x.explanation==="string"))throw Error("Quiz format invalid. Try again.");quizIndex=quizScore=0;out.textContent=quiz[0].question;$("quizReply").hidden=$("quizNext").hidden=false;}catch(e){out.textContent=e.message;}}
$("studyAsk").onclick=()=>study(false);$("studyQuiz").onclick=()=>study(true);
$("quizNext").onclick=()=>{const x=quiz[quizIndex],r=$("quizReply").value.trim();if(!x||!r)return;if(r.toLowerCase()===x.answer.trim().toLowerCase())quizScore++;$("quizReply").value="";quizIndex++;$("studyAnswer").textContent="Expected: "+x.answer+"\n"+x.explanation+"\n\n"+(quiz[quizIndex]?quiz[quizIndex].question:"Quiz complete. Exact matches: "+quizScore+"/3");if(quizIndex===3)$("quizReply").hidden=$("quizNext").hidden=true;};
$("supportLogin").onclick=$("studyLogin").onclick=()=>tab("models");
$("supportAsk").onclick=async()=>{const q=$("supportQuestion").value.trim();if(!q)return;const out=$("supportAnswer");$("supportLogin").hidden=true;out.textContent="Thinking...";const local=/mic|wake word/i.test(q)?"Open Voice Orb, enable hands-free listening and check Windows microphone privacy permissions. Test the mic signal before speaking.":/smart|pair|device/i.test(q)?"Open Smart Home. Local profiles are not paired devices. Connect a supported cloud bridge and sign in to refresh registered appliances.":/vip|free limit/i.test(q)?"VIP plans are a preview. No payment or activation is available yet. Local commands remain available; cloud AI requires sign-in.":/login|password|email/i.test(q)?"Open Profile / Login. Use email and password; verify your email after signup.":"";try{if(local){out.textContent=local;return;}const d=await alexCall("alex-chat","AlexAI troubleshooting support: "+q);if(d.error)throw Error(d.error);out.textContent=d.answer;}catch(e){out.textContent="Offline help: Try the Voice Orb, Smart Home, Music or Profile tabs. For other questions, sign in to use cloud AI."; $("supportLogin").hidden=false;}};

$("newsRead").onclick=async()=>{const el=$("newsList");el.textContent="Loading...";try{const d=await alexCall("alex-news",{region:$("newsRegion").value,language:newsLanguage.value});el.replaceChildren();if(d.error)throw Error(d.error);for(const item of d.cards||[]){const card=document.createElement("article");for(const [tag,value] of [["h3",item.title],["small",[item.source,item.date,item.region].filter(Boolean).join(" | ")],["p",item.summary||"No summary supplied by feed"]]){const n=document.createElement(tag);n.textContent=value;card.append(n);}el.append(card);}}catch(e){el.textContent=e.message;}};
const noteDelete=document.createElement("button"),noteExport=document.createElement("button");
noteDelete.textContent="Delete selected note";noteExport.textContent="Export notes (JSON)";
$("noteNew").after(noteDelete,noteExport);
function deleteNote(){if(noteId===null){toast("Select a note to delete");return;}if(!window.confirm("Delete selected note?"))return;notes=notes.filter(n=>n.id!==noteId);localStorage.setItem("alex-notes-v3",JSON.stringify(notes));noteId=null;$("noteBody").value="";renderNotes();toast("Note deleted");}
noteDelete.onclick=deleteNote;
noteExport.onclick=async()=>{try{await navigator.clipboard.writeText(JSON.stringify(notes,null,2));toast("Notes backup copied as JSON");}catch{toast("Backup copy failed");}};
noteExport.textContent="Copy JSON backup";
const newsLanguage=document.createElement("select");for(const [value,label] of [["en","English"],["hi","Hindi"]]){const o=document.createElement("option");o.value=value;o.textContent=label;newsLanguage.append(o);}$("newsRegion").after(newsLanguage);
let notes=[];try{notes=JSON.parse(localStorage.getItem("alex-notes-v3")||"[]");}catch{}let noteId=null;
function renderNotes(){const el=$("noteList");el.replaceChildren();for(const n of notes.filter(n=>n.body.toLowerCase().includes($("noteSearch").value.toLowerCase()))){const b=document.createElement("button");b.textContent=n.body.slice(0,90);b.onclick=()=>{noteId=n.id;$("noteBody").value=n.body;};el.append(b);}}
function saveNote(body){if(!body.trim())return;const n={id:noteId||Date.now(),body};notes=[n,...notes.filter(x=>x.id!==n.id)];localStorage.setItem("alex-notes-v3",JSON.stringify(notes));noteId=null;$("noteBody").value="";renderNotes();}
$("noteSave").onclick=()=>saveNote($("noteBody").value);$("noteNew").onclick=()=>{noteId=null;$("noteBody").value="";};$("noteSearch").oninput=renderNotes;renderNotes();
function showVipBanner(){$("vipBanner").hidden=false;}
$("vipSidebar").onclick=showVipBanner;$("vipOpen").onclick=showVipBanner;$("vipDismiss").onclick=()=>{$("vipBanner").hidden=true;};$("vipExpand").onclick=()=>{$("vipBanner").hidden=true;$("vipDialog").showModal();};
$("vipDone").onclick=()=>$("vipDialog").close();

let localDevices=[];try{localDevices=JSON.parse(localStorage.getItem("alex-device-profiles")||"[]");}catch{}
function renderLocalDevices(){const list=$("localDeviceList");list.replaceChildren();for(const d of localDevices){const card=document.createElement("article");card.textContent=d.name+" | "+d.room+" | "+d.kind+" | "+d.protocol+" | Not paired";const b=document.createElement("button");b.textContent="Remove profile";b.onclick=()=>{localDevices=localDevices.filter(x=>x.id!==d.id);localStorage.setItem("alex-device-profiles",JSON.stringify(localDevices));renderLocalDevices();};card.append(b);list.append(card);}}
$("deviceAdd").onclick=()=>{const name=$("deviceName").value.trim();if(!name)return toast("Enter device name");localDevices.push({id:Date.now(),name,room:$("deviceRoom").value,kind:$("deviceKind").value,protocol:$("deviceProtocol").value});localStorage.setItem("alex-device-profiles",JSON.stringify(localDevices));$("deviceName").value="";renderLocalDevices();};renderLocalDevices();

let agentPlan=[],agentBusy=false;
$("agentPlan").onclick=()=>{if(agentBusy)return;const goal=$("agentGoal").value.trim();agentPlan=[];const study=goal.match(/(?:study|research|explain)\s+(.+?)(?=,|\band save\b|$)/i);if(study)agentPlan.push({kind:"study",label:"Generate study summary",arg:study[1]});if(study&&/save.*(?:note|summary)/i.test(goal))agentPlan.push({kind:"note",label:"Save generated summary to Notes"});const timer=goal.match(/(\d+)\s*[- ]?minute(?:s)?\s*(?:study\s*)?timer/i);if(timer&&Number(timer[1])>=1&&Number(timer[1])<=1440)agentPlan.push({kind:"timer",label:"Start "+timer[1]+" minute timer",arg:Number(timer[1])});if(/weather/i.test(goal))agentPlan.push({kind:"weather",label:"Get current city weather"});if(/news/i.test(goal))agentPlan.push({kind:"news",label:"Read national and local news"});if(/open youtube/i.test(goal))agentPlan.push({kind:"youtube",label:"Open YouTube player tab"});$("agentSteps").replaceChildren();for(const step of agentPlan){const p=document.createElement("p");p.textContent="Pending: "+step.label;$("agentSteps").append(p);}$("agentRun").disabled=!agentPlan.length;const info=document.createElement("p");info.textContent="Only listed actions will run. Unsupported requests, including room scenes and absolute volume, are not executed.";$("agentSteps").append(info);};
$("agentRun").onclick=async()=>{if(agentBusy||!agentPlan.length)return;agentBusy=true;$("agentRun").disabled=$("agentPlan").disabled=true;let summary="",count=0;try{for(const [i,step] of agentPlan.entries()){const row=$("agentSteps").children[i];row.textContent="Running: "+step.label;try{if(step.kind==="study"){const d=await alexCall("agent-study",step.arg);if(d.error||!d.answer)throw Error(d.error||"No summary");summary=d.answer;}else if(step.kind==="note"){if(!summary)throw Error("No summary");noteId=null;saveNote(summary);}else if(step.kind==="timer"){$("alarmMinutes").value=step.arg;await scheduleTimer(Number(step.arg));}else if(step.kind==="weather"){const d=await alexCall("alex-weather","local");if(d.error)throw Error(d.error);row.dataset.detail=d.city+": "+d.temperature_2m+" C";}else if(step.kind==="news"){const d=await alexCall("alex-news",{region:"both",language:"en"});if(d.error)throw Error(d.error);}else if(step.kind==="youtube"){tab("music");}row.textContent="Done: "+step.label+(row.dataset.detail?" | "+row.dataset.detail:"");count++;}catch(e){row.textContent="Failed: "+e.message;break;}}await alexCall("agent-speak",count+" of "+agentPlan.length+" approved steps completed.");}finally{agentBusy=false;$("agentPlan").disabled=false;}};

for(const b of $("agentPresets").querySelectorAll("button"))b.onclick=()=>{if(agentBusy)return;$("agentGoal").value=b.dataset.goal;$("agentPlan").click();};
for(const b of $("supportPresets").querySelectorAll("button"))b.onclick=()=>{$("supportQuestion").value=b.textContent;$("supportAsk").click();};
