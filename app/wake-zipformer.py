import pathlib, sys, queue, re
import numpy as np
import sounddevice as sd
import sherpa_onnx as s
import openwakeword
sys.stdout.reconfigure(encoding="utf-8",line_buffering=True)
root=pathlib.Path(r"E:\AlexAI\VoiceModels")
model=next(root.glob("sherpa-onnx-streaming-zipformer-en-*"))
def file(prefix):
    return str(next(model.glob(prefix+"*.int8.onnx")))
r=s.OnlineRecognizer.from_transducer(tokens=str(model/"tokens.txt"),encoder=file("encoder"),decoder=file("decoder"),joiner=file("joiner"),num_threads=2,enable_endpoint_detection=True,rule1_min_trailing_silence=1.0,rule2_min_trailing_silence=0.35,rule3_min_utterance_length=15)
cfg=s.VadModelConfig()
cfg.silero_vad.model=str(root/"silero_vad.onnx")
cfg.silero_vad.min_silence_duration=0.35
cfg.sample_rate=16000
vad=s.VoiceActivityDetector(cfg,buffer_size_in_seconds=30)
print("ENGINE Sherpa Zipformer + Silero loaded; openWakeWord imported, custom model unavailable")
if "--check" in sys.argv: sys.exit(0)
q=queue.Queue(maxsize=64)
def callback(data,frames,t,status):
    try:q.put_nowait(data[:,0].copy())
    except queue.Full:pass
stream=r.create_stream()
with sd.InputStream(samplerate=16000,channels=1,dtype="float32",blocksize=512,callback=callback):
    print("READY")
    while True:
        a=q.get()
        vad.accept_waveform(a)
        while not vad.empty():vad.pop()
        stream.accept_waveform(16000,a)
        while r.is_ready(stream):r.decode_stream(stream)
        if r.is_endpoint(stream):
            t=r.get_result(stream).strip().lower()
            r.reset(stream)
            if t:
                print("TRANSCRIPT "+t)
                print("HEARD "+t)
