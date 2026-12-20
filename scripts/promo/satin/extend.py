"""Reprise bars from the existing 24-bit master at native sample rate."""
from pathlib import Path
import sys,json,struct,subprocess,hashlib
import numpy as np
old,d=map(Path,sys.argv[1:])
here=Path(__file__).parent
plan=json.loads((here/'timeline.json').read_text())
p=json.loads((old/'Night-Glass.openprod').read_text())
p["arrangeLen"]=22
spans=plan['masterSourceBeats']
for tr in p['tracks']:
 if tr['name']=='Pulse':
  first,second=tr['lane']
  first.update(start=20,len=24)
  second.update(start=44,len=42)
 else:
  c=tr['slots'][0];tr['lane'][0]['len']=c['len']=88
  notes=[];pts=[];u=0
  for a,b in spans:
   notes.extend(dict(n,t=n['t']+u-a) for n in c['notes'] if a<=n['t']<b)
   if tr.get('auto'):
    orig=tr['auto'][0]['points']
    def val(t):
     return float(np.interp(t,*zip(*orig)))
    pts.extend([[u,val(a)]]+[[u+t-a,v] for t,v in orig if a<t<b]+[[u+b-a-.01,val(b)]])
   u+=b-a
  c['notes']=notes
  if pts:tr['auto'][0]['points']=pts
(d/'Night-Glass.openprod').write_text(json.dumps(p))
# Preserve the exact noise realization of the original convolver.
pcm=subprocess.check_output(['ffmpeg','-v','error','-i',here/'Night-Glass.flac','-f','s24le','-'])
hdr=bytearray(struct.pack('<4sI8sIHHIIHH4sI',b'RIFF',0,b'WAVEfmt ',16,1,2,44100,264600,6,24,b'data',0))
x=np.frombuffer(pcm,np.uint8).reshape(-1,2,3).astype(np.int32)
x=(x[:,:,0]+256*x[:,:,1]+65536*x[:,:,2]+2**23)%2**24-2**23
out=x[:1416].copy()
fade=plan['crossfadeSamplesBeforeJoin']
w=np.sin(np.linspace(0,np.pi/2,fade))[:,None]**2
for a,b in spans:
 i=1416+a*22050
 if a:
  out[-fade:]=np.rint(out[-fade:]*(1-w)+x[i-fade:i]*w)
 out=np.vstack((out,x[i:1416+b*22050]))
struct.pack_into('<I',hdr,4,36+len(out)*6)
struct.pack_into('<I',hdr,40,len(out)*6)
(d/'Night-Glass.wav').write_bytes(hdr+out.astype('<i4').view(np.uint8).reshape(-1,4)[:,:3].tobytes())
if hashlib.sha256((d/'Night-Glass.wav').read_bytes()).hexdigest()!=plan['wavSHA256']:
 raise ValueError('Satin score mismatch')
print('peak' ,abs(out).max()/2**23,'frames',len(out))
