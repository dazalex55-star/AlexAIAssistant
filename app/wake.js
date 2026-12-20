const spec = require("./wake.json");
class Listener {
  until = 0;
  hear(raw, now = Date.now(), requirePrefix = false) {
    let s = raw
      .trim()
      .toLowerCase()
      .replace(/[,.!?]+/g, "")
      .replace(/\s+/g, " ");
    const prefix = spec.wake.find((p) => s === p || s.startsWith(p + " "));
    if (prefix) s = s.slice(prefix.length).trim();
    const command = Object.keys(spec.commands).find((k) =>
      spec.commands[k].includes(s), ) || require("./natural-intent").route(s);
    if (command === "stop") return "stop";
    if (!prefix && requirePrefix) return;
    if (!prefix && now >= this.until && !["volume up","volume down","mute","close spotify","close youtube","open youtube","open spotify","play pause","next track","previous track"].includes(command)) return;
    if (command === "sleep") {
      this.until = 0;
      return command;
    }
    if (!command && (!prefix || s)) return;
    this.until = now + 30000;
    return command || "wake";
  }
  // A phrase heard without enough confidence never runs. Stop still stops.
  // A command said with the wake words is named back, so the person can say
  // it again. Anything else, such as noise near the wake words, is ignored.
  question(raw, now=Date.now()) { const s=raw.trim(); const lower=s.toLowerCase(); const prefix=spec.wake.find(p=>lower.startsWith(p+" ")); if(!prefix && now>=this.until)return; const q=prefix?s.slice(prefix.length).trim():s; if(!q)return; this.until=now+30000; return q; }
  doubt(raw) {
    const s = raw
      .trim()
      .toLowerCase()
      .replace(/[,.!?]+/g, "")
      .replace(/\s+/g, " ");
    const prefix = spec.wake.find((p) => s.startsWith(p + " "));
    const rest = prefix ? s.slice(prefix.length).trim() : s;
    const command = Object.keys(spec.commands).find((k) =>
      spec.commands[k].includes(rest),
    );
    if (command === "stop") return "stop";
    if (prefix && command) return command;
  }
}
module.exports = { Listener };
