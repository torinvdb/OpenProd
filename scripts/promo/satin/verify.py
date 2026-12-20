"""Check the timing budget and decode the short contact and synth proof."""
from pathlib import Path
import json,sys,subprocess as sp
import numpy as np

here=Path(__file__).parent
plan=json.loads((here/'timeline.json').read_text())
fps=plan['fps']
frames=plan['frames']
cue=plan['contactFrameZeroBased']
rate=plan['sampleRate']
assert frames==fps*48 and rate%fps==0
assert (frames-cue)*plan['bpm']==88*60*fps
assert plan['shots'][-1]['frame']==frames
assert all(abs(row['beat']-(row['frame']-cue)/30)<.00001 for row in plan['shots'])
assert sum(b-a for a,b in plan['masterSourceBeats'])==92  # Includes the unused tail.
assert (here/'Night-Glass.flac').stat().st_size<5*1024**2
budget=(3010+256)*1000*48/8+3010000/8
assert budget<20*1024**2
print(frames,'frames, 22 bars, contact frame',cue,'estimated payload ceiling',budget,'bytes before mux')
if sys.argv[1]=='plan':
    sys.exit(0)
d=Path(sys.argv[1])
movie=d/'proof.mp4'
streams=json.loads(sp.check_output(['ffprobe','-v','error','-show_streams','-of','json',movie]))['streams']
assert int(streams[0]['nb_frames'])==plan['proofFrames'] and streams[0]['r_frame_rate']=='60/1'
def decode(*args):
    return sp.check_output(['ffmpeg','-v','error','-i',movie,*args,'-'])
audio=np.frombuffer(decode('-vn','-ac','1','-f','f32le'),np.float32)
onset=int(np.flatnonzero(abs(audio)>.001)[0])
assert onset//(rate//fps)==cue
video=np.frombuffer(decode('-an','-vf','scale=160:90,format=gray','-f','rawvideo'),np.uint8).reshape(-1,90,160)
x,y=[round(float(n)/8) for n in (d/'positions-0').read_text().splitlines()[cue].split()[1:3]]
assert video[cue,y,x]>video[cue-1,y,x]+40
assert video.std(axis=(1,2)).min()>2
sweep=json.loads((d/'source/synth.json').read_text())
assert len(sweep)==51 and sweep[0][2]<sweep[-1][2]
assert np.abs(video[420].astype(float)-video[560]).mean()>.05
print('Verified',movie,'onset sample',onset,'contact frame',cue,'sweep Hz',sweep[0][2],sweep[-1][2])
