import test from "node:test";
import assert from "node:assert/strict";
import {preview} from "vite";
import {chromium} from "playwright-core";
import {readFile,writeFile} from "node:fs/promises";

test("generated samples survive failed writes and play in a different project",async t=>{
  const server=await preview({preview:{host:"127.0.0.1",port:0}});
  t.after(()=>server.close());
  const browser=await chromium.launch(process.env.OPENPROD_CHROME?{executablePath:process.env.OPENPROD_CHROME}:{channel:"chrome"});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1280,height:900},reducedMotion:"reduce"});
  const errors=[],dir=process.env.OPENPROD_PROOFS;
  page.setDefaultTimeout(12000);
  page.on("pageerror",e=>errors.push(e.message));
  const click=name=>page.getByRole("button",{name,exact:true}).click();
  const field=name=>page.locator(".generator").getByLabel(name,{exact:true});
  const boot=async()=>{await page.locator(".studio-entry").click();await page.waitForFunction(()=>window.openprodApi)};
  const gen=async()=>{await click("Songs");await click("Generate music")};
  const shot=async name=>{if(dir)await page.screenshot({path:dir+"/"+name+".png"})};
  await page.route("**/*",route=>route.request().url().startsWith(server.resolvedUrls.local[0])?route.continue():route.abort());
  await page.goto(server.resolvedUrls.local[0]);await boot();
  const before=await page.evaluate(()=>openprodApi.save());
  await gen();
  await field("Seed").fill("472");
  await field("BPM").fill("120");
  await page.evaluate(()=>{
    const add=IDBObjectStore.prototype.add;
    IDBObjectStore.prototype.add=function(value,key){
      const result=add.call(this,value,key);
      if(String(key).startsWith("generated:")){
        IDBObjectStore.prototype.add=add;
        this.transaction.abort();
      }
      return result;
    };
  });
  await click("Save to Samples");
  await page.getByText(/Could not save. Check device/).waitFor();
  const save=async()=>{
    await click("Save to Samples");
    await page.getByText("Saved in Samples → Generated.").waitFor();
  };
  await save();
  await field("Preview / WAV").selectOption("Bass hit");
  await save();
  await field("Create").selectOption("Beat");
  await save();
  await shot("Sample-save");
  assert.equal(await page.evaluate(()=>openprodApi.save()),before);
  await page.locator(".generator").getByText("Close",{exact:true}).click();
  await click("New");
  await click("Save");
  await page.reload();await boot();
  await click("Samples");
  const items=page.locator(".br-item").filter({hasText:"Deep house 472"});
  await items.nth(2).waitFor();
  assert.equal(await items.count(),3);
  await shot("Generated");
  for(const [i,text] of ["Loop 120","Bass hit 120","Beat 120"].entries()){
    const row=items.filter({hasText:text});
    await row.hover();
    await row.getByTitle("Load on a new track").click();
    await page.waitForFunction(n=>openprod.samples.size>=n,i+1);
  }
  await click("Save");
  await page.reload();await boot();
  await page.waitForFunction(()=>openprod.samples.size===3);
  const result=await page.evaluate(async()=>{
    const lengths=openprod.project.tracks.map((track,i)=>{
      const clip={id:"test"+i,name:"Playback",len:4,color:120,notes:[{p:60,t:0,d:3,v:.85}]};
      track.slots[0]=clip;track.lane=[{clip:clip.id,start:i*4,len:4}];
      return openprod.engine.channels.get(track.id).inst.buffer.duration;
    });
    openprodApi.tempo(120);
    const b=await openprodApi.render({beats:12});
    const peaks=[0,2,4].map(sec=>b.getChannelData(0).slice(sec*b.sampleRate,(sec+.7)*b.sampleRate).reduce((p,x)=>Math.max(p,Math.abs(x)),0));
    return {lengths,peaks};
  });
  t.diagnostic(JSON.stringify(result));
  assert.deepEqual(result.lengths,[8,1,8]);
  assert.ok(result.peaks.every(p=>p>.005 && p<1));
  assert.deepEqual(errors,[]);
});
