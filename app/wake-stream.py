import pathlib,sys,queue,re,time,unicodedata
import numpy as np
import sounddevice as sd
import sherpa_onnx as s
from faster_whisper import WhisperModel
sys.stdout.reconfigure(encoding="utf-8",line_buffering=True)
root=pathlib.Path(r"E:\AlexAI\VoiceModels")
model=WhisperModel("base",device="cpu",compute_type="int8",download_root=str(root/"hf"),local_files_only=True,cpu_threads=4)
cfg=s.VadModelConfig()
cfg.silero_vad.model=str(root/"silero_vad.onnx")
cfg.silero_vad.min_silence_duration=0.24
cfg.silero_vad.threshold=0.30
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
    seg,_=model.transcribe(audio,beam_size=3,condition_on_previous_text=False,initial_prompt="Hey Alex. Hindi and English voice commands, song titles, artist names, YouTube, Spotify. Play karo, gaana bajao, agla video chalao.")
    return " ".join(x.text for x in seg).strip()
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
print("ENGINE multilingual faster-whisper base INT8 + Silero VAD loaded")
if "--check" in sys.argv:
    assert normalize("Hey legs, Spotify open karna")=="hey alex open spotify"
    recognize([0.0]*16000)
    print("AUDIO INFERENCE PASS")
    print("NORMALIZATION PASS")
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
    target=min(8.0,max(1.0,0.065/max(rms,0.003)))
    gain=0.85*gain+0.15*target
    gate=0.35 if rms < max(0.001,noise_floor*1.25) else 1.0
    return np.clip(x*gain*gate,-0.98,0.98).astype(np.float32)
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
        sys.stdout.write(f"MICLEVEL {min(100,round(level*100))} {q.qsize()*32} {skipped} {decode_ms}\n")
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
with sd.InputStream(samplerate=16000,channels=1,dtype="float32",blocksize=512,callback=callback):
    print("READY",flush=True)
    threading.Thread(target=report_input,daemon=True).start()
    while True:
        number,samples=q.get()
        if number!=expected:
            skipped+=number-expected
            vad.reset()
        expected=number+1
        vad.accept_waveform(enhance(samples))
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
            if t:
                sys.stdout.write("TRANSCRIPT "+t+"\n")
                sys.stdout.write("HEARD "+normalize(t)+"\n")
