import hmac, io, json, logging, os, sys, threading, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import soundfile as sf
import torch
sys.path.insert(0, os.getenv('MITHI_MODEL_DIR', '/models/mithi'))
from run import Mithi, SR
logging.basicConfig(level=os.getenv('LOG_LEVEL','INFO'))
log=logging.getLogger('klassyfic-mithi')
PORT=int(os.getenv('PORT','8080'))
MODEL_DIR=os.getenv('MITHI_MODEL_DIR','/models/mithi')
API_KEY=os.getenv('MITHI_TTS_API_KEY','')
CPU_THREADS=max(1,int(os.getenv('MITHI_CPU_THREADS','4')))
VOICES={'satvik','anirban','nakul','vasant','siddhant','charvi','ahana','vaidehi','malini','jahnavi'}
LANGUAGES={'mr','hi','en'}
model=None
model_error=None
model_lock=threading.Lock()
def load_model():
 global model,model_error
 started=time.monotonic()
 try:
  torch.set_num_threads(CPU_THREADS)
  model=Mithi(MODEL_DIR,device='cpu')
  log.info('Mithi loaded in %.1fs; device=cpu; threads=%s; sample_rate=%s',time.monotonic()-started,CPU_THREADS,SR)
 except Exception as exc:
  model_error=str(exc)[:500]
  log.exception('Mithi initialization failed')
class Handler(BaseHTTPRequestHandler):
 server_version='KlassyficMithi/1.0'
 def log_message(self,fmt,*args): log.info('%s - %s',self.address_string(),fmt%args)
 def respond(self,status,body,content_type='application/json'):
  data=body if isinstance(body,bytes) else json.dumps(body).encode()
  self.send_response(status); self.send_header('Content-Type',content_type); self.send_header('Content-Length',str(len(data))); self.send_header('Cache-Control','no-store'); self.send_header('X-Content-Type-Options','nosniff'); self.end_headers(); self.wfile.write(data)
 def do_GET(self):
  if self.path!='/health': return self.respond(404,{'error':'Not found'})
  ready=model is not None and model_error is None
  return self.respond(200 if ready else 503,{'status':'ok' if ready else 'starting','model':'mithi-v2-flash','model_ready':ready,'model_load_error':model_error,'device':'cpu','cpu_threads':CPU_THREADS,'sample_rate':SR})
 def do_POST(self):
  if self.path!='/synthesize': return self.respond(404,{'error':'Not found'})
  if not API_KEY or not hmac.compare_digest(self.headers.get('X-API-Key',''),API_KEY): return self.respond(403,{'error':'Invalid or missing API key'})
  if model is None: return self.respond(503,{'error':'Mithi model is not ready','model_load_error':model_error})
  try:
   length=int(self.headers.get('Content-Length','0'))
   if length<=0 or length>65536: return self.respond(413,{'error':'Request body must be between 1 and 65536 bytes'})
   payload=json.loads(self.rfile.read(length)); text=payload.get('text'); lang=payload.get('lang','mr'); voice=payload.get('voice','charvi')
   if not isinstance(text,str) or not text.strip() or len(text)>5000: return self.respond(400,{'error':'text must contain 1 to 5000 characters'})
   if lang not in LANGUAGES: return self.respond(400,{'error':'lang must be mr, hi or en'})
   if voice not in VOICES: return self.respond(400,{'error':'Unsupported voice'})
   started=time.monotonic()
   with model_lock: audio=model.synthesize(text,lang=lang,voice=voice)
   output=io.BytesIO(); sf.write(output,audio,SR,format='WAV',subtype='PCM_16')
   log.info('Synthesis complete: lang=%s voice=%s chars=%s audio_seconds=%.2f elapsed_seconds=%.2f',lang,voice,len(text),len(audio)/SR,time.monotonic()-started)
   return self.respond(200,output.getvalue(),'audio/wav')
  except Exception as exc:
   log.exception('Mithi synthesis failed'); return self.respond(500,{'error':str(exc)[:500]})
if not API_KEY: raise RuntimeError('MITHI_TTS_API_KEY is required')
threading.Thread(target=load_model,name='mithi-model-loader',daemon=True).start()
ThreadingHTTPServer(('0.0.0.0',PORT),Handler).serve_forever()
