"""Verify AAC against the exact mastered PCM and inspect decoded frame samples."""
from pathlib import Path
import sys,subprocess as sp,hashlib,json
import numpy as np
d=Path(sys.argv[1])
movie=d/'OpenProd-Satin.mp4'
wav=Path(sys.argv[2])/'Night-Glass.wav'
def pcm(p):
    return np.frombuffer(sp.check_output(['ffmpeg','-loglevel','error','-i',p,'-vn','-af','pan=mono|c0=0.5*c0+0.5*c1','-ar','44100','-f','f32le','-']),np.float32)
a,b=pcm(wav),pcm(movie)
trim=int(np.flatnonzero(abs(a)>1e-5)[0])
first=int(np.flatnonzero(abs(b)>.001)[0])
cue=240*735
pre=float(np.max(abs(b[:cue])))
print('source trim',trim,'first decoded > -60 dBFS',first,'frame',first//735,'pre-contact peak',pre)
assert first//735==240 and pre<.001
align=[]
for beat in range(0,88,4):
    src=a[trim+beat*22050:trim+beat*22050+8192]
    dst=b[cue+beat*22050-735:cue+beat*22050+8192+735]
    lag=int(np.argmax(np.correlate(dst,src,'valid')))-735
    cor=float(np.corrcoef(src,dst[735+lag:735+lag+8192])[0,1])
    print('beat',beat,'lag samples',lag,'correlation',round(cor,6))
    align.append([beat,lag,cor])
    assert abs(lag)<6 and cor>.97
info=json.loads(sp.check_output(['ffprobe','-v','error','-show_entries','stream=width,height,r_frame_rate,duration,codec_name,nb_frames,channels','-of','json',movie]))
print(info)
assert info['streams'][0]['nb_frames']=='2880' and movie.stat().st_size<20*1024*1024
frames=[0,90,132,178,205,239,240,265,286,302,319,340,375,470,600,710,914,1354,1800,2242,2460,2640,2879]
raw=sp.check_output(['ffmpeg','-v','error','-i',movie,'-vf','scale=160:90,format=gray','-f','rawvideo','-'])
video=np.frombuffer(raw,np.uint8).reshape(-1,90,160)
assert len(video)==2880 and info['streams'][0]['r_frame_rate']=='60/1'
diff=np.abs(np.diff(video.astype(np.int16),axis=0)).mean(axis=(1,2))
print("lowest frame maximum",video.max((1,2)).min(),"peak frame delta",diff.max(),"at",diff.argmax()+1)
assert video.max((1,2)).min()>35
cx,cy=map(lambda v:round(float(v)/8),(d/'positions-0').read_text().splitlines()[240].split()[1:3])
print('contact centre',video[239:242,cy,cx])
assert video[240,cy,cx]>video[239,cy,cx]
# Detect a missed render even in a dark room.
assert video.std(axis=(1,2)).min()>2
select='select='+'+'.join('eq(n\\,'+str(i)+')' for i in frames)
sp.run(['ffmpeg','-y','-loglevel','error','-i',movie,'-vf',select,'-fps_mode','vfr','-start_number','0',d/'decoded%02d.png'],check=True)
def sheet(files,cols,size,name):
    sp.run(['montage',*files,'-background','#050910','-tile',str(cols)+'x','-geometry',size+'+2+2',d/name],check=True,stderr=sp.DEVNULL)
shot=lambda i:d/('decoded%02d.png'%frames.index(i))
sheet(list(map(shot,[0,132,205,240,286,319,375,600,914,1354,1800,2242,2460,2640,2879])),3,'552x310','Satin-frames.jpg')
sheet(list(map(shot,[239,240,302,470,914,1354,1800,2242,2460,2640,2879])),3,'320x180','small.jpg')
sp.run(['convert',shot(240),'-quality','96',d/'Satin-contact.jpg'],check=True)
rows=json.loads((d/'studio.json').read_text())
for name in ['mix','arrange']:
    beats=np.array([r[0] for r in rows[name]])
    assert np.all(np.diff(beats)>0) and beats[0]<78 and beats[-1]>88
    print(name,'captures',len(beats),'median gap in seconds',round(float(np.median(np.diff(beats))*.5),4))
plan=json.loads((Path(__file__).parent/'timeline.json').read_text())
assert info['streams'][0]['duration']=='48.000000'
assert abs(float(info['streams'][1]['duration'])-48)<.001
assert hashlib.sha256(wav.read_bytes()).hexdigest()==plan['wavSHA256']
manifest={**plan,'firstDecodedAboveMinus60dBFS':first,'preContactPeak':pre,'alignmentBeatLagSamplesCorrelation':align,
 'sha256':{f.name:hashlib.sha256(f.read_bytes()).hexdigest() for f in (wav,movie,wav.with_suffix('.openprod'))}}
(d/'Satin-timeline.json').write_text(json.dumps(manifest,indent=2))
