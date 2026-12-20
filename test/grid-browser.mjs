import test from "node:test";
import assert from "node:assert/strict";
import {chromium} from "playwright-core";
import {preview} from "vite";
import {mkdtemp,mkdir,writeFile,readFile,rm} from "node:fs/promises";
import {resolve} from "node:path";
import {encodeWav} from "../src/io/wav.ts";

test("folder and explicit XML isolate duplicate names and retain variable grids",async t=>{
  const dir=process.env.OPENPROD_PROOFS;
  const root=await mkdtemp(resolve("node_modules","grid-"));
  t.after(()=>rm(root,{recursive:true,force:true}));
  const server=await preview({preview:{host:"127.0.0.1",port:0}});
  t.after(()=>server.close());
  const browser=await chromium.launch(process.env.OPENPROD_CHROME?{executablePath:process.env.OPENPROD_CHROME}:{channel:"chrome"});
  t.after(()=>browser.close());
  const xml=`<?xml version="1.0"?><DJ_PLAYLISTS Version="1.0.0"><COLLECTION Entries="2">
  <TRACK Name="Red" Location="file://localhost/Volumes/Stick/Red%20box/Take.wav" Tonality="F minor" AverageBpm="123.5">
  <TEMPO Inizio="0.125" Bpm="120" Metro="4/4" Battito="1"/>
  <TEMPO Inizio="2.125" Bpm="127" Metro="4/4" Battito="1"/>
  <POSITION_MARK Num="1" Type="0" Start="1" Name="Hit"/></TRACK>
  <TRACK Location="file://localhost/Volumes/Stick/Other/Leader.wav" Tonality="Cm" AverageBpm="120"><TEMPO Inizio="0" Bpm="120" Metro="4/4" Battito="1"/></TRACK>
  </COLLECTION></DJ_PLAYLISTS>`;
  for(const [folder,name,k] of [["Red box","Take",0],["Blue","Take",.1],["Other","Leader",.2]]){
    await mkdir(resolve(root,folder));
    const pcm=Float32Array.from({length:44100*5},(_,i)=>[60,64,67].reduce((v,n)=>v+.13*Math.sin(k+2*Math.PI*440*2**((n-69)/12)*i/44100),0));
    await writeFile(resolve(root,folder,name+".wav"),encodeWav([pcm],44100));
  }
  for(const route of ["explicit","folder"]){
    if(route==="folder")await writeFile(resolve(root,"collection.xml"),xml);
    const page=await browser.newPage({viewport:{width:1360,height:940},reducedMotion:"reduce"});
    await page.addInitScript(()=>{Object.defineProperty(window,"showDirectoryPicker",{value:undefined})});
    page.setDefaultTimeout(8000);
    const errors=[];
    page.on("pageerror",e=>errors.push(e.message));
    const boot=async()=>{
      await page.locator(".studio-entry").click();
      await page.waitForFunction(()=>window.openprodApi);
      await page.evaluate(async()=>{await openprodApi.dj.ready();openprodApi.view("dj")});
    };
    const choose=async(label,files)=>{
      const picker=page.waitForEvent("filechooser");
      await page.getByText(label,{exact:true}).click();
      await (await picker).setFiles(files);
    };
    await page.goto(server.resolvedUrls.local[0]);await boot();
    await choose("Import USB or folder...",root);
    await page.waitForFunction(()=>openprodDj.tracks.length===3 && !openprodDj.busy);
    if(route==="explicit")await choose("Import Rekordbox XML",{name:"grid.xml",mimeType:"application/xml",buffer:Buffer.from(xml)});
    await page.waitForFunction(()=>openprodDj.tracks.some(t=>t.key==="5A"));
    await page.waitForTimeout(150);
    await page.reload();await boot();
    const rows=await page.evaluate(()=>openprodDj.tracks.map(({id,file,relative,key,keyName,keySource,bpm,analysis,grid,gridSource,cues})=>
      ({id,file,relative,key,keyName,keySource,bpm,analysis,grid,gridSource,cues})));
    t.diagnostic(JSON.stringify({route,rows}));
    if(dir)await writeFile(dir+"/"+route+".json",JSON.stringify(rows,null,2));
    const red=rows.find(t=>t.relative?.endsWith("Red box/Take.wav"));
    const blue=rows.find(t=>t.relative?.endsWith("Blue/Take.wav"));
    assert.ok(red && blue);
    assert.deepEqual([red.key,red.keyName,red.keySource,red.analysis.key,red.bpm,red.cues.length,blue.key,blue.keySource,blue.cues.length],
      ["4A","Fm","imported","8B",120,1,"8B","audio",0]);
    assert.equal(red.grid.length,2);
    const dl=page.waitForEvent("download");
    await page.getByText("Rekordbox XML",{exact:true}).click();
    const exported=await readFile(await (await dl).path(),"utf8");
    if(dir)await writeFile(dir+"/"+route+".xml",exported);
    const anchors=await page.evaluate(raw=>{
      const doc=new DOMParser().parseFromString(raw,"application/xml");
      const el=doc.querySelector('TRACK[Tonality="Fm"]');
      return [el.getAttribute("Location"),el.getAttribute("AverageBpm"),...Array.from(el.querySelectorAll("TEMPO"),e=>["Inizio","Bpm","Metro","Battito"].map(k=>e.getAttribute(k)))];
    },exported);
    assert.ok(anchors[0].endsWith("/Red%20box/Take.wav"));
    assert.deepEqual(anchors.slice(1),["123.50",["0.125","120","4/4","1"],["2.125","127","4/4","1"]]);
    await page.evaluate(async()=>{const d=openprodApi.dj;await d.load(0,"Leader");d.play(0)});
    await page.locator(".br-cat").filter({hasText:"Fits the playing deck"}).click();
    const keys=await page.locator(".libtable .key-cell").allTextContents();
    assert.deepEqual(keys.sort(),["4A Fm","5A Cm"]);
    await page.locator(".libtable tr").filter({hasText:"4A Fm"}).getByTitle("Track details").click();
    assert.match(await page.locator(".track-info").innerText(),/2 anchors/);
    if(dir)await page.screenshot({path:dir+"/Grid-"+route+".png"});
    assert.deepEqual(errors,[]);
    await page.close();
  }
});
