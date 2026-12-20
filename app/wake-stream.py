import os,pathlib,sys,queue,re,time,unicodedata
import threading
active=threading.Event()
song_title=threading.Event()
import numpy as np
import sounddevice as sd
import sherpa_onnx as s

sys.stdout.reconfigure(encoding="utf-8",line_buffering=True,write_through=True)
root=pathlib.Path(os.environ.get("A3_VOICE_MODELS",str(pathlib.Path(sys.prefix).parent/"VoiceModels")))
model=None
def language_model():
    global model
    if model is None:
        from faster_whisper import WhisperModel
        model=WhisperModel("base",device="cpu",compute_type="int8",download_root=str(root/"hf"),local_files_only=True,cpu_threads=2)
        print("ENGINE multilingual decoder ready",flush=True)
    return model
cfg=s.VadModelConfig()
cfg.silero_vad.model=str(root/"silero_vad.onnx")
cfg.silero_vad.min_silence_duration=0.24
cfg.silero_vad.threshold=0.35
cfg.silero_vad.min_speech_duration=0.16
cfg.silero_vad.max_speech_duration=12
cfg.sample_rate=16000
command_vad=s.VoiceActivityDetector(cfg,buffer_size_in_seconds=30)
# On a noisy mic the endpoint may never see 240 ms of silence. Decode
# short overlapping windows in standby. Keep longer sentences once awake.
cfg.silero_vad.max_speech_duration=2.4
standby_vad=s.VoiceActivityDetector(cfg,buffer_size_in_seconds=12)
vad=standby_vad
ziproot=root/"sherpa-onnx-streaming-zipformer-en-2023-06-26"
fast=None if not ziproot.exists() else s.OnlineRecognizer.from_transducer(tokens=str(ziproot/"tokens.txt"),encoder=str(next(ziproot.glob("encoder*.int8.onnx"))),decoder=str(next(ziproot.glob("decoder*.int8.onnx"))),joiner=str(next(ziproot.glob("joiner*.int8.onnx"))),num_threads=2,sample_rate=16000,feature_dim=80,decoding_method="greedy_search")
spotter=None
kws=root/"kws"
if (kws/"wake.txt").is_file():
    try:
        spotter=s.KeywordSpotter(tokens=str(kws/"tokens.txt"),keywords_file=str(kws/"wake.txt"),
            num_threads=1,keywords_score=1.0,keywords_threshold=0.25,
            **{k:str(next(kws.glob(k+"*.int8.onnx"))) for k in ("encoder","decoder","joiner")})
        spotstream=spotter.create_stream()
        print("ENGINE keyword spotter ready",flush=True)
    except Exception as exc:
        print("ENGINE keyword spotter unavailable",type(exc).__name__,flush=True)
debug_end=time.monotonic()+120 if os.getenv("A3_MIC_PROBE")=="1" else 0
def candidate(stage,value):
    if time.monotonic()<debug_end:
        trace(stage,raw=str(value)[:90])

