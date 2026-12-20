import sys,pathlib,os,ctypes,time
ROOT=pathlib.Path(os.environ.get("A3_VOICE_CACHE",str(pathlib.Path.home()/".alexai"/"speech")))
ROOT.mkdir(parents=True,exist_ok=True)
FIXED=["Hello, I am alex","Hello, I am ani","Opening spotify...","Opening chrome...","Opening youtube...","Closing youtube...","Closing spotify...","Opening notepad...","Your music is ready.","\u0906\u092a\u0915\u093e \u0917\u093e\u0928\u093e \u0924\u0948\u092f\u093e\u0930 \u0939\u0948\u0964"]
FIXED.extend(["Yes sir","जी, बोलिए।","कौनसा गाना बजाऊँ?","Which song should I play?","कितने बजे का अलार्म लगाऊँ?","What time should I set the alarm for?"])
def play(file):
    mci=ctypes.windll.winmm.mciSendStringW
    def cmd(s):
        out=ctypes.create_unicode_buffer(128)
        err=mci(s,out,128,None)
        if err:raise RuntimeError("Audio error "+str(err))
        return out.value
    cmd('open "'+str(file)+'" type mpegvideo alias alexvoice')
    try:
        cmd("play alexvoice")
        if os.environ.get("ALEX_TTS_PROBE")=="1":print("PLAY",flush=True)
        deadline=time.monotonic()+float(cmd("status alexvoice length"))/1000+3
        while cmd("status alexvoice mode")=="playing":
            if time.monotonic()>deadline:raise TimeoutError()
            time.sleep(.03)
        print("FINISHED",flush=True)
    finally:cmd("close alexvoice")
def reply(text,male,prepare=False):
    hi=os.environ.get("ALEX_LANGUAGE")=="hi" or any("\u0900"<=c<="\u097f" for c in text)
    voice=("hi-IN-MadhurNeural" if hi else "en-IN-PrabhatNeural") if male else ("hi-IN-SwaraNeural" if hi else "en-IN-NeerjaNeural")
    cached=ROOT/(voice+"-"+str(FIXED.index(text))+".mp3") if text in FIXED else None
    if cached and not cached.exists() and os.environ.get("A3_VOICE_MODELS"):
        baked=pathlib.Path(os.environ["A3_VOICE_MODELS"]).parent/"VoiceCache"/cached.name
        if baked.is_file():cached=baked
    if cached and cached.is_file() and cached.stat().st_size>500:
        if prepare:return
        try:
            play(cached)
            return
        except RuntimeError:
            pass
    import edge_tts,asyncio,tempfile
    with tempfile.TemporaryDirectory(dir=ROOT) as tmp:
        file=pathlib.Path(tmp)/"reply.mp3"
        async def synth():
            await asyncio.wait_for(edge_tts.Communicate(text,voice,rate="-5%",pitch="-2Hz" if male else "+0Hz").save(str(file)),timeout=10)
        asyncio.run(synth())
        if file.stat().st_size<500:raise ValueError("Empty audio")
        if cached:
            os.replace(file,cached)
            file=cached
        if not prepare:play(file)
if __name__=="__main__":
    if "--prepare" in sys.argv:
        for text in FIXED[10:]:
            for male in (True,False):reply(text,male,True)
        sys.exit()
    text=sys.stdin.buffer.read().decode("utf-8").strip()
    if text:
        try:reply(text,os.environ.get("ALEX_PERSONA","alex")=="alex")
        except Exception as exc:
            # Text is passed via stdin. No transcript is interpreted as code.
            import subprocess
            print("LOCAL_FALLBACK "+type(exc).__name__,flush=True)
            script="""Add-Type -AssemblyName System.Speech
$s=New-Object System.Speech.Synthesis.SpeechSynthesizer
if($env:ALEX_PERSONA -eq 'ani'){$s.SelectVoiceByHints([System.Speech.Synthesis.VoiceGender]::Female)}
$inputText=[Text.Encoding]::UTF8.GetString([Convert]::FromBase64String([Console]::In.ReadToEnd()))
$ErrorActionPreference='Stop'
[Console]::WriteLine('PLAY')
$s.Speak($inputText)
$s.Dispose()"""
            import base64
            subprocess.run(["powershell.exe","-NoProfile","-NonInteractive","-Command",script],
                 input=base64.b64encode(text.encode("utf8")),check=True,timeout=60)
            print("FINISHED",flush=True)
