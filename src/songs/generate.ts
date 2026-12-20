// Genre recipes describe a rhythm and palette. The seed controls musical choices,
// while every generated project and clip still receives a fresh editor ID.
import { clip, drumTrack, emptySong, padNote, synthTrack } from "./build.ts";
import type { Note, Track } from "../core/project.ts";

export type Form = "Song" | "Beat" | "Loop";
export type Recipe = {
  bpm:number; key:number; scale:"Minor"|"Major"|"Dorian"; swing:number;
  density:number; kick:string; snare:"Backbeat"|"Half time"; color:"Soft"|"Bright"|"Dark";
};
export const genres:Record<string,Recipe> = {
  "Deep house": { bpm:124, key:5, scale:"Minor", swing:20, density:62, kick:"x...x...x...x...", snare:"Backbeat", color:"Dark" },
  "Boom bap": { bpm:88, key:2, scale:"Dorian", swing:48, density:42, kick:"x.....x...x.....", snare:"Backbeat", color:"Soft" },
  "Drum and bass": { bpm:172, key:7, scale:"Minor", swing:5, density:85, kick:"x.........x.....", snare:"Backbeat", color:"Bright" },
  "Downtempo": { bpm:106, key:0, scale:"Major", swing:26, density:36, kick:"x.....x.....x...", snare:"Half time", color:"Soft" }
};
const scales={ Minor:[0,2,3,5,7,8,10], Major:[0,2,4,5,7,9,11], Dorian:[0,2,3,5,7,9,10] };

export function validRecipe(r:Recipe){
  return !!r && [r.bpm,r.key,r.swing,r.density].every(Number.isInteger) && r.bpm>=60 && r.bpm<=200 &&
    r.key>=0 && r.key<12 && r.swing>=0 && r.swing<=60 && r.density>=0 && r.density<=100 &&
    typeof r.kick==="string" && /^[x.]{16}$/.test(r.kick) && r.kick.includes("x") &&
    Object.hasOwn(scales,r.scale) && ["Backbeat","Half time"].includes(r.snare) && ["Soft","Bright","Dark"].includes(r.color);
}

