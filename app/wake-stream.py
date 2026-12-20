import pathlib,sys,queue,re,time,unicodedata
import numpy as np
import sounddevice as sd
import sherpa_onnx as s
from faster_whisper import WhisperModel
sys.stdout.reconfigure(encoding="utf-8",line_buffering=True,write_through=True)
root=pathlib.Path(r"E:\AlexAI\VoiceModels")
model=WhisperModel("base",device="cpu",compute_type="int8",download_root=str(root/"hf"),local_files_only=True,cpu_threads=4)
cfg=s.VadModelConfig()
cfg.silero_vad.model=str(root/"silero_vad.onnx")
cfg.silero_vad.min_silence_duration=0.24
cfg.silero_vad.threshold=0.35
cfg.silero_vad.min_speech_duration=0.16
cfg.sample_rate=16000
vad=s.VoiceActivityDetector(cfg,buffer_size_in_seconds=30)
ziproot=root/"sherpa-onnx-streaming-zipformer-en-2023-06-26"
fast=s.OnlineRecognizer.from_transducer(tokens=str(ziproot/"tokens.txt"),encoder=str(next(ziproot.glob("encoder*.int8.onnx"))),decoder=str(next(ziproot.glob("decoder*.int8.onnx"))),joiner=str(next(ziproot.glob("joiner*.int8.onnx"))),num_threads=2,sample_rate=16000,feature_dim=80,decoding_method="greedy_search")
def quick(audio):
    st=fast.create_stream()
    st.accept_waveform(16000,audio)
    st.accept_waveform(16000,np.zeros(8000,dtype=np.float32))
    st.input_finished()
    while fast.is_ready(st):fast.decode_stream(st)
    t=fast.get_result(st).lower()
    t=re.sub(r"^hay alex\b","hey alex",t)
    t=re.sub(r"\byou tube\b","youtube",t)
    t=re.sub(r"^hale ex\b","hey alex",t)
    t=re.sub(r"\bspottify\b","spotify",t)
    # Confine acoustic aliases to explicit app controls.
    m=re.fullmatch(r"(hey alex|hey ani|ha alex) (open|close) (you two|youtube|spottified|spotify)",t)
    if m:
        wake,verb,app=m.groups()
        wake="hey alex" if wake=="ha alex" else wake
        app="youtube" if app=="you two" else "spotify" if app=="spottified" else app
        return f"{wake} {verb} {app}"
    return t
def recognize(audio):
    audio=np.ascontiguousarray(audio,dtype=np.float32).reshape(-1)
    t=quick(audio)
    # Standalone aliases arm the local listener only, never execute a command.
    if len(audio)<32000 and re.fullmatch(r"(?:hello|hallo|yellow|helo|hey|hay|hi) (?:alex|alix|aleks|alec|alexx|a lex|al ex|alex s|alice|a legs)", t.strip()):
        return "hey alex"
    if t.strip() in ("alex","hello alex","yellow alex","hey alex","hi alex","hey alice","hello alice","hey legs"):
        return "hey alex"
    if t.strip() in ("hey ani","hello ani","hi ani"):
        return "hey ani"
    if re.fullmatch(r"(?:hey (?:alex|ani) )?(?:open youtube|open spotify|close spotify|close youtube|volume up|volume down|please make the sound louder|please make the sound quieter)",t):
        return t
    seg,info=model.transcribe(audio,beam_size=2,condition_on_previous_text=False,no_speech_threshold=0.6,log_prob_threshold=-1.0,initial_prompt="Hey Alex, Hey Ani, yes sir, gaana laga de, Arz Kiya Hai, alarm laga de, subah saat baje, YouTube kholo, YouTube band karo, aaj ki news sunao, weather kya hai, open Notepad",task="transcribe",temperature=0.0)
    if info.language not in ("hi","en"):return ""
    result=" ".join(x.text for x in seg if x.avg_logprob >= -1.0 and x.no_speech_prob < 0.6).strip()
    result=re.sub(r"[^a-zA-Z0-9\u0900-\u097f\s.,!?-]"," ",result).strip()
    if not result:return ""
    words=result.lower().split()
    if len(words)>=6 and len(set(words))<=2:return ""
    if re.search(r"\b(.{3,40}?)\s+\1\s+\1",result,re.I):return ""
    if re.match(r"^(hey|hi|hello) (alex|ani)\b",t) and not re.match(r"^(hey|hi|hello) (alex|ani)\b",result,re.I):
        result=t.split(" ",2)[0]+" "+t.split(" ",2)[1]+" "+result
    return result.strip()
