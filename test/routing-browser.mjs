import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview } from "vite";
import { writeFile } from "node:fs/promises";
import { encodeWav } from "../src/io/wav.ts";

test("Sound Design routes, two frames and a trimmed sampler survive patch recall and restart", async t => {
  const server = await preview({preview:{host:"127.0.0.1",port:0}});
  t.after(()=>server.close());
  const browser = await chromium.launch(process.env.OPENPROD_CHROME ? {executablePath:process.env.OPENPROD_CHROME} : {channel:"chrome"});
  t.after(()=>browser.close());
  const page = await browser.newPage({viewport:{width:1280,height:844}, reducedMotion:"reduce"});
  const dir = process.env.OPENPROD_PROOFS;
  page.setDefaultTimeout(7000);
  const errors = [];
  page.on("pageerror", e=>errors.push(e.message));
  const click = name=>page.getByRole("button",{name,exact:true}).click();
  const control = name=>page.getByLabel(name,{exact:true});
  const patch = async name=>{
    await control("Patch name").fill(name);
    await click("Save patch");
    return control("My patches").inputValue();
  };
  const reboot = async ()=>{
    await click("Save");
    await page.reload();
    await click("Start the studio");
    await page.waitForFunction(()=>window.openprodApi);
  };
  await page.goto(server.resolvedUrls.local[0]);
  await click("Engineer sounds");
  await click("Songs");
  await click("New");
  await click("Sound Design");
  await click("New synth");
  await click("All controls");
  await click("Two-frame wavetable");
  await control("Frame A 2").fill("28");
  await control("Frame B 5").fill("17");
  await control("Morph to B").fill("61");
  for(const [i, [src,dst,n]] of [["sine","pan",32],["triangle","pitch",-9],["velocity","cutoff",-70]].entries()){
    await click("Add route");
    await control("Source "+(i+1)).selectOption(src);
    await control("Destination "+(i+1)).selectOption(dst);
    await control("Amount "+(i+1)).fill(String(n));
  }
  await page.evaluate(()=>{
    const a=openprodApi, tr=a.project().tracks[0];
    Object.assign(tr.instrument.params,{cutoff:2350,lfoRate:3.1,a:0.016,d:0.24,s:0.33,r:0.18});
    tr.name="Prism keys";
    const line=[60,67,70,75,74,67,63,58,60,67,72,77,75,74,67,63];
    tr.slots[0]={id:"prism",name:"Arch",len:8,color:170,notes:line.map((p,i)=>({p,t:i/2,v:[0.88,0.58,0.71,0.48][i%4],d:i%4===0?0.72:0.33}))};
    tr.lane=[{start:0,len:8,clip:"prism"}];
    a.changed();
  });
  const id=await patch("Prism keys");
  const before=await page.evaluate(()=>openprod.track.instrument.params);
  assert.deepEqual(before.routes.map(r=>r.amount),[0.32,-0.09,-0.7]);
  assert.equal(before.frameB[4],0.17);
  await reboot();
  await click("All controls");
  assert.deepEqual(await page.evaluate(()=>openprod.track.instrument.params),before);
  await click("Remove route 1");
  await click("Remove frame B");
  await control("My patches").selectOption(id);
  await click("Use on track");
  assert.deepEqual(await page.evaluate(()=>openprod.track.instrument.params),before);
  await click("Audition");
  await page.waitForFunction(()=>document.querySelector(".bench-scope output").textContent.includes("dBFS"));
  if (dir) {
    await page.screenshot({path:dir+"/OpenProd-routing.png"});
    await writeFile(dir+"/Prism-keys.openprod",await page.evaluate(()=>openprodApi.save()));
  }
  await page.locator(".br-close").click();
  await page.setViewportSize({width:390,height:844});
  await page.locator(".matrix").scrollIntoViewIfNeeded();
  assert.ok(await page.evaluate(()=>document.querySelector(".bench").scrollWidth<=innerWidth));
  if (dir) await page.screenshot({path:dir+"/OpenProd-routing-mobile.png"});
  await page.setViewportSize({width:1280,height:844});
  const [sr,stats,bytes]=await page.evaluate(async()=>{
    const a=openprodApi,b=await a.render({beats:8,master:-16});
    return [openprod.ctx.sampleRate,a.measure(b),a.base64(a.encode(b))];
  });
  t.diagnostic(JSON.stringify({sr,...stats}));
  assert.ok(stats.truePeakDb<0 && stats.lufs>-23);
  if(dir) await writeFile(dir+"/Prism-keys.wav",Buffer.from(bytes,"base64"));
  await click("New sampler");
  const choose=page.waitForEvent("filechooser");
  await click("Load sample");
  const x=Float32Array.from({length:44100},(_,i)=>0.45*Math.cos(2*Math.PI*225*(i/44100-0.25)));
  await (await choose).setFiles({name:"edge.wav",mimeType:"audio/wav",buffer:Buffer.from(encodeWav([x],44100))});
  await control("Trim start").fill("25");
  await control("Trim end").fill("75");
  await click("Loop off");
  await control("Loop smoothing").fill("12");
  const sampler=await patch("Soft edges");
  await reboot();
  await control("Design track").selectOption({index:1});
  await control("Loop smoothing").fill("0");
  await control("My patches").selectOption(sampler);
  await click("Use on track");
  assert.equal(await control("Loop smoothing").inputValue(),"12");
  await click("Audition");
  await page.waitForFunction(()=>document.querySelector(".bench-scope output").textContent.includes("dBFS"));
  assert.deepEqual(errors,[]);
});
