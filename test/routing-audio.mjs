import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";

test("held voice edits and mismatched stereo loop edges at two rates", async t => {
  const server = await createServer({server:{host:"127.0.0.1",port:0,watch:null,open:false}});
  t.after(() => server.close());
  await server.listen();
  const browser = await chromium.launch(process.env.OPENPROD_CHROME ? {executablePath:process.env.OPENPROD_CHROME} : {channel:"chrome"});
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(server.resolvedUrls.local[0]);
  for (const sr of [44100,48000]) {
    const result = await page.evaluate(async sr => {
      const {Sampler,Synth} = await import("/src/core/instruments.ts");
      const {defaultSynth} = await import("/src/core/project.ts");
      const jump = a => Math.max(...a.slice(1).map((v,i) => Math.abs(v-a[i])));
      const loops = [];
      for (const seamMs of [0,12]) {
        const c = new OfflineAudioContext(2,sr,sr);
        const sampler = new Sampler(c,c.destination,{a:0.002,r:0.1,root:60,gain:0.5,loop:true,start:0.25,end:0.75,seamMs});
        const b = c.createBuffer(2,Math.round(sr*0.4),sr);
        for (let i=0;i<b.length;i++) {
          b.getChannelData(0)[i] = Math.sin(2*Math.PI*102.5*(i/sr-0.1)+Math.PI/2);
          b.getChannelData(1)[i] = -b.getChannelData(0)[i];
        }
        sampler.buffer=b;
        sampler.play({time:0,pitch:60,dur:1,vel:1});
        const out=await c.startRendering();
        loops.push([0,1].map(ch=>jump(out.getChannelData(ch).slice(sr*0.12,sr*0.94))));
        if (b.getChannelData(0)[sr/10]!==1) throw Error("modified source");
      }
      const c = new OfflineAudioContext(2,sr,sr);
      const p = {...defaultSynth(), wave1:"sine",mix:0,cutoff:1200,res:0.7,fenv:0,gain:0.8,s:1,
        routes:[{source:"velocity",target:"pan",amount:-1}],harmonics:[1,0,0,0,0,0,0,0],frameB:[0,1,0,0,0,0,0,0],morph:0};
      const synth = new Synth(c,c.destination,p);
      synth.play({time:0,pitch:48,vel:1,dur:2});
      const change = c.suspend(0.342);
      const rendering = c.startRendering();
      await change;
      p.routes[0].amount=1; p.morph=1; p.cutoff=620; p.gain=0.56;
      synth.update();
      await c.resume();
      const out=await rendering;
      const rms = a=>Math.sqrt(a.reduce((x,y)=>x+y*y,0)/a.length);
      return { loops, edit:[0,1].map(i=>{
        const x=out.getChannelData(i);
        return [rms(x.slice(sr*0.15,sr*0.31)), rms(x.slice(sr*0.56,sr*0.85)), jump(x.slice(sr*0.31,sr*0.5))];
      }) };
    },sr);
    t.diagnostic(JSON.stringify({sr,...result}));
    for(const [i, x] of result.loops[0].entries()) {
      assert.ok(x>0.95);
      assert.ok(result.loops[1][i]<0.01);
    }
    const [left,right]=result.edit;
    assert.ok(left[0]>0.2 && left[1]<0.001 && right[0]<0.001 && right[1]>0.1);
    assert.ok(Math.max(left[2],right[2])<0.025);
  }
});