import json
vocabulary = json.loads(pathlib.Path(__file__).with_name("vocabulary.json").read_text(encoding="utf-8"))
def normalize(t):
    t=re.sub(r"don['?]t", "dont", t, flags=re.I)
    for intended, aliases in vocabulary.items():
        for alias in aliases:
            pattern=r"\b"+re.escape(alias)+r"\b"
            if intended.startswith("hey "):
                pattern="^"+pattern
            t=re.sub(pattern,intended,t,flags=re.I)
    t=unicodedata.normalize("NFC",t)
    t=re.sub(r"[^\w\s\u0900-\u097f\u0980-\u09ff]"," ",t.lower())
    t=re.sub(r"\s+"," ",t).strip()
    t=re.sub(r"^(hey legs|hairlegs|hey alice|hello alex|hey alex|alex)\b","hey alex",t)
    t=re.sub(r"\b(spotify|notepad|chrome) (open karna|open karo|kholo|open)\b",r"open \1",t)
    return t
print("ENGINE multilingual faster-whisper base INT8 + Silero VAD loaded",flush=True)
if "--check" in sys.argv:
    assert normalize("Hey legs, Spotify open karna")=="hey alex open spotify"
    recognize([0.0]*16000)
    print("AUDIO INFERENCE PASS",flush=True)
    print("NORMALIZATION PASS",flush=True)
    sys.exit(0)
q=queue.Queue(maxsize=100)
sequence=0
expected=0
skipped=0
last_report=0.0
peak=0.0
decode_ms=-1
gain=1.0
noise_floor=0.002
def enhance(samples):
    global gain,noise_floor
    # Remove DC and attenuate steady low-frequency fan rumble before AGC.
    x=np.asarray(samples,dtype=np.float32)
    x=x-float(np.mean(x))
    rms=float(np.sqrt(np.mean(x*x)+1e-12))
    if rms < noise_floor*1.8:
        noise_floor=0.995*noise_floor+0.005*min(rms,0.015)
    target=min(2.0,max(0.25,0.065/max(rms,0.003)))
    gain=0.85*gain+0.15*target
    gate=0.35 if rms < max(0.001,noise_floor*1.25) else 1.0
    limit=0.78/max(float(np.max(np.abs(x))),1e-6)
    return (x*min(gain,limit)*gate).astype(np.float32)
# Report input independently of model inference. No audio or transcript leaves this process for metering.
import threading
latest_peak=0.0
def report_input():
    global latest_peak
    previous=-1
    while True:
        time.sleep(0.15)
        if previous==sequence:
            continue
        previous=sequence
        level=latest_peak
        latest_peak=0.0
        print(f"MICLEVEL {min(100,round(level*100))} {q.qsize()*32} {skipped} {decode_ms}",flush=True)
def callback(data,frames,t,status):
    global sequence,latest_peak
    latest_peak=max(latest_peak,float(np.max(np.abs(data[:,0]))))
    packet=(sequence,data[:,0].copy())
    sequence+=1
    try:q.put_nowait(packet)
    except queue.Full:
        try:q.get_nowait()
        except queue.Empty:pass
        q.put_nowait(packet)
def emit(audio):
    t=recognize(audio)
    if t and not re.search(r"[^a-zA-Z0-9\u0900-\u097f\s.,!?-]",t):
        clean=normalize(t)
        if clean and not re.search(r"[^a-zA-Z0-9\u0900-\u097f\s]",clean):
            print("TRANSCRIPT "+t,flush=True)
            print("HEARD "+clean,flush=True)
if "--inject-audio" in sys.argv:
    from faster_whisper.audio import decode_audio
    print("READY",flush=True)
    for line in sys.stdin:
        try:
            path=pathlib.Path(line.strip()).resolve()
            if not path.is_relative_to(pathlib.Path("E:/AlexAI/VoiceTests").resolve()):raise ValueError("Test directory only")
            audio=decode_audio(str(path),sampling_rate=16000)
            emit(enhance(audio))
            print("ENGINE injection complete "+path.name,flush=True)
        except Exception as e:print("MICERROR "+str(e),flush=True)
    sys.exit(0)
with sd.InputStream(samplerate=16000,channels=1,dtype="float32",blocksize=512,callback=callback):
    print("READY",flush=True)
    threading.Thread(target=report_input,daemon=True).start()
    while True:
        number,samples=q.get()
        if number!=expected:
            skipped+=number-expected
            vad.reset()
        expected=number+1
        processed=enhance(samples)
        vad.accept_waveform(processed)
        while not vad.empty():
            audio=vad.front.samples.copy()
            vad.pop()
            try:
                started=time.monotonic()
                t=recognize(audio)
                decode_ms=round((time.monotonic()-started)*1000)
            except Exception as e:
                print("MICERROR "+str(e),flush=True)
                continue
            if t and not re.search(r"[^a-zA-Z0-9\u0900-\u097f\s.,!?-]",t):
                clean=normalize(t)
                if clean and not re.search(r"[^a-zA-Z0-9\u0900-\u097f\s]",clean):
                    print("TRANSCRIPT "+t,flush=True)
                    print("HEARD "+clean,flush=True)
