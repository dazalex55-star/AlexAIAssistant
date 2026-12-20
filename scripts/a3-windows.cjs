// Set A3_PACK to a reviewed self-contained runtime directory on the build machine.
const path = require("node:path");
const fs = require("node:fs");
const base = require("../package.json").build;
const source = process.env.A3_PACK;
for (const name of ["WakeEngine/python.exe","VoiceModels/silero_vad.onnx","VoiceModels/kws/wake.txt","VoiceCache/en-IN-PrabhatNeural-10.mp3","VoiceCache/hi-IN-SwaraNeural-11.mp3"]) {
 if (!source || !fs.existsSync(path.join(source,name))) throw new Error("Missing voice pack component " + name);
}
module.exports = {
 ...base, directories:{ output: process.env.A3_OUT || "dist" },
 extraResources:[...base.extraResources,{from:source,to:"voice",filter:["WakeEngine/**","VoiceCache/*.mp3","VoiceModels/**","!**/__pycache__/**","!**/*.pyc","!**/*.log","!**/trees/**","!**/*-128.onnx"]}]
};
