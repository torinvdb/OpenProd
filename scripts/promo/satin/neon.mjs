// Satin source score. No changes to the bundled song catalogue.
import {emptySong,synthTrack,drumTrack,clip,fx,steps} from "../../../src/songs/build.ts";
import {writeFileSync} from "node:fs";
const p=emptySong("Night Glass / Long Play",120,["Signal","Drive"]);
p.master.glue=.15;p.master.vol=-2;p.arrangeLen=15;
const arp=synthTrack(p,"Arp",165,{wave1:"sawtooth",wave2:"triangle",mix:.38,detune:7,unison:2,spread:9,cutoff:450,res:1.1,fenv:670,fd:.13,fs:.06,keytrack:0,a:.009,d:.17,s:.41,r:.11,gain:.8},-7);
arp.auto=[{target:"cutoff",points:[[0,470],[6,320],[10.5,3400],[15,1450],[24,1850],[32,2400],[44,1320],[52,2550],[58,1500]]}];
arp.pan=-.13;arp.sendA=.13;
fx(arp,"delay",{time:.75,feedback:.22,mix:.18,pingpong:1});
const bass=synthTrack(p,"Bass",194,{wave1:"triangle",wave2:"sawtooth",mix:.51,detune:0,sub:.16,cutoff:245,fenv:470,fd:.1,fs:0,res:.75,keytrack:0,a:.005,d:.17,s:.87,r:.03,gain:1},-2);
bass.auto=[{target:"vol",points:[[0,-42],[25,-32],[27,-6],[28.6,0]]}];
const drums=drumTrack(p,"Pulse",337,{bd:"kick-floor-f",sd:{sample:"snare-tight",tune:-3,level:.37},cp:{sample:"clap-dry",level:.205},hh:{sample:"hat-tight",level:.19}},-4.3);
fx(drums,"reverb",{size:.24,mix:.063,damp:3900});
const pad=synthTrack(p,"Haze",265,{wave1:"sawtooth",wave2:"triangle",mix:.4,detune:8,unison:3,spread:15,cutoff:1100,res:.84,fenv:430,a:.15,d:.47,s:.64,r:.4,gain:.64},-12);
pad.sendA=.32;
const lead=synthTrack(p,"Skyline",32,{wave1:"sawtooth",wave2:"square",mix:.18,detune:-8,unison:3,spread:11,cutoff:1950,fenv:760,res:1.05,a:.033,d:.24,s:.62,r:.12,lfoPitch:.025,lfoRate:5.4,gain:.77},-8);
lead.sendA=.24;lead.pan=.18;
fx(lead,"delay",{time:.75,feedback:.18,mix:.12,pingpong:1});
const place=(t,start,len,notes,i=0)=>{
  const c=clip(t,i,t.name,t===drums?4:len,notes.sort((a,b)=>a.t-b.t));
  t.lane.push({start,len,clip:c.id});
};
const a=[],h=[],b=[],mel=[];
const note=(t,p,d,v)=>({t,p,d,v});
const voicings=[[53,60,63,68,72],[49,56,60,65,68],[56,60,63,67,72],[51,58,63,65,70]];
for(let bar=0;bar<15;bar++){
  const t=bar*4, chord=voicings[bar===14?0:bar>=11?(bar-11)%4:bar%4];
  const root=chord[0]-12;
  for(const [j,k] of [1,3,2,4,1,3,2,bar%2?3:0].entries()){
    if(t+j*.5<58)a.push(note(t+j*.5,chord[k],j%3===0?.4:.31,j%3===0?.82:.59));
  }
  if(bar)for(const n of chord.slice(0,4))h.push(note(t+.01,n,bar===14?1.65:3.55,.62));
  if(bar>=6)for(const [j,off] of [.38,.88,1.5,1.86,2.4,2.89,3.5].entries()){
    if(t+off<58)b.push(note(t+off,root+(j===3?12:j===6&&bar%2?7:0),j===2?.24:.34,.84));
  }
}
for(const [t,n,d] of [[16,72,1.3],[17.5,75,.4],[18,77,.85],[19,75,.35],[19.5,72,.35],[20,68,1.7],[22,65,.88],[23,68,.77],[24,72,1.35],[25.5,75,.4],[26,77,.83],[27,80,.38],[27.5,75,.4],[28,77,1.65]]){
  if(t<28)mel.push(note(t+16,n,d,.8));
  mel.push(note(t+28,n,d,.79));
}
place(arp,0,60,a);place(pad,0,60,h);place(bass,0,60,b);place(lead,0,60,mel);
const kit=[...steps("bd","X.....x.x.......",.8),...steps("sd","....x.......x...",.68),...steps("hh","..x...x...x...x.",.48)];
place(drums,16,16,kit);
place(drums,32,26,[...steps("bd","X...x...x...x...",.83),...steps("cp","....x.......x...",.66),...steps("sd","....x.......x...",.75),...steps("hh","..x...x...x..xx.",.56)],1);
// Replace generated timestamps with stable clip, effect and track IDs.
for(const [i,t] of p.tracks.entries()){
  t.id="satin-track-"+i;
  t.fx.forEach((fx,j)=>{fx.id="satin-fx-"+i+"-"+j;});
  t.slots.forEach((clip,j)=>{
    if(!clip)return;
    const id="satin-clip-"+i+"-"+j;
    for(const entry of t.lane)if(entry.clip===clip.id)entry.clip=id;
    clip.id=id;
  });
}
writeFileSync(process.argv[2]+"/Night-Glass.openprod",JSON.stringify(p));
