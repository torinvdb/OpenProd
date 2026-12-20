import test from "node:test";
import assert from "node:assert/strict";
import {chromium} from "playwright-core";
import {preview} from "vite";
import {readFile,writeFile} from "node:fs/promises";
import {readSmf} from "../src/io/smf.ts";
import {unzip,zip} from "../src/io/zip.ts";
import {fromM3u,toRekordboxXml} from "../src/dj/library.ts";
import {newClip} from "../src/core/project.ts";
import {emptySong,synthTrack} from "../src/songs/build.ts";

test("offline local adapter, exported WAV stems and MIDI, XML cue and playlist exchange",async t=>{
  const server=await preview({preview:{host:"127.0.0.1",port:0}});
  t.after(()=>server.close());
  const browser=await chromium.launch(process.env.OPENPROD_CHROME?{executablePath:process.env.OPENPROD_CHROME}:{channel:"chrome"});
  t.after(()=>browser.close());
  const page=await browser.newPage({viewport:{width:1360,height:940},reducedMotion:"reduce"});
  const errors=[],dir=process.env.OPENPROD_PROOFS;
  page.setDefaultTimeout(9000);
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0]);
  await page.locator(".studio-entry").click();
  await page.waitForFunction(()=>window.openprodApi);
  const song=emptySong("Tidal",120,["One"]);
  for(const [name,note] of [["Keys",60],["Bass",48]]){
    const tr=synthTrack(song,name,0,{wave1:"sine",mix:0});
    const clip=newClip(name,4,0,[0,2,4,5].map((n,i)=>({p:note+n,t:i,d:.42,v:.62})));
    tr.slots[0]=clip;tr.lane=[{clip:clip.id,start:0,len:8}];
  }
  await page.evaluate(song=>openprodApi.load(song),song);
  const download=async(label,menu=false)=>{
    if(menu)await page.getByTitle("Open, save and export").click();
    const promise=page.waitForEvent("download");
    await page.getByText(label,{exact:true}).click();
    return readFile(await (await promise).path());
  };
  const midi=await download("MIDI file",true);
  const tracks=readSmf(midi).tracks;
  assert.deepEqual(tracks.map(t=>t.notes.length),[8,8]);
  const stems=await unzip(await download("Stems (zip of WAVs)",true));
  assert.equal(stems.size,2);
  for(const audio of stems.values()) {
    assert.equal(Buffer.from(audio.slice(0,4)).toString(),"RIFF");
    assert.ok(audio.slice(44).some(x=>x));
  }
  const wav=stems.get("Keys.wav");
  const id=await page.evaluate(async str=>{
    const d=openprodApi.dj;await d.ready();openprodApi.view("dj");
    const [id]=await d.importFiles([new File([Uint8Array.from(atob(str),c=>c.charCodeAt(0))],"Keys.wav",{type:"audio/wav"})]);
    return id;
  },Buffer.from(wav).toString("base64"));
  const xml=toRekordboxXml([{id,title:"Keys",artist:"Local",file:"Keys.wav",duration:6,bpm:120,firstBeat:.05,keyName:"Dm",cues:[{n:0,sec:.55,end:1.55,name:"Loop & cue"}]}],"Fixtures");
  const load=async text=>{
    const pick=page.waitForEvent("filechooser");
    await page.getByText("Import Rekordbox XML",{exact:true}).click();
    await (await pick).setFiles({name:"test.xml",mimeType:"application/xml",buffer:Buffer.from(text)});
  };
  for(const bad of [xml.slice(0,300),'<!DOCTYPE x [<!ENTITY y "blocked">]>'+xml,xml.replace("file://localhost","https://example.invalid"),"x".repeat(4194305)]){
    await load(bad);
    await page.waitForTimeout(120);
    assert.equal(await page.evaluate(id=>openprodApi.dj.find(id).cues.length,id),0);
  }
  await load(xml);
  await page.waitForFunction(id=>openprodApi.dj.find(id).cues.length===1,id);
  await page.locator(".path-in").fill("Fixtures");
  await page.locator(".path-in").press("Tab");
  const exported=await download("Rekordbox XML"),m3u=await download("M3U playlist");
  assert.match(exported.toString(),/End="1.550"/);
  assert.deepEqual(fromM3u(m3u.toString()).files,["Keys.wav"]);
  await page.reload();await page.locator(".studio-entry").click();
  await page.waitForFunction(()=>window.openprodApi);
  const saved=await page.evaluate(async id=>{
    const d=openprodApi.dj;await d.ready();openprodApi.view("dj");await d.load(0,id);
    d.hotcue(0,0);const loop=openprodDj.decks[0].loop;
    d.pause(0);d.hotcue(0,1);
    const t=d.find(id);return [loop,t.key,t.gridSource,t.cues[1].end];
  },id);
  assert.deepEqual(saved,[[.55,1.55],"7A","imported",1.55]);
  await page.getByTitle("Track details").click();
  await page.context().setOffline(true);
  await page.getByText("Local adapter preview").click();
  const previewButton=page.getByText("Preview allowed data");
  await previewButton.click();
  const output=page.locator(".track-info output");
  assert.equal(await output.innerText(),"No access granted");
  const metadata=page.getByLabel("Title, artist, BPM and key");
  await metadata.check();await previewButton.click();
  assert.match(await output.innerText(),/Keys/);
  assert.doesNotMatch(await output.innerText(),/0.55/);
  await metadata.uncheck();
  assert.equal(await output.innerText(),"");
  await page.getByLabel("Cue and loop times").check();
  await previewButton.click();
  assert.match(await output.innerText(),/1.55/);
  if(dir){
    await page.screenshot({path:dir+"/Adapter.png"});
    await writeFile(dir+"/Tidal-exchange.zip",zip({"Tidal.mid":midi,"Fixtures/Keys.wav":wav,"Fixtures/Bass.wav":stems.get("Bass.wav"),"collection.xml":xml,"roundtrip.xml":exported,"playlist.m3u8":m3u}));
  }
  await page.getByText("Disconnect",{exact:true}).click();
  await page.getByTitle("Track details").click();
  assert.equal(await metadata.isChecked(),false);
  assert.deepEqual(errors,[]);
});
