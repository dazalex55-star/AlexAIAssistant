import io, json, re, queue, wave, urllib.request, difflib, pathlib
import sys, collections
sys.stdout.reconfigure(encoding="utf-8", errors="replace")
import numpy as np
import sounddevice as sd
spec=json.loads(pathlib.Path(__file__).with_name("wake.json").read_text(encoding="utf-8-sig"))
aliases={p for ps in spec["commands"].values() for p in ps}
q=queue.Queue(maxsize=32)
def callback(indata,frames,time,status):
    try:q.put_nowait(indata.copy())
    except queue.Full:pass
def emit(s):print(s,flush=True)
def transcribe(samples):
    buf=io.BytesIO()
    with wave.open(buf,"wb") as w:
        w.setnchannels(1);w.setsampwidth(2);w.setframerate(16000);w.writeframes(samples.tobytes())
    boundary="AlexLocalAudioBoundary"
    body=("--"+boundary+"\r\nContent-Disposition: form-data; name=\"language\"\r\n\r\nen\r\n--"+boundary+"\r\nContent-Disposition: form-data; name=\"prompt\"\r\n\r\nHey Alex. Hello Alex. Open Chrome. Open Notepad. Volume up.\r\n--"+boundary+"\r\nContent-Disposition: form-data; name=\"file\"; filename=\"audio.wav\"\r\nContent-Type: audio/wav\r\n\r\n").encode()+buf.getvalue()+("\r\n--"+boundary+"--\r\n").encode()
    req=urllib.request.Request("http://127.0.0.1:8178/inference",body,{"Content-Type":"multipart/form-data; boundary="+boundary})
    with urllib.request.urlopen(req,timeout=15) as r:return json.load(r).get("text","")
def dispatch(raw):
    emit("TRANSCRIPT "+raw.strip().replace("\n"," "))
    s=" ".join(re.findall(r"[a-z0-9]+",raw.lower()))
    words=s.split()
    if len(words)>=2:
        prefix=" ".join(words[:2])
        if (words[0] in ("hey","hi","hello","okay","ok") and (words[1] in ("alex","aleks","legs","lex") or difflib.SequenceMatcher(None,words[1],"alex").ratio()>=.75)) or (prefix=="the legs" and " ".join(words[2:]) in ("open chrome","open notepad","open calculator")):
            rest=" ".join(words[2:])
            if not rest or rest in aliases:emit("HEARD hey alex"+(" "+rest if rest else ""))
            else:emit("UNSURE hey alex "+rest)
            return
    if s in aliases:emit("HEARD "+s)
with urllib.request.urlopen("http://127.0.0.1:8178/health",timeout=3):pass
with sd.InputStream(samplerate=16000,channels=1,dtype="int16",blocksize=1600,callback=callback):
    emit("READY")
    chunks=[]; quiet=0; pre=collections.deque(maxlen=3)
    while True:
        a=q.get()
        loud=np.sqrt(np.mean(a.astype(np.float32)**2))>120
        if not loud and not chunks:
            pre.append(a)
            continue
        if loud and not chunks:
            chunks.extend(pre)
            pre.clear()
        if loud or chunks:
            chunks.append(a);quiet=0 if loud else quiet+1
            if quiet>=5 or len(chunks)>=150:
                if len(chunks)>=8 and sum(float(np.sqrt(np.mean(x.astype(np.float32)**2)))>120 for x in chunks)>=3:
                    try:dispatch(transcribe(np.concatenate(chunks)))
                    except Exception as e:emit("MICERROR "+str(e))
                chunks=[];quiet=0
                pre.clear()
                while True:
                    try:q.get_nowait()
                    except queue.Empty:break
