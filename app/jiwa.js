const { BrowserWindow, ipcMain, app, shell } = require("electron");
const path = require("node:path"),
  fs = require("node:fs"),
  { promisify } = require("node:util"),
  { spawn, execFile } = require("node:child_process");

const {
  translateCommand,
  search,
  splitCommand,
  followUp,
} = require("./jiwa-commands");
function chrome() {
  for (const key of ["ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA"]) {
    const root = process.env[key];
    if (!root) continue;
    const exe = path.join(
      root,
      "Google",
      "Chrome",
      "Application",
      "chrome.exe",
    );
    if (fs.existsSync(exe)) return exe;
  }
  throw Error("Chrome installation not found.");
}
// Open a page in Chrome and say where it opened. chrome() only knows the
// Windows install folders. macOS finds Chrome by name, and without Chrome the
// page opens in the default browser, as it does on Linux.
async function openPage(url, platform = process.platform) {
  if (platform === "win32") {
    await new Promise((resolve, reject) => {
      const child = spawn(chrome(), ["--new-tab", url], {
        stdio: "ignore",
        detached: true,
      });
      child.once("error", reject);
      child.once("spawn", () => {
        child.unref();
        resolve();
      });
    });
    return "Chrome";
  }
  if (platform === "darwin")
    try {
      await promisify(execFile)("/usr/bin/open", ["-a", "Google Chrome", url]);
      return "Chrome";
    } catch {
      // Chrome isn't installed. The default browser will do.
    }
  await shell.openExternal(url);
  return "your browser";
}
// PowerShell can't read scripts inside the app archive. They ship unpacked.
const script = (name) =>
  path
    .join(__dirname, name)
    .replace("app.asar" + path.sep, "app.asar.unpacked" + path.sep);
