import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview } from "vite";
import { writeFile, readFile } from "node:fs/promises";
import { encodeWav } from "../src/io/wav.ts";

test("layered keys, group mix, sends and portable reload", async t => {
  const server = await preview({preview:{host:"127.0.0.1",port:0}});
  t.after(()=>server.close());
  const browser = await chromium.launch(process.env.OPENPROD_CHROME ? {executablePath:process.env.OPENPROD_CHROME} : {channel:"chrome"});
  t.after(()=>browser.close());
  const dir = process.env.OPENPROD_PROOFS, errors=[];
  async function fresh(width) {
    const page=await browser.newPage({viewport:{width,height:844},reducedMotion:"reduce"});
    page.setDefaultTimeout(6000);
    page.on("pageerror",e=>errors.push(e.message));
    await page.goto(server.resolvedUrls.local[0]);
    return page;
  }
  let page=await fresh(1280);
  const click=name=>page.getByRole("button",{name,exact:true}).click();
  const ctl=name=>page.getByLabel(name,{exact:true});
  const set=async(name,n)=>{
    await ctl(name).fill(String(n));
    await ctl(name).press("Tab");
  };
  const file=async(button,name,buffer)=>{
    const picker=page.waitForEvent("filechooser");
    await click(button);
    await (await picker).setFiles({name,mimeType:name.endsWith(".wav")?"audio/wav":"application/json",buffer});
  };
  await click("Engineer sounds");
  await click("Songs");
  await click("New");
  await click("Sound Design");
  await click("New sampler");
  await click("All controls");
  for (const second of [false,true]) {
    const x=Float32Array.from({length:26460},(_,i)=>{
      const sec=i/44100, a=2*Math.PI*261.625565*sec;
      return second ? Math.exp(-7*sec)*(.32*Math.sin(2*a)+.14*Math.sin(4*a)+.09*Math.sin(6*a)) :
        .38*Math.sin(a)+.09*Math.sin(3*a)+.045*Math.sin(5*a);
    });
    await file("Add layer",second?"Silk.wav":"Reed.wav",Buffer.from(encodeWav([x],44100)));
    await page.waitForFunction(n=>openprod.track.instrument.params.zones?.length===n,second?2:1);
    await set("Lowest key",second?60:36);
    await set("Highest key",96);
    if(!second) {
      await set("Start %",3);
      await set("End %",77);
      await click("Loop layer");
      await set("Smooth ms",8);
    } else {
      await set("Velocity min %",65);
      await set("Level %",83);
    }
  }
  await click("Hear overlap");
  await page.waitForFunction(()=>document.querySelector(".bench-scope output").textContent.includes("dBFS"));
  await ctl("Patch name").fill("Silk reed");
  await click("Save patch");
  const patch=await ctl("My patches").inputValue();
  await click("Remove layer");
  await ctl("My patches").selectOption(patch);
  await click("Use on track");
  await page.evaluate(()=>{
    const a=openprodApi,p=a.project(),tr=p.tracks[0];
    p.name="Silk reed";p.bpm=120;
    tr.name="Reed";
    const line=[60,67,70,74,72,67,63,58,60,63,67,75,74,70,67,63];
    tr.slots[0]={id:"silk",name:"Reed",len:8,color:180,notes:line.map((p,i)=>({p,t:i/2,v:i%3===0?.57:.91,d:i===0?1.3:.39}))};
    tr.lane=[{start:0,len:8,clip:"silk"}];
    const low=structuredClone(tr);
    low.id="low";low.name="Low";low.vol=-12;low.slots[0].id="lowclip";low.lane[0].clip="lowclip";
    low.slots[0].notes=[48,44,51,46].map((p,i)=>({p,t:2*i,v:.71,d:1.5}));
    p.tracks.push(low);a.changed();
  });
  assert.equal(await page.evaluate(()=>openprod.track.instrument.params.zones.length),2);
  await ctl("Sample layer").selectOption("0");
  if(dir) await page.screenshot({path:dir+"/Silk-layers.png"});
  await click("Mixer");
  await ctl("Reed output").selectOption("Music");
  await ctl("Low output").selectOption("Bass");
  await ctl("Music insert").selectOption("Warm");
  await page.evaluate(()=>{openprodApi.arrangement();openprodApi.play(0)});
  await page.waitForFunction(()=>{
    const a=openprod.engine.groups.get("Music").meter,x=new Float32Array(a.fftSize);
    a.getFloatTimeDomainData(x);return x.some(v=>Math.abs(v)>.01);
  });
  assert.ok(await ctl("Music insert").isDisabled());
  if(dir) await page.screenshot({path:dir+"/Silk-groups.png"});
  await page.evaluate(()=>openprodApi.stop());
  await click("solo Music group");
  const measure=async(only)=>page.evaluate(async id=>{
    const b=await openprod.render_offline({beats:3,tail:1,only:id?new Set([id]):undefined});
    const x=b.getChannelData(0);
    return Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length);
  },only);
  const low=await measure("low"),solo=await measure();
  await click("mute Music group");
  const muted=await measure();
  await click("mute Music group");
  await click("solo Music group");
  const bass=await measure("low");
  assert.ok(solo>.001 && bass>.001 && muted<1e-6 && low<1e-6);
  const sends=await page.evaluate(async()=>{
    const [tr,bass]=openprod.project.tracks;
    const g=openprod.project.groups.Music;
    tr.sendB=.6;bass.mute=true;
    const levels=[];
    for(const [vol,mute] of [[0,false],[-6,false],[0,true]]){
      g.vol=vol;g.mute=mute;
      const b=await openprod.render_offline({beats:1,tail:2});
      const x=b.getChannelData(0).slice(Math.round(b.sampleRate*1.1));
      levels.push(Math.sqrt(x.reduce((s,v)=>s+v*v,0)/x.length));
    }
    tr.sendB=0;bass.mute=false;g.mute=false;return levels;
  });
  t.diagnostic(JSON.stringify({low,solo,muted,bass,sends}));
  assert.ok(sends[0]>.0001 && Math.abs(sends[1]/sends[0]-.501)<.02 && sends[2]<1e-6);
  await click("Songs");
  const dl=page.waitForEvent("download");
  await click("Export project");
  const bytes=await readFile(await (await dl).path());
  const p=JSON.parse(bytes);
  assert.equal(p.assets.length,2);
  if(dir) await writeFile(dir+"/Silk-reed.openprod",bytes);
  await page.close();
  page=await fresh(390);
  await click("Start the studio");
  await click("Songs");
  await file("Import project","Silk-reed.openprod",bytes);
  await page.waitForFunction(()=>openprod.project.name==="Silk reed" && openprod.samples.size===2);
  await click("Save");
  await page.reload();
  await click("Start the studio");
  await page.waitForFunction(()=>window.openprod?.samples.size===2);
  const restored=await measure("low");
  t.diagnostic(JSON.stringify({restored,bass}));
  assert.ok(Math.abs(restored-bass)<1e-6);
  await click("Sound Design");
  await click("All controls");
  await ctl("Sample layer").selectOption("0");
  assert.equal(await ctl("Smooth ms").inputValue(),"8");
  assert.ok(await page.locator(".layers").evaluate(el=>el.scrollWidth<=el.clientWidth));
  await page.locator(".layers").scrollIntoViewIfNeeded();
  if(dir) await page.screenshot({path:dir+"/Silk-mobile.png"});
  await click("Mixer");
  assert.equal(await ctl("Music insert").inputValue(),"Warm");
  await click("mute Bass group");
  assert.ok(await measure("low")<1e-6);
  assert.deepEqual(errors,[]);
});