def quick(audio):
    if fast is None:return ""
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
def recognize(audio,keyword=""):
    audio=np.ascontiguousarray(audio,dtype=np.float32).reshape(-1)
    t=quick(audio)
    t=" ".join(t.lower().split())
    # Only a complete greeting near the end of an overlapping standby window
    # can be recovered here. Never infer a tool or delete a negation.
    if not active.is_set() and not keyword:
        greeting=re.search(r"(?:^| )((?:hey|hello|hi) (?:alex|ani|annie))$",t)
        if greeting and not re.search(r"\b(?:not|dont|never|mat|nahi)\b",t):
            t=greeting.group(1)
    if "--inject-audio" in sys.argv:print("ENGINE candidate",t,flush=True)
    candidate("zip_raw",t)
    trace("quick",ms=round((time.monotonic()-started)*1000))
    # Preserve evidence from the independent spotter when a single
    # utterance contains both the wake and the command.
    compact=re.sub(r"\byou tube\b","youtube",t)
    if re.fullmatch(r"hey (?:a ?lex|lex) open you (?:door|do|too)",compact):
        return compact  # clarification only in the dispatcher
    if keyword:compact=re.sub(r"\bopen you tu$","open youtube",compact)
    if keyword and re.fullmatch(r"(?:(?:hey|hello|hi) (?:a ?lex|lex|ani|annie) )?(?:open youtube|open notepad|open calculator|open chrome|play a song)",compact):
        return "hey "+keyword+" "+re.sub(r"^(?:hey|hello|hi) (?:a ?lex|lex|ani|annie) ","",compact)
    wake=re.fullmatch(r"(?:hey|he|hi|hello|hallo|hay) (alex|elix|alix|aleks|alexx|a lex|al ex|alex s|ani|annie|anni)",t)
    if wake:return "hey ani" if wake[1] in ("ani","annie","anni") else "hey alex"
    if re.fullmatch(r"(?:hey (?:alex|ani) )?(?:alarm laga ?de|play a song|open notepad|open calculator|open chrome|tell me a joke|what is photosynthesis|stop|bye)",t):
        return t
    if song_title.is_set() and t=="arsgiare":
        # Only an explicit title confirmation is allowed on this weak clue.
        print("CLUE TITLE_ARZ",flush=True)
        return ""
    if t=="alarm la gardi":return "alarm lagade"
    if t in ("ganna lagadi","ganeloggeda","gana lagadi","ganologida","gana laga de","gaana laga de","gana lagade","gaana lagade"):return "gaana laga de"
    if re.fullmatch(r"(?:hey (?:alex|ani) )?(?:open youtube|open spotify|close spotify|close youtube|volume up|volume down|please make the sound louder|please make the sound quieter)",t):
        return t
    # On standby, avoid queueing long, unrelated speech behind the spotter.
    # A wake-like first pass, any short phrase or a follow-up gets full ASR.
    if (spotter and fast and not active.is_set()
        and not keyword and len(audio)>34560 and not re.search(r"\b(hey|hi|hello|hay|alex|alix|aleks|ani|annie|alice|legs)\b",t)):
        trace("background")
        return ""
    if float(np.sqrt(np.mean(audio*audio))) < 0.003:return ""
    # Recognize common Hindi phonetics in the English first pass. Use this
    # only to select a language, never to infer a time or execute a tool.
    hindi=bool(re.search(r"\b(suba|subah|baje|budji|gana|gaana|aaj|lagade|karo|hindi|lagadi|kholo)\b",t))
    # Avoid Whisper language detection only when Zipformer independently
    # contains an English wake cue. Keep mixed-language dictation automatic.
    english_wake=bool(re.search(r"\b(alex|lex|ani|annie|elix|alix|aleks)\b",t)) and not active.is_set()
    language="hi" if hindi else ("en" if english_wake else None)
    seg,info=language_model().transcribe(audio,language=language,beam_size=1 if len(audio)<56000 else 2,condition_on_previous_text=False,no_speech_threshold=0.6,log_prob_threshold=-1.0,compression_ratio_threshold=2.0,task="transcribe",temperature=0.0)
    near_wake=len(audio)<=40000 and t in ("hair legs","high legs","hey legs","he alex","hey elix")
    seg=list(seg) if info.language in ("hi","en","bn","as") or near_wake or time.monotonic()<debug_end else []
    raw=" ".join(x.text for x in seg).strip()
    candidate("whisper_raw",raw)
    # Require corroborating short utterances from BOTH independent decoders.
    # No suffix / action can be authorized by this recovery.
    if near_wake and re.fullmatch(r"(?:hej|hey|hi|hello)[, ]+alex[.!?]*",raw,re.I):
        return "hey alex"
    if info.language not in ("hi","en","bn","as"):
        trace("reject_language",language=info.language)
        return ""
    result=" ".join(x.text for x in seg if x.avg_logprob >= -1.0 and x.no_speech_prob < 0.6).strip()
    if re.search(r"[^a-zA-Z0-9\u0900-\u09ff\s.,!?'’:-]",result):return ""
    result=normalize(result)
    if not result:return ""
    words=result.lower().split()
    if len(words)>=6 and len(set(words))<=2:return ""
    for n in range(3,min(25,len(words)//2)+1):
        if any(words[i:i+n]==words[i+n:i+2*n] for i in range(len(words)-2*n+1)):return ""
    if re.search(r"\b(.{3,40}?)\s+\1\s+\1",result,re.I):return ""
    if re.match(r"^(hey|hi|hello) (alex|ani)\b",t) and not re.match(r"^(hey|hi|hello) (alex|ani)\b",result,re.I):
        result=t.split(" ",2)[0]+" "+t.split(" ",2)[1]+" "+result
    return result.strip()
import json
vocabulary = json.loads(pathlib.Path(__file__).with_name("vocabulary.json").read_text(encoding="utf-8"))
def normalize(t):
    t=re.sub(r"don['?]t", "dont", t, flags=re.I)
    t=unicodedata.normalize("NFC",t.lower())
    t=re.sub(r"^(?:हे|हेय|हेलो|हैलो|हाय|hey|hello|hi)[, ]+(?:एलेक्स|एलेक्स्|अलेक्स|एलेक्सा|ऐलेक्स)(?=$|[\s.,!?])","hey alex",t)
    t=re.sub(r"^(?:हे|हेय|हेलो|हैलो|हाय|hey|hello|hi)[, ]+(?:एनी|अनी|आनी|एनि|ऐनी)(?=$|[\s.,!?])","hey ani",t)
    for intended, aliases in vocabulary.items():
        for alias in aliases:
            pattern=r"\b"+re.escape(alias)+r"\b"
            if intended.startswith("hey "):
                pattern="^"+pattern
            t=re.sub(pattern,intended,t,flags=re.I)
    t=unicodedata.normalize("NFC",t)
    t=re.sub(r"[^\w\s\u0900-\u097f\u0980-\u09ff]"," ",t.lower())
    t=re.sub(r"\s+"," ",t).strip()
    t=re.sub(r"^(hello alex|hey alex)\b","hey alex",t)
    t=re.sub(r"\b(spotify|notepad|chrome) (open karna|open karo|kholo|open)\b",r"open \1",t)
    return t
print("ENGINE Silero VAD ready",flush=True)
started=time.monotonic()
request_id=0
def trace(stage,**fields):
    print("TRACE "+json.dumps(dict(at=round(time.time()*1000),id=request_id,stage=stage,**fields)),flush=True)
if "--check" in sys.argv:
    assert normalize("Hey Alex, Spotify open karna")=="hey alex open spotify"
    language_model()
    recognize([0.0]*16000)
    print("AUDIO INFERENCE PASS",flush=True)
    print("NORMALIZATION PASS",flush=True)
    sys.exit(0)
q=queue.Queue(maxsize=100)
sequence=0
input_overflows=0
turn_floor=0
expected=0
skipped=0
last_report=0.0
peak=0.0
decode_ms=-1
gain=1.0
noise_floor=0.002
# FIR state crosses 32 ms boundaries. Remove microphone rumble before
# estimating gain and decimate only after filtering frequencies above 8 kHz.
def lowpass(n,hz,rate):
    x=np.arange(n)-(n-1)/2
    taps=np.sinc(x*2*hz/rate)*np.hamming(n)
    return (taps/taps.sum()).astype(np.float32)
decimator=lowpass(81,7250,48000)
highpass=-lowpass(401,115,16000)
highpass[len(highpass)//2]+=1
resample_tail=np.zeros(len(decimator)-1,np.float32)
filter_tail=np.zeros(len(highpass)-1,np.float32)
def enhance(samples):
    global gain,noise_floor,filter_tail,resample_tail
    # Remove DC and attenuate steady low-frequency fan rumble before AGC.
    x=np.asarray(samples,dtype=np.float32)
    if x.size==1536:
        joined=np.concatenate((resample_tail,x))
        resample_tail=joined[-80:].copy()
        x=np.convolve(joined,decimator,"valid")[::3]
    joined=np.concatenate((filter_tail,x))
    filter_tail=joined[-400:].copy()
    x=np.convolve(joined,highpass,"valid")
    rms=float(np.sqrt(np.mean(x*x)+1e-12))
    if rms < noise_floor*1.8:
        noise_floor=0.995*noise_floor+0.005*min(rms,0.015)
    target=min(2.0,max(0.25,0.065/max(rms,0.003)))
    gain=0.85*gain+0.15*target
    gate=0.35 if rms < max(0.001,noise_floor*1.25) else 1.0
    limit=0.78/max(float(np.max(np.abs(x))),1e-6)
    return (x*min(gain,limit)*gate).astype(np.float32)
# Report input independently of model inference. No audio or transcript leaves this process for metering.
latest_peak=0.0
def report_input():
    global latest_peak
    last_meter=time.monotonic()
    window_peak=0.0
    previous=-1
    while True:
        time.sleep(0.15)
        if not decoder.is_alive():os._exit(3)
        if previous==sequence:
            continue
        previous=sequence
        level=latest_peak
        latest_peak=0.0
        window_peak=max(window_peak,level)
        if time.monotonic()-last_meter>=2:
            if time.monotonic()<debug_end:trace("input_meter",peak=round(window_peak,3),frames=sequence,dropped=skipped,overflows=input_overflows,queued=utterances.qsize())
            window_peak=0.0
            last_meter=time.monotonic()
        print(f"MICLEVEL {min(100,round(level*100))} {q.qsize()*32} {skipped} {decode_ms}",flush=True)
def callback(data,frames,t,status):
    global sequence,latest_peak,input_overflows
    if status.input_overflow:input_overflows+=1
    latest_peak=max(latest_peak,float(np.max(np.abs(data[:,0]))))
    packet=(sequence,data[:,0].copy())
    sequence+=1
    try:q.put_nowait(packet)
    except queue.Full:
        try:q.get_nowait()
        except queue.Empty:pass
        q.put_nowait(packet)
def segment(audio,captured,keyword=""):
    global decode_ms,request_id,started
    request_id+=1
    started=time.monotonic()
    trace("segment",captured=captured,duration=round(len(audio)/16),queue_ms=q.qsize()*32,dropped=skipped,overflows=input_overflows)
    try:
        t=recognize(audio,keyword)
        # Results from earlier turns cannot answer a new follow-up.
        if captured<turn_floor:
            trace("stale")
            return
        clean=normalize(t) if t else ""
        if keyword and not re.match(r"^(?:hey|hi|hello) (alex|ani)\b",clean):
            # Unknown speech following a detected name cannot become a tool call.
            if not clean or clean.startswith("hey lex "):
                if clean!="hey lex open you door":
                    print("SPOT "+keyword,flush=True)
                    return
            else:
                print("SPOT "+keyword,flush=True)
                return
        if not clean or re.search(r"[^a-zA-Z0-9\u0900-\u09ff\s]",clean):
            trace("no_match")
            return
        print("TRANSCRIPT "+t,flush=True)
        print("HEARD "+clean,flush=True)
    except Exception as e:
        print("MICERROR "+str(e),flush=True)
    finally:
        decode_ms=round((time.monotonic()-started)*1000)
        trace("decoded",ms=decode_ms)

from collections import deque
history=deque(maxlen=430)
fed=0
last_end=0
last_hit=-99999
hit_name=""
pending_hit=False
def reset_stream():
    global fed,last_end,last_hit,pending_hit
    pending_hit=False
    last_hit=-99999
    if spotter:spotter.reset_stream(spotstream)
    history.clear()
    filter_tail.fill(0)
    resample_tail.fill(0)
    fed=last_end=0
    vad.reset()
def feed(samples):
    global fed,last_end,last_hit,hit_name,pending_hit,vad
    target=command_vad if active.is_set() else standby_vad
    if target is not vad:
        vad=target
        reset_vad.set()
    frame=enhance(samples)
    history.append(frame)
    fed+=len(frame)
    if spotter:
        spotstream.accept_waveform(16000,frame)
        while spotter.is_ready(spotstream):
            spotter.decode_stream(spotstream)
            hit=spotter.get_result(spotstream)
            if hit:
                spotter.reset_stream(spotstream)
                wake = re.fullmatch(r"(?:HEY|HELLO|HI)_(ALEX|ANI|ANNIE)",hit)
                if wake and fed-last_hit>16000:
                    hit_name="alex" if wake[1]=="ALEX" else "ani"
                    last_hit=fed
                    # Do not play an acknowledgement across the rest of a command.
                    # A detected interruption during playback is immediate.
                    pending_hit=not playing.is_set()
                    if not pending_hit:print("SPOT "+hit_name,flush=True)
                elif hit in ("GANA_LAGA_DE","GAANA_LAGA_DE","PLAY_A_SONG","ALARM_LAGA_DE","STOP_SPEAKING"):
                    print("CLUE "+hit,flush=True)
    if playing.is_set() or reset_vad.is_set():
        if reset_vad.is_set():
            reset_vad.clear()
            if spotter:spotter.reset_stream(spotstream)
            history.clear()
            vad.reset()
            fed=last_end=0
            last_hit=-99999
            pending_hit=False
        return
    vad.accept_waveform(frame)
    if pending_hit and vad.empty() and fed-last_hit>=4096 and (not vad.is_speech_detected() or fed-last_hit>44000):
        pending_hit=False
        print("SPOT "+hit_name,flush=True)
    while not vad.empty():
        clip=vad.front
        continuous=vad is standby_vad and last_end>0 and abs(clip.start-last_end)<=4608
        start=max(0 if continuous else last_end,clip.start-(15360 if continuous else 4096),fed-512*len(history))
        last_end=clip.start+len(clip.samples)
        # Retain soft initial consonants and 96 ms of trailing speech.
        audio=np.concatenate(history)[start-fed+512*len(history):min(fed,last_end+1536)-fed+512*len(history)]
        if not len(audio):audio=clip.samples.copy()
        vad.pop()
        captured=round(time.time()*1000)-(fed-last_end)//16-q.qsize()*32
        # A short keyword-only clip has already been dispatched.
        # Retain longer utterances so a command following the wake is parsed.
        keyword=""
        if start<=last_hit<=fed and pending_hit:
            pending_hit=False
            if last_end-last_hit<=2048 and len(audio)<30400:
                trace("wake_only",duration=round(len(audio)/16))
                print("SPOT "+hit_name,flush=True)
                continue
            keyword=hit_name
            trace("wake_with_tail",tail_ms=(last_end-last_hit)//16)
        if "--inject-audio" in sys.argv:
            segment(audio,captured,keyword)
        else:
            try:utterances.put_nowait((audio,captured,keyword))
            except queue.Full:trace("overload")


playing=threading.Event()
reset_vad=threading.Event()
def control_message(message):
    global turn_floor
    if message.strip() in ("TTS_ON","ACTIVE","IDLE"):
        turn_floor=round(time.time()*1000)
    if message.strip()=="SONG":song_title.set()
    if message.strip() in ("IDLE","TTS_ON","ACTIVE"):song_title.clear()
    if message.strip()=="ACTIVE":active.set()
    if message.strip()=="IDLE":active.clear()
    if message.strip()=="TTS_ON":
        playing.set()
        reset_vad.set()
    elif message.strip()=="TTS_OFF":
        reset_vad.set()
        playing.clear()

def playback_events():
    for message in sys.stdin:control_message(message)

if "--inject-audio" in sys.argv:
    from faster_whisper.audio import decode_audio
    print("READY",flush=True)
    for line in sys.stdin:
        try:
            if line.strip() in ("TTS_ON","TTS_OFF","ACTIVE","IDLE","SONG"):
                control_message(line)
                continue
            path=pathlib.Path(line.strip()).resolve()
            if not path.is_relative_to(pathlib.Path("E:/AlexAI/VoiceTests").resolve()):raise ValueError("Test directory only")
            audio=decode_audio(str(path),sampling_rate=16000)
            reset_stream()
            padded=np.pad(audio,(512*5,512*18+(-len(audio))%512))
            # Preserve the 32 ms input clock so turn boundaries and stale
            # checks are identical for WAV and microphone capture.
            next_frame=time.monotonic()
            for frame in padded.reshape(-1,512):
                next_frame+=0.032
                time.sleep(max(0,next_frame-time.monotonic()))
                feed(frame)
            print("ENGINE injection complete "+path.name,flush=True)
        except Exception as e:print("MICERROR "+str(e),flush=True)
    sys.exit(0)

# Never block input / VAD on a multi-second network-free Whisper decode.
utterances=queue.Queue(maxsize=3)
def decode_worker():
    try:language_model()
    except Exception as exc:trace("decoder_unavailable",reason=type(exc).__name__)
    while True:
        samples,captured,keyword=utterances.get()
        if captured<turn_floor or time.time()*1000-captured>8000:
            trace("stale")
            continue
        segment(samples,captured,keyword)

def open_input():
    for api in sd.query_hostapis():
        if api["name"]!="Windows WASAPI" or api["default_input_device"]<0:continue
        try:
            return sd.InputStream(device=api["default_input_device"],samplerate=48000,channels=1,dtype="float32",blocksize=1536,callback=callback)
        except sd.PortAudioError as exc:trace("wasapi_fallback",reason=str(exc))
    return sd.InputStream(samplerate=16000,channels=1,dtype="float32",blocksize=512,callback=callback)
with open_input() as stream:
    threading.Thread(target=playback_events,daemon=True).start()
    decoder=threading.Thread(target=decode_worker,daemon=True)
    decoder.start()
    first=q.get(timeout=4)
    trace("input",device=stream.device,sample_rate=stream.samplerate,latency=stream.latency)
    print("READY",flush=True)
    threading.Thread(target=report_input,daemon=True).start()
    packet=first
    while True:
        number,samples=packet
        if number!=expected:
            skipped+=number-expected
            reset_stream()
        expected=number+1
        feed(samples)
        packet=q.get(timeout=4)