export function generate(r:Recipe,form:Form,seed:number,name:string){
  if(!validRecipe(r) || !Number.isInteger(seed) || seed<0 || seed>999999) throw Error("Check the recipe and seed.");
  let state=seed;
  const rand=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  const pick=<T>(choices:T[])=>choices[Math.floor(rand()*choices.length)];
  const density=r.density/100;
  const key=36+r.key-(r.key>8?12:0);
  const pitch=(n:number)=>key+12*Math.floor(n/7)+scales[r.scale][(n+70)%7];
  const progression=pick([[0,-2,-1,3],[0,3,-2,4],[0,0,3,-1],[0,-2,2,-1]]);
  const hook=[0,pick([2,4]),pick([4,5,7]),pick([2,4]),pick([1,3]),0];
  const song=form==="Song", beat=form==="Beat";
  const scenes=song?["Intro","Groove","Theme","Answer","Break","Lift","Return","Exit"]:[form];
  const p=emptySong(name+" "+seed,r.bpm,scenes);
  p.generator={recipe:{...r},form,seed,name};
  p.swing=r.swing/100;
  p.arrangeLen=scenes.length*4;
  const tone={Dark:840,Soft:1450,Bright:2600}[r.color];
  const drums=drumTrack(p,"Pulse",15,{bd:{decay:0.56,level:.82},sd:{level:.46,decay:.7},cp:{level:.3,decay:.65}},-7);
  const hats=drumTrack(p,"Shuffle",44,{hh:{level:.19,decay:.55},sh:{level:.21,decay:.52},rim:{level:.15,decay:.48}},-11);
  hats.pan=.14;
  const bass=beat?null:synthTrack(p,"Bass",171,{wave1:"triangle",wave2:"sawtooth",mix:.18,detune:0,sub:.07,
    cutoff:tone*.32,res:1,fenv:470,a:.006,d:.13,s:.52,r:.038,gain:.77},-6);
  const keys=beat?null:synthTrack(p,"Chords",205,{wave1:"triangle",wave2:"square",mix:.12,detune:4,
    cutoff:tone,res:.65,fenv:520,a:.024,d:.31,s:.23,r:.21},-15);
  const lead=beat?null:synthTrack(p,"Hook",281,{wave1:"triangle",wave2:"sawtooth",mix:.14,detune:3,
    cutoff:tone*1.15,res:.8,fenv:1150,a:.008,d:.16,s:.21,r:.12,fm:r.color==="Bright"?.08:0},-11);
  if(lead && keys){lead.sendB=.13;keys.sendA=.14;keys.pan=-.13;}
  const snare=r.snare==="Half time"?[8]:[4,12];
  const bassSteps=[2,5,7,10,13,14].filter(i=>r.kick[i]!=="x" && (i===2 || i===10 || rand()<density));
  if(!bassSteps.length)bassSteps.push(2,10);
  const answer=pick([1,2,4]);
  for(const [section,title] of scenes.entries()){
    const notes:Note[][]=[[],[],[],[],[]];
    const add=(part:number,t:number,n:number,d:number,v:number)=>notes[part].push({t,p:n,d,v});
    const hit=(pad:string,t:number,v:number)=>add(["bd","sd","cp"].includes(pad)?0:1,t,padNote(pad),.12,v);
    const intro=song && section===0, space=song && (section===4 || section===5), exit=song && section===7;
    const full=!song || [2,3,6].includes(section);
    for(let bar=0;bar<4;bar++){
      const root=progression[bar],base=4*bar;
      const lift=song && section===5;
      for(let i=0;i<16;i++){
        const t=base+i/4;
        if(!space && r.kick[i]==="x")hit("bd",t,i===0?1:.88+.08*rand());
        if(!space && snare.includes(i))hit(r.color==="Dark"?"cp":"sd",t,.73+.1*rand());
        if(lift && bar>=2 && i%(bar===3?2:4)===0)hit("sd",t,.25+.38*(bar-2+i/16)/2);
        if(space && !lift)continue;
        if(i%4===2 || (i%2===0 && rand()<density*.65))hit("hh",t,i%4===2?.68:.33);
        if(i%2 && rand()<density*.53)hit("sh",t,.24+rand()*.26);
        if(i===15 && bar%2 && rand()<density)hit("rim",t,.43);
      }
      if(beat)continue;
      if(!intro && !space && (!exit || bar<2)) for(const i of bassSteps){
        const degree=i===14 && bar%2?4:i===7?7:0;
        const n=pitch(root+degree);
        add(2,base+i/4,n<29?n+12:n,i%2?.17:.33,.77+.16*rand());
      }
      if(!exit && (!intro || bar>=2)){
        for(const offset of space?[0]:[.75,2.5]){
          for(const k of [0,2,4,6])add(3,base+offset,pitch(root+k)+12,space?2.6:.42,.5+rand()*.12);
        }
      }
      if(full || (lift && bar>1)){
        const rhythm=r.snare==="Half time"?[0,3,6,9,12,14]:[0,3,6,8,11,14];
        for(const [j,i] of rhythm.entries()){
          if((j===1 || j===4) && rand()>density)continue;
          const degree=hook[j]+(bar%2 && j>=3?answer:0)+(section===3 && j<3?2:0);
          add(4,base+i/4,pitch(root+degree)+24,j%3===0?.52:.27,.56+.21*rand());
        }
        if(section===6 && bar===3)add(4,base+3.75,pitch(7)+24,.16,.6);
      }
    }
    for(const [part,tr] of ([drums,hats,bass,keys,lead] as (Track|null)[]).entries()){
      if(!tr || !notes[part].length)continue;
      const c=clip(tr,section,title,16,notes[part].sort((a,b)=>a.t-b.t));
      tr.lane.push({clip:c.id,start:section*16,len:16});
    }
  }
  return p;
}
