// Run after build. Capture both raw deck outputs on one audio clock, upstream of EQ and crossfade.
import { chromium } from "playwright-core";
import {preview} from "vite";
import assert from "node:assert/strict";
import {writeFile} from "node:fs/promises";

const server=await preview({preview:{host:"127.0.0.1",port:0}});
const browser=await chromium.launch(process.env.OPENPROD_CHROME?{executablePath:process.env.OPENPROD_CHROME}:{channel:"chrome"});
const results=[];
try {
  for(const mode of ["idle","imports","blocked","blocked"]){
    const page=await browser.newPage({reducedMotion:"reduce"});
    await page.goto(server.resolvedUrls.local[0]);
    await page.locator(".studio-entry").click();
    await page.waitForFunction(()=>window.openprodApi);
    const row=await page.evaluate(async mode=>{
      const d=openprodApi.dj;
      await d.ready();
      const ctx=openprod.ctx,sr=ctx.sampleRate;
      const wait=n=>new Promise(done=>setTimeout(done,n));
      await ctx.resume();
      const blob=new Blob([`class Probe extends AudioWorkletProcessor {
        constructor(){super();this.hit=[false,false]}
        process(inputs){
          for(let ch=0;ch<2;ch++){
            const x=inputs[ch][0];
            if(this.hit[ch]||!x)continue;
            for(let n=0;n<x.length;n++)if(Math.abs(x[n])>0.2){
              this.hit[ch]=true;this.port.postMessage({ch,frame:currentFrame+n,value:x[n]});break;
            }
          }
          return true;
        }
      } registerProcessor("probe",Probe)`],{type:"application/javascript"});
      const url=URL.createObjectURL(blob);
      await ctx.audioWorklet.addModule(url);
      URL.revokeObjectURL(url);
      const probe=new AudioWorkletNode(ctx,"probe",{numberOfInputs:2,numberOfOutputs:1});
      probe.connect(ctx.destination);
      const hits=[];
      probe.port.onmessage=e=>hits[e.data.ch]=e.data;
      const [a,b]=openprodDj.decks;
      for(const [i,deck] of [a,b].entries()){
        const buf=ctx.createBuffer(1,8*sr,sr);
        buf.getChannelData(0).fill(.6,i?0:sr*2,(i?0:sr*2)+128);
        deck.load({id:String(i),title:"Marker "+i,firstBeat:0,bpm:120,key:"8B",keyName:"C",duration:8,cues:[]},buf);
        deck.node.connect(probe,0,i);
      }
      const bulk=ctx.createBuffer(1,16*sr,sr);
      const samples=bulk.getChannelData(0);
      for(let i=0;i<samples.length;i++)samples[i]=.15*Math.sin(i*2*Math.PI*220/sr);
      const bytes=openprodApi.encode(bulk);
      const jobs=Array.from({length:10},(_,i)=>new File([bytes],"load"+i+".wav",{type:"audio/wav"}));
      let armed,first,stall,post,started=0;
      const original=b.launchAt.bind(b);
      b.launchAt=time=>{armed=time;original(time);};
      const send=openprodDj.worker.postMessage.bind(openprodDj.worker);
      openprodDj.worker.postMessage=(...args)=>{started++;return send(...args);};
      const sample=()=>{
        const [x,y]=d.state();
        return {at:ctx.currentTime,offset:x.beat-y.beat,incoming:y.beat,confirmed:b.launchReport??null};
      };
      d.play(0);await wait(200);d.automix(32,4);
      const pending=mode==="idle"?Promise.resolve([]):d.importFiles(jobs);
      const end=performance.now()+6000;
      while(performance.now()<end){
        if(armed && !stall && mode==="blocked" && ctx.currentTime>=armed-.04){
          const begin=performance.now();
          // A controlled main-thread stall around the scheduled frame. Audio thread stays live.
          while(performance.now()-begin<200){}
          stall=sample();
        }
        if(d.mixing?.phase==="mix") first??=sample();
        if(first && hits[0] && hits[1] && ctx.currentTime>armed+.45){post=sample();break;}
        await wait(4);
      }
      const during=started;
      d.pause(0);d.pause(1);
      const imported=(await pending).length;
      return {mode,sr,scheduled:Math.round(armed*sr),hits,deltaFrames:hits[1]?.frame-hits[0]?.frame,first,stall,post,during,imported};
    },mode);
    results.push(row);console.log(JSON.stringify(row));await page.close();
  }
  if(process.env.DJ_TRACE)await writeFile(process.env.DJ_TRACE,JSON.stringify(results,null,2));
  for(const row of results){
    assert.ok(Math.abs(row.deltaFrames)<=2);
    assert.ok(Math.abs(row.post.offset-4)<.01);
    if(row.mode!=="idle")assert.equal(row.imported,10);
    if(process.argv.includes("--strict")){
      assert.equal(row.during,0);
      assert.equal(row.post.confirmed.actual,row.hits[1].frame);
      assert.equal(row.post.confirmed.scheduled,row.scheduled);
    }
  }
} finally {await browser.close();await server.close();}