const windows = process.platform === "win32";
// The offline Freefall test needs the developer's Python environment.
const labPython = path.resolve(__dirname, "../../.jiwa-env/Scripts/python.exe");
function start(adapter) {
  const { nativeTheme } = require("electron");
  const themePath = path.join(app.getPath("userData"), "jiwa-theme.txt");
  const themes = ["system", "dark", "light"];
  try {
    const t = fs.readFileSync(themePath, "utf8");
    if (themes.includes(t)) nativeTheme.themeSource = t;
  } catch {}
  // A soft chime tells the person Jiwa heard them, like a smart speaker.
  const soundPath = path.join(app.getPath("userData"), "jiwa-sound.txt");
  let sound = true;
  try {
    sound = fs.readFileSync(soundPath, "utf8") !== "off";
  } catch {}
  let listener,
    wakeState = "off",
    // "live" or "local" while the person wants Hey Alex. An AI voice session
    // pauses the listener; it comes back when that session ends.
    wakeMode = null,
    idle,
    pending = false;
  const state = () => ({
    ...adapter.state(),
    theme: nativeTheme.themeSource,
    wake: wakeState,
    persona,
    sound,
    // Hey Alex, dictation and spoken replies use Windows speech.
    windows,
    lab: windows && fs.existsSync(labPython),
  });
  let chimed = 0;
  function chime(kind = "on") {
    if (!sound || pulse.isDestroyed()) return;
    const now = Date.now();
    // Hey Alex followed by the voice session starting is one moment, one sound.
    if (kind === "on" && now - chimed < 1500) return;
    chimed = now;
    pulse.webContents.send("jiwa:chime", kind);
  }
  let wakeRetry=null, wakeHealth=null, wakeFailures=0;
  function disableWake() {
    clearTimeout(wakeRetry);clearInterval(wakeHealth);wakeRetry=null;wakeHealth=null;
    clearTimeout(idle);
    wakeState = "off";
    if (listener) {
      const old=listener;listener=null;old.kill();
    }
  }
  function enableWake(cloud) {
    if (!windows || listener) return;
    clearTimeout(wakeRetry);wakeRetry=null;
    wakeMode = cloud ? "live" : "local";
    const { Listener } = require("./wake");
    const session = new Listener();
    const { SystemRoot, APPDATA, LOCALAPPDATA, USERPROFILE, TEMP, PATH } =
      process.env;
    const child = (listener = spawn(
       "E:/AlexAI/WakeEngine/Scripts/python.exe", ["-u", script("wake-stream.py"), ...(process.env.ALEX_AUDIO_TEST==="1"?["--inject-audio"]:[])],
      {
        env: { ...process.env, PYTHONUTF8: "1" },
        windowsHide: true,
        stdio: [process.env.ALEX_AUDIO_TEST==="1"?"pipe":"ignore", "pipe", "pipe"],
      },
    ));
    if(process.env.ALEX_AUDIO_TEST==="1"){
      const fs=require("node:fs"), file="E:/AlexAI/VoiceTests/inject-next.txt";
      const poll=setInterval(()=>{if(listener!==child){clearInterval(poll);return;}if(speaker||pending)return;try{const value=fs.readFileSync(file,"utf8").trim();if(value){fs.unlinkSync(file);child.stdin.write(value+"\n");}}catch{}},300);
    }
    wakeState = "starting";
    notify("wake", "Starting local speech recognition");
    let lastBeat=Date.now(), ready=false;
    const failed = () => {
      if (listener !== child) return;
      disableWake();
      const delay=wakeFailures++<3?1000:Math.min(30000,1000*2**Math.min(wakeFailures-3,5));
      console.log("[watchdog] voice recovery scheduled",delay);
      wakeRetry=setTimeout(()=>{wakeRetry=null;if(!w.isDestroyed()&&!listener)enableWake(cloud);},delay);
    };
    if(process.env.ALEX_AUDIO_TEST!=="1"){
      wakeHealth=setInterval(()=>{if(listener===child&&Date.now()-lastBeat>(ready?2000:60000))failed();},500);
    }
    child.stderr?.on("data", b => console.error("[Alex voice]", String(b))); child.on("error", e => { console.error(e); failed(); });
    child.on("exit", failed);
    require("node:readline")
      .createInterface({ input: child.stdout })
      .on("line", async (line) => {
        if (listener !== child) return;
        if (/^(TRANSCRIPT|HEARD) /.test(line)) {
          const phrase=line.slice(line.indexOf(" ")+1).trim();
          if(!phrase||/[^a-zA-Z0-9\u0900-\u097f\s.,!?-]/u.test(phrase)||/\b(.{3,40}?)\s+\1\s+\1/i.test(phrase))return;
          if((speaker||Date.now()<voiceEchoUntil)&&!/^(?:(?:hey|hi|hello) (?:alex|ani)|stop|stop speaking)$/i.test(phrase))return;
        }
        if (line.startsWith("TRANSCRIPT ")) {
          if (!w.isDestroyed()) w.webContents.send("jiwa:transcript","LOCAL_HEARD "+line.slice(11,191));
          return;
        } if (line.startsWith("MICERROR ")) { if (!w.isDestroyed()) w.webContents.send("jiwa:transcript", line); return; }
        const standby = () => {
          wakeState = "standby";
          notify(
            "wake",
            "Say Hey "+(persona==="ani"?"Ani":"Alex")+" to wake",
          );
        };
        if(line.startsWith("MICLEVEL ")){
          lastBeat=Date.now();
          if(!w.isDestroyed())w.webContents.send("jiwa:transcript",line.trim());
          return;
        }
        if (line.startsWith("ENGINE ")) { console.log(line); return; }
        if (line.trim() === "READY" || line.trim() === "[Alex voice] microphone READY") { console.log("[Alex voice] microphone READY"); ready=true;lastBeat=Date.now();console.log("[watchdog] active");
          standby();
          return;
        }
        // Heard without enough confidence: never run it. Stop still stops.
        if (line.startsWith("UNSURE ")) {
          const doubt = session.doubt(line.slice(7));
          if (doubt === "stop") {
            chime("off");
            halt();
          } else if (doubt)
            notify("wake", "Did you say “" + doubt + "”? Say it again.");
          return;
        }
        if (!line.startsWith("HEARD ")) return;
        const named = line.slice(6).match(/^(?:hey|hi|hello|okay|ok) (alex|ani)\b/i);
        if(named && named[1].toLowerCase() !== persona) return;
        if (!/^(?:hey|hi|hello|okay|ok) (?:alex|ani)\b/i.test(line.slice(6)) && Date.now() >= session.until && !(speaker && /^(stop|stop speaking|chup ho jao|bas karo)$/i.test(line.slice(6).trim()))) return; notify("wake", "Mic heard: " + line.slice(6));
        const raw = line.slice(6).trim();
        const request=raw.replace(/^(?:hey|hi|hello|okay|ok) (?:alex|ani)\s*/i,"");
        console.log("[voice] authorized utterance:",request);
        if(/^(stop|bye|goodbye|stop speaking|bas karo|chup ho jao)$/i.test(request)){
          session.until=0;session.alarmUntil=0;session.songUntil=0;generation++;clearTimeout(idle);
          if(speaker){const old=speaker;speaker=null;old.kill();}
          standby();return;
        }
        const follow=()=>{if(listener!==child)return;session.until=Date.now()+15000;console.log("[voice] follow-up 15000ms");clearTimeout(idle);wakeState="awake";notify("wake","Listening for follow-up for 15 seconds");idle=setTimeout(()=>{session.until=0;standby();},15000);};

        const natural=require("./natural-intent");
        if(!pending&&!speaker&&!openingPage){
          if(!request&&named){session.until=0;console.log("[voice] wake acknowledgement");speakReply("Yes sir",true,follow);return;}
          if(/^(?:gaana|gana|song|music) (?:laga de|lagade|baja de|bajao|chalao)$|^(?:play (?:a |some )?(?:song|music))$/i.test(request)){
            session.until=0;console.log("[voice] song clarification");speakReply(/gaana|gana|laga|baja/i.test(request)?"\u0915\u094c\u0928\u0938\u093e \u0917\u093e\u0928\u093e \u092c\u091c\u093e\u090a\u0901?":"Which song should I play?",true,()=>{follow();session.songUntil=session.until;});return;
          }
          if(request&&Date.now()<(session.songUntil||0)){
            session.songUntil=0;pending=true;session.until=0;try{const ids=await require("./media-results").results(request);if(!ids.length)throw Error("No results");mediaIds=ids;mediaIndex=0;if(!w.isDestroyed())w.webContents.send("jiwa:transcript","MEDIA_VIDEO "+ids[0]);speakReply("Loading "+request,true,follow);}catch(e){speakReply("I could not find that song. Please try again.",true,follow);}finally{pending=false;}return;
          }
        }

        if(!pending&&!speaker&&!openingPage&&(natural.alarmRequest(request)||Date.now()<(session.alarmUntil||0))){
          const at=natural.alarmTime(request);
          if(!at){session.alarmUntil=0;session.until=0;speakReply("Kitne baje ka alarm lagaun? Subah ya shaam?",true,()=>{follow();session.alarmUntil=session.until;});return;}
          session.alarmUntil=0;session.until=0;
          setTimeout(()=>{notify("done","Alarm: "+at.toLocaleTimeString());speakReply("Alarm baj raha hai.",true);},at.getTime()-Date.now());
          notify("done","Alarm scheduled: "+at.toLocaleString());speakReply("Alarm set for "+at.toLocaleTimeString(),true,follow);return;
        }

        if(!pending && /^agent\s+/i.test(request)){w.webContents.send("jiwa:transcript","AGENT_GOAL "+request.replace(/^agent\s+/i,""));speakReply("Review the agent plan on screen.",true);return;}

        if(!pending && !openingPage && /^(?:note likho|take a note)\s+|weather|aaj ki news sunao|news batao|latest news|^delete note$|^note delete karo$|^study hub/i.test(request)){
          pending=true;try{if(/^(?:delete note|note delete karo)$/i.test(request)){w.webContents.send("jiwa:transcript","NOTE_DELETE");speakReply("Select a note and confirm deletion.",true);}else if(/^(?:note likho|take a note)\s+/i.test(request)){w.webContents.send("jiwa:transcript","NOTE_SAVE "+request.replace(/^(?:note likho|take a note)\s+/i,""));speakReply("Note saved locally",true);}
          else if(/weather/i.test(request)){const d=await require("./alex-cloud").weather(request.match(/weather\s+(?:in|for)\s+(.+)/i)?.[1]||"local");speakReply(d.city+": "+d.temperature_2m+" degrees Celsius, humidity "+d.relative_humidity_2m+" percent.",true);}
          else if(/news/i.test(request)){const result=await require("./alex-news").readout("both",/batao|sunao|aaj/i.test(request)?"hi":"en");speakReply(result.speech,true);}
          else{const d=await require("./alex-cloud").cloud("/chat",{message:"Study tutor: "+request});speakReply(d.answer,true);}}catch(e){notify("error",e.message);}finally{pending=false;}return;
        }

        if(speaker){
          if(!require("./interrupt-reply")(speaker,raw))return;
          speaker=null;
          if(/^(?:(?:hey|hi|hello|okay|ok) (?:alex|ani) )?(?:stop|stop speaking|chup ho jao|bas karo)$/i.test(raw)){
            notify("wake","Speech stopped");return;
          }
        }
         if(!pending && !openingPage && showLocalHelp(raw)) return; const sw=raw.match(/^(?:hey (?:alex|ani) )?switch to (alex|ani)$/i); if(sw && (/^hey /i.test(raw)||Date.now()<session.until)){setPersona(sw[1].toLowerCase());speakReply("Hello, I am "+persona,true);return;} const media=require("./media-intent").intent(raw,Date.now()<session.until); if(media&&!pending&&!openingPage&&!speaker){pending=true;try{session.until=Date.now()+15000;if(media.query){media.query=musicWords.correct(media.query);{try{const ids=await require("./media-results").results(media.query);if(!ids.length)throw Error("No videos");mediaIds=ids;mediaIndex=0;if(!w.isDestroyed())w.webContents.send("jiwa:transcript","MEDIA_VIDEO "+ids[0]);notify("wake","Loading video: "+media.query);}catch{await web("YouTube par "+media.query);}}notify("wake","Media requested: "+media.query);speakReply("Searching YouTube for "+media.query,true);}else if(["resume","pause","play pause"].includes(media.control)){const result=await mediaAction(media.control==="play pause"?"toggle":media.control);notify(result.ok?"done":"error",result.ok?"Playback command sent":"No active media session");}else if(media.selection || (media.control==="next track" && mediaIds.length)){const index=media.selection?["first","second","third","fourth","fifth"].findIndex(x=>media.selection.toLowerCase().includes(x)):mediaIndex+1;if(index<0||index>=mediaIds.length){notify("error","Requested video not found. Search again.");}else{const url="https://www.youtube.com/watch?v="+mediaIds[index];if(!w.isDestroyed())w.webContents.send("jiwa:transcript","MEDIA_VIDEO "+mediaIds[index]);mediaIndex=index;notify("wake","Loading video "+(index+1));}}else if(media.control){await submitCommand(media.control);}}catch(e){notify("error",e.message);}finally{pending=false;}return;} const cmd = session.hear(raw, Date.now(), false); if (!cmd && !pending && !openingPage && request) {
          pending=true;const token=++generation;session.until=0;clearTimeout(idle);
          try{
            const reply=await require("./voice-conversation").answer(request, q=>require("./alex-cloud").cloud("/chat",{message:q}));
            if(token!==generation||listener!==child)return;
            if(!w.isDestroyed())w.webContents.send("jiwa:transcript","VOICE_REPLY "+JSON.stringify({question:request,answer:reply}));
            speakReply(reply,true,follow);
          }finally{pending=false;}
          return;
        }
        if (!cmd) return;
        if (cmd === "stop") {
          chime("off");
          halt();
          return;
        }
        const startLive = false;
        clearTimeout(idle);
        if (cmd === "sleep") {
          chime("off");
          generation++;
          standby();
          return;
        }
        chime("on");
        wakeState = "awake";
        idle = setTimeout(standby, 15000);
        if (cmd === "help") {
          notify(
            "wake",
            "Try open Notepad, open Chrome, open calculator, scroll down or show numbers.",
          );
          return;
        }
        if (cmd === "wake") {
          if(!w.isDestroyed())w.webContents.send("jiwa:transcript","ARMED_LOCAL");
          notify("wake", "Listening for commands for 15 seconds");
          return;
        }
        if (pending || openingPage) {
          notify("wake", "Busy. Repeat when ready.");
          return;
        }
        const token = ++generation;
        pending = true;
        if (startLive) {
          disableWake();
          notify(
            "wake",
            "Starting AI voice. Wait for Listening before speaking.",
          );
        } else notify("wake", "Heard · " + cmd);
        try {
          if (cmd === "close youtube") { const embedded=closeEmbedded();const external=await adapter.closeYoutube?.();const ok=embedded||external; const msg=ok?"YouTube close command sent.":"I could not find the active YouTube tab."; notify(ok?"done":"error",msg); speakReply(msg,true); return; }
          if (cmd === "close spotify") { await submitCommand(cmd); return; }
          if (cmd === "youtube search") {
            disableWake();
            show();
            await new Promise((r) => setTimeout(r, 300));
            if (token === generation && !w.isDestroyed())
              dictate("YouTube par ");
            return;
          }
          if (cmd === "open youtube") {
            await web(cmd);
            return;
          }
          if (token !== generation || w.isDestroyed() || listener !== child) return;
          await submitCommand(cmd);
        } catch {
          notify("error", "Command interrupted");
        } finally {
          pending = false;
        }
      });
  }
  // Fit the dashboard on small or scaled screens, centered in the work area.
  const area = require("electron").screen.getPrimaryDisplay().workArea;
  const width = Math.min(1060, area.width - 48),
    height = Math.min(738, area.height - 48);
  const w = new BrowserWindow({
    width,
    height,
    x: Math.round(area.x + (area.width - width) / 2),
    y: Math.round(area.y + (area.height - height) / 2),
    minWidth: Math.min(920, width),
    minHeight: Math.min(600, height),
    show: false,
    skipTaskbar: !!adapter.trayOnly,
    backgroundColor: "#090c16",
    autoHideMenuBar: true,
    title: "AlexAI Assistant",
    icon: path.join(__dirname, "../assets/jiwa.png"),
    webPreferences: {
      preload: path.join(__dirname, "jiwa-preload.js"),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  w.removeMenu();
  w.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  w.webContents.on("will-navigate", (e) => e.preventDefault());
  let generation = 0,
    lab,
    openingPage = false,
    dictation,
    fade,
    speaker,
    speak = false;
  function showLocalHelp(text) {
    const answer=require("./alex-local-support")(text);
    if(!answer || w.isDestroyed()) return false;
    w.webContents.send("jiwa:transcript","TRANSCRIPT "+answer);
    notify("done",answer);
    speakReply(answer,true);
    return true;
  }
  async function submitCommand(text) { const feedback = /^open /i.test(text) ? "Opening " + text.slice(5) + "..." : /^close /i.test(text) ? "Closing " + text.slice(6) + "..." : "Running: " + text; notify("route", feedback); if (!w.isDestroyed()) w.webContents.send("jiwa:transcript", "TRANSCRIPT " + feedback); const action = {"play pause":"toggle","next track":"next","previous track":"previous"}[text]; if(action){const result=await mediaAction(action);notify(result.ok?"done":"error",result.ok?"Media action completed":"Media action unavailable");return;} await adapter.dispatch("send", text); if (/^(open|close) /i.test(text)) speakReply(feedback, true); }
  const musicWords=require("./music-words").create("E:/AlexAI/music-words.txt");
  let mediaIds=[], mediaIndex=0;
  function closeEmbedded(){
    if(!mediaIds.length||w.isDestroyed())return false;
    mediaIds=[];mediaIndex=0;w.webContents.send("jiwa:transcript","MEDIA_CLOSE");return true;
  }
  let voiceEchoUntil=0; let persona = "alex"; function setPersona(value) { persona=value==="ani"?"ani":"alex"; if(!w.isDestroyed())w.webContents.send("jiwa:transcript","PERSONA "+persona); return persona; } function speakReply(text, force = false, onFinished) {
    if ((!force && (!speak || listener)) || dictation || adapter.state().voice || !text)
      return;
    if (speaker) speaker.kill();
    console.log("[voice TTS] reply:",text);
    const { SystemRoot, APPDATA, LOCALAPPDATA, USERPROFILE, TEMP, PATH } =
      process.env;
    const p = (speaker = spawn(
      "E:/AlexAI/WakeEngine/Scripts/python.exe", ["-u", script("speak-neural.py")],
      {
        env: { ...process.env, ALEX_PERSONA: persona, ALEX_TTS_PROBE:"1", ALEX_LANGUAGE: /[\u0900-\u097f]|\b(kya|kaise|batao|hota|hai|karo|lagade|gaana|subah|baje|boliye|paudhe)\b/i.test(text)?"hi":"en" },
        windowsHide: true,
        stdio: ["pipe", "pipe", "pipe"],
      },
    ));
    p.stdout.on("data",d=>console.log("[voice TTS]",String(d).trim()));
    p.stderr.on("data",d=>console.log("[voice TTS error]",String(d).trim()));
    p.on("error", () => notify("error", "Speech unavailable"));
    p.on("exit", (code) => {
      if (speaker === p) {
        speaker = null;voiceEchoUntil=Date.now()+500;
        console.log("[voice TTS] exit",code);
        if (code) notify("error", "Windows speech could not play");
        if(onFinished)onFinished();
      }
    });
    p.stdin.on("error", () => {});
    p.stdin.end(String(text).slice(0, 450));
  }
  const pulse = new BrowserWindow({
    width: 340,
    height: 84,
    show: false,
    frame: false,
    transparent: true,
    focusable: false,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    hasShadow: false,
    webPreferences: {
      preload: path.join(__dirname, "pulse-preload.js"),
      // The chime plays without a click, even while the card is hidden.
      autoplayPolicy: "no-user-gesture-required",
      backgroundThrottling: false,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  pulse.setIgnoreMouseEvents(true);
  pulse.setContentProtection(true);
  pulse.loadFile(path.join(__dirname, "pulse.html"));
  w.on("restore", () => pulse.isDestroyed() || pulse.hide());
  const notify = (kind, text = "") => {
    if (kind === "voice" || kind === "stop") disableWake();
    if (kind === "voice") chime("on");
    if (kind === "mute" || kind === "unmute") chime(kind);
    if (kind === "ended") {
      chime("off");
      // Hands-free: listen for Hey Alex again once the AI voice session ends.
      if (wakeMode && !listener && !w.isDestroyed())
        setTimeout(() => {
          if (
            wakeMode &&
            !listener &&
            !w.isDestroyed() &&
            !adapter.state().voice
          )
            enableWake(wakeMode === "live");
        }, 900);
    }
    if (!w.isDestroyed())
      w.webContents.send("jiwa:event", { kind, text, ...state() });
    if (pulse.isDestroyed() || w.isDestroyed()) return;
    if (kind === "stop") {
      pulse.hide();
      return;
    }
    // On a Mac with a notch the island already shows this.
    if (
      !w.isFocused() &&
      !adapter.island?.() &&
      [
        "voice",
        "heard",
        "missed",
        "wake",
        "step",
        "busy",
        "done",
        "review",
        "notice",
        "reply",
        "paused",
      ].includes(kind)
    ) {
      const a = require("electron").screen.getPrimaryDisplay().workArea;
      const [width, height] = pulse.getSize();
      pulse.setPosition(a.x + a.width - width - 8, a.y + a.height - height - 8);
      pulse.webContents.send("jiwa:pulse", { kind, text });
      pulse.showInactive();
      clearTimeout(fade);
      // A question or a pause stays until the next event; news fades.
      const keep = ["review", "paused", "notice"].includes(kind);
      fade = setTimeout(
        () => {
          if (pulse.isDestroyed()) return;
          pulse.webContents.send("jiwa:pulse", null);
          fade = setTimeout(() => pulse.isDestroyed() || pulse.hide(), 260);
        },
        keep ? 9000 : kind === "voice" || kind === "wake" ? 4200 : 3200,
      );
    }
  };
  function halt() {
    wakeMode = null;
    expires = 0;
    disableWake();
    generation++;
    if (speaker) {
      speaker.kill();
      speaker = null;
    }
    if (dictation) {
      dictation.kill();
      dictation = null;
    }
    if (lab) {
      lab.kill();
      lab = null;
    }
    adapter.stop();
    notify("stop", "Session stopped");
  }
  function dictate(prefix = "") {
    const { SystemRoot, APPDATA, LOCALAPPDATA, USERPROFILE, TEMP, PATH } =
      process.env;
    const p = (dictation = spawn(
      path.join(SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe"),
      ["-NoProfile", "-NonInteractive", "-File", script("dictate.ps1")],
      {
        env: { SystemRoot, APPDATA, LOCALAPPDATA, USERPROFILE, TEMP, PATH },
        windowsHide: true,
        stdio: ["ignore", "pipe", "ignore"],
      },
    ));
    adapter.dictating?.();
    notify("dictating", "Starting Windows speech • English US");
    const resumeToken = generation;
    async function end(text) {
      if (dictation !== p) return;
      dictation = null;
      p.kill();
      if (prefix) {
        if (text?.trim()) await web(prefix + text.trim().slice(0, 300));
        else notify("error", "I missed the search. Say YouTube search again.");
        if (
          !w.isDestroyed() &&
          !listener &&
          !adapter.state().active &&
          resumeToken === generation
        )
          enableWake(wakeMode === "live");
        return;
      }
      if (text) w.webContents.send("jiwa:transcript", text.slice(0, 5000));
      notify(
        text ? "dictated" : "error",
        text
          ? "Voice draft ready • review and send"
          : "No speech detected. Check your Windows microphone.",
      );
    }
    require("node:readline")
      .createInterface({ input: p.stdout })
      .on("line", (s) => {
        if (dictation !== p) return;
        if (s === "READY" && prefix)
          notify("dictating", "What should I search for on YouTube?");
        else if (s === "READY")
          notify("dictating", "Listening locally • one English command");
        if (s.startsWith("TEXT ")) end(s.slice(5));
      });
    p.on("exit", () => end());
    p.on("error", () => end());
    setTimeout(() => end(), 20000).unref();
  }
  function show() {
    if (!w.isDestroyed()) {
      w.restore();
      w.show();
      w.focus();
    }
  }
  function demo() {
    const env = {
      SystemRoot: process.env.SystemRoot,
      LOCALAPPDATA: process.env.LOCALAPPDATA,
      APPDATA: process.env.APPDATA,
      USERPROFILE: process.env.USERPROFILE,
      PATH: process.env.PATH,
      TEMP: process.env.TEMP,
    };
    const child = (lab = spawn(
      labPython,
      ["-B", path.join(__dirname, "lab.py")],
      { env, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] },
    ));
    notify("lab", "Freefall • starting offline test");
    require("node:readline")
      .createInterface({ input: child.stdout })
      .on("line", (s) => {
        if (lab === child && s.length < 120) notify("lab", s);
      });
    child.on("error", () => {
      if (lab === child) {
        lab = null;
        notify("error", "Freefall environment unavailable");
      }
    });
    child.on("exit", (code) => {
      if (lab === child) {
        lab = null;
        notify(
          code ? "error" : "done",
          code ? "Freefall test failed" : "Offline test completed",
        );
      }
    });
  }
  let lastSite,
    expires = 0;
  function mediaAction(action,global=false){if(!global && mediaIds.length && ["resume","pause","toggle","next","previous"].includes(action)&&!w.isDestroyed()){w.webContents.send("jiwa:transcript","MEDIA_CONTROL "+action);return Promise.resolve({ok:true});}return new Promise(resolve=>require("node:child_process").execFile("powershell.exe",["-NoProfile","-File",script("media-session.ps1"),"-Action",action],{windowsHide:true,timeout:6000},(err,out)=>{try{resolve(err?{ok:false}:JSON.parse(out));}catch{resolve({ok:false});}}));}
  async function web(text, chained = false) {
    const dest = search(text, Date.now() < expires ? lastSite : undefined);
    if (!dest) return false;
    if (openingPage || adapter.state().active) {
      notify("error", "Finish the current task first.");
      return "blocked";
    }
    if (!chained) adapter.dropChain?.();
    if (dest === "query") {
      show();
      w.webContents.send(
        "jiwa:transcript",
        /google/i.test(text) ? "Google par " : "YouTube par ",
      );
      notify(
        "error",
        "Enter your search after the site name, then press Send.",
      );
      return "blocked";
    }
    const id = generation;
    openingPage = true;
    adapter.webCommand?.();
    try {
      // The site is open already: use that tab instead of a new one.
      const reused = await adapter.reusePage?.(dest);
      if (id !== generation) return "blocked";
      const where = reused ? "the tab that was open" : await openPage(dest);
      if (id === generation) {
        adapter.opened?.(dest, where);
        lastSite = dest.startsWith("https://www.youtube.com/")
          ? "youtube"
          : "google";
        expires = Date.now() + 120000;
        notify("done", "Opened " + lastSite + " in " + where);
        return "opened";
      }
    } catch {
      if (id === generation)
        notify("error", "Browser action interrupted. Check the active window.");
    } finally {
      openingPage = false;
    }
    return "blocked";
  }
  ipcMain.handle("jiwa:action", async (e, op, data) => {
    if (
      w.isDestroyed() ||
      e.sender !== w.webContents ||
      e.senderFrame !== w.webContents.mainFrame
    )
      return;
    if(op==="agent-speak"){speakReply(String(data).slice(0,500),true);return {ok:true};} if(op==="agent-study"){try{return await require("./alex-cloud").cloud("/chat",{message:"Explain this study topic accurately, with a concise summary: "+String(data).slice(0,1000)});}catch(e){return {error:e.message};}} if(op==="alex-news"){try{const result=await require("./alex-news").readout(data?.region||data,data?.language||"en");speakReply(result.speech,true);return result;}catch(e){return {error:e.message};}}
    if(op==="alex-chat"){const answer=require("./alex-local-support")(data);if(answer){speakReply(answer,true);return {answer};}}
    if(op==="music-words-read")return musicWords.read();
    if(op==="music-words-save")return musicWords.save(data);
    if(op==="music-words-preview")return musicWords.correct(String(data).slice(0,200));
    if(op==="yt-search"){
      if(typeof data!=="string"||!data.trim()||data.length>200)return {};
      const ids=await require("./media-results").results(musicWords.correct(data.trim()));
      if(!ids.length)return {};
      mediaIds=ids;mediaIndex=0;return {id:ids[0]};
    }
    if(op==="yt-release"){mediaIds=[];mediaIndex=0;return;}
    if(op==="yt-current"){
      if(typeof data==="string"&&/^[A-Za-z0-9_-]{11}$/.test(data)&&mediaIds[mediaIndex]!==data){mediaIds=[data];mediaIndex=0}
      return;
    }
    if(op==="yt-step"){
      if(![1,-1].includes(data)||!mediaIds[mediaIndex+data])return {};
      mediaIndex+=data;return {id:mediaIds[mediaIndex]};
    }
    if(op==="alex-media-action"){if(!["resume","pause","next","previous","toggle","volumeup","volumedown"].includes(data))return {ok:false};return await mediaAction(data,true);} if(op==="alex-media-state"){return await new Promise(resolve=>require("node:child_process").execFile("powershell.exe",["-NoProfile","-File",script("media-session.ps1")],{windowsHide:true,timeout:10000,maxBuffer:4*1024*1024,encoding:"utf8"},(err,out)=>{try{resolve(err?{available:false}:JSON.parse(out));}catch{resolve({available:false});}}));} if(op==="alex-close-youtube"){try{const embedded=closeEmbedded();const external=await adapter.closeYoutube?.();const ok=embedded||external;show();return {ok:!!ok,message:ok?"Close command sent":"YouTube tab not found"};}catch(e){return {message:e.message};}} if(op==="alex-persona"){setPersona(data);return state();} if (op === "alex-auth" || op === "alex-chat" || op === "alex-weather" || op === "alex-devices" || op === "alex-control" || op === "alex-logout") { const c=require("./alex-cloud"); try { if(op==="alex-auth") return await c.auth(data.email,data.password,!!data.signup); if(op==="alex-logout"){c.logout();return {ok:true};} if(op==="alex-weather")return await c.weather(String(data).slice(0,100)); if(op==="alex-devices")return await c.cloud("/devices"); if(op==="alex-control")return await c.cloud("/devices/control",data); const d=await c.cloud("/chat",{message:String(data).slice(0,4000)}); speakReply(d.answer,true);return d; }catch(e){return {error:e.message};} }
      if (op === "enable-local-mic") { if(!listener){adapter.saveWake?.(true);enableWake(false);}return state(); }
      if (op === "state") return state();
    if (
      [
        "chooseFile",
        "showFile",
        "forgetFile",
        "routine",
        "spaceShortcuts",
        "shareDesktop",
      ].includes(op)
    ) {
      if (!w.isFocused() || adapter.state().active || occupied())
        return "Stop the current task first.";
      await adapter.taskSetting(op, data, w);
      return state();
    }
    if (op === "analytics" && typeof data === "boolean" && w.isFocused()) {
      await adapter.setAnalytics(data);
      return state();
    }
    if (op === "scan" || op === "install" || op === "daily") {
      if (op === "daily" && typeof data === "boolean") adapter.daily(data);
      if (op === "scan") await adapter.scan();
      if (op === "install" && typeof data === "string")
        await adapter.install(data);
      return state();
    }
    if (op === "theme" && themes.includes(data)) {
      nativeTheme.themeSource = data;
      fs.writeFileSync(themePath, data);
      return state();
    }
    if (op === "sound") {
      sound = data === true;
      fs.writeFileSync(soundPath, sound ? "on" : "off");
      if (sound) {
        chimed = 0;
        chime("on");
      }
      return state();
    }
    if (op === "liveReplies" && typeof data === "boolean" && w.isFocused()) {
      adapter.liveReplies(data);
      return state();
    }
    if (op === "speak") {
      speak = data === true;
      if (!speak && speaker) {
        speaker.kill();
        speaker = null;
      }
      notify(
        "note",
        speak ? "Spoken replies enabled for text tasks" : "Replies muted",
      );
      return;
    }
    if (
      op === "stop" ||
      (op === "send" &&
        typeof data === "string" &&
        /^(stop|ruko|रुको)$/i.test(data.trim()))
    )
      return halt();
    if(op==="send" && typeof data==="string" && /^(volume up|volume down|mute|next track|previous track|play pause|open spotify|close spotify|open youtube|close youtube|play music)$/i.test(data.trim())){
      const cmd=data.trim().toLowerCase();
      try{
        if(cmd==="close youtube"){const ok=closeEmbedded() || await adapter.closeYoutube?.();notify(ok?"done":"error",ok?"Close command sent":"YouTube tab not found");}
        else if(cmd==="open youtube"||cmd==="play music"){await web("open youtube");}
        else await submitCommand(cmd);
      }catch(e){notify("error",e.message);}
      return state();
    }
    if (op === "quit") return app.quit();
    if (
      op === "send" &&
      typeof data === "string" &&
      data.length <= 5000 &&
      adapter.queueFollowUp(data)
    )
      return;
    if (openingPage || lab || dictation || pending || adapter.state().active)
      return "Stop the current task first.";
    if (op === "bar") {
      adapter.toggleBar();
      return state();
    }
    if(op==="wake-off"){adapter.saveWake?.(false);halt();return state();}
    if (op === "enable-local-mic") { if(!listener){adapter.saveWake?.(true);enableWake(false);}return; }
    if (op === "wake") {
      if (listener) {
        adapter.saveWake?.(false);
        halt();
        return;
      }
      const cloud = data === "live";
      if (cloud && !adapter.state().direct)
        return "Connect a direct voice provider first.";
      if (speaker) {
        speaker.kill();
        speaker = null;
      }
      adapter.saveWake?.(true);
      enableWake(cloud);
      return;
    }
    if (op === "voice-settings") {
      await adapter.panel("voice");
      return;
    }
    if (listener) {
      disableWake();
      notify("sync", "Wake listening paused");
    }
    if (op === "dictate" || op === "voice") {
      if (speaker) {
        speaker.kill();
        speaker = null;
      }
      if (op === "dictate" || !adapter.state().direct) {
        dictate();
        return;
      }
    }
    if (op === "demo") {
      demo();
      return;
    }
    if (!["voice", "ai", "main", "ask", "send", "key", "server"].includes(op))
      return;
    const id = ++generation;
    const text = op === "send" && typeof data === "string" ? data.trim() : "";
    if (op === "send" && (!text || text.length > 5000))
      return "Use a command up to 5,000 characters.";
    if (op === "send" && showLocalHelp(text)) return;
    if (op === "send" && (await web(text))) return;
    if(op==="send" && !adapter.directOpen(text) && !/^(open|close|volume|scroll|click|type|press|switch|minimize|maximize|mute|unmute)\b/i.test(text)){
      try {const d=await require("./alex-cloud").cloud("/chat",{message:text});notify("done",d.answer);speakReply(d.answer,true);}catch(e){notify("error",e.message);}return state();
    }
    if (["main", "ai", "ask", "key", "server"].includes(op)) {
      await adapter.panel(op);
      return;
    }
    notify("route", op === "voice" ? "Voice requested" : "Command submitted");
    // Keep foreground permission until Windows has activated the chosen app.
    // Minimizing first can hand the keyboard to an unrelated window.
    if (op === "send" && adapter.directOpen(text)) {
      await submitCommand(text);
      return;
    }
    w.minimize();
    await new Promise((r) => setTimeout(r, 360));
    if (id === generation && !w.isDestroyed()) { if (op === "send") await submitCommand(text); else await adapter.dispatch(op, text); }
  });
  w.once("closed", () => {
    disableWake();
    if (speaker) speaker.kill();
    if (dictation) dictation.kill();
    if (lab) lab.kill();
    clearTimeout(fade);
    app.quit();
  });
  w.once("ready-to-show", () => {
    if (!adapter.hidden) show();
    // At login keep the real dashboard available without taking focus.
    else if (windows && !adapter.trayOnly) w.minimize();
    notify("ready", "Desktop controller ready");
    adapter.saveWake?.(true);
    enableWake(false);
  });
  w.webContents.session.webRequest.onBeforeSendHeaders(
    { urls: ["https://www.youtube-nocookie.com/embed/*"] },
    (details, done) => {
      const headers = details.requestHeaders;
      if (!w.isDestroyed() && details.webContentsId === w.webContents.id && details.resourceType === "subFrame" && !headers.Referer)
        headers.Referer = "https://com.alexai.assistant/";
      done({requestHeaders:headers});
    }
  );
  w.loadFile(path.join(__dirname, "jiwa.html"));
  const occupied = () =>
    !!(openingPage || lab || dictation || pending || speaker);
  return {
    notify,
    show,
    speakReply,
    web,
    window: w,
    occupied,
    startWake: () => { if (adapter.wakeAllowed?.()) enableWake(false); },
    acknowledge: () => chime("complete"),
  };
}
module.exports = {
  start,
  translateCommand,
  search,
  splitCommand,
  followUp,
  chrome,
};
