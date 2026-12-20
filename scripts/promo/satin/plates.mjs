import {chromium} from "playwright-core";
import {preview} from "vite";
import {readFileSync,writeFileSync} from "node:fs";
import {valueAt} from "../../../src/core/automation.ts";
const [dir,mode]=process.argv.slice(2);
const p=JSON.parse(readFileSync(dir+"/Night-Glass.openprod"));
const browser=await chromium.launch({executablePath:process.env.OPENPROD_CHROME});
const server=await preview({preview:{host:"127.0.0.1",port:0}});
const root=server.resolvedUrls.local[0];
const page=await browser.newPage({viewport:{width:1240,height:850},deviceScaleFactor:3,reducedMotion:"reduce"});
page.setDefaultTimeout(90000);
await page.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
page.on("pageerror",e=>console.error(e));
const box=async selector=>page.locator(selector).first().boundingBox();
async function snap(name,{x,y,width,height}){
  const clip={x:Math.round(x),y:Math.round(y),width:Math.round(width),height:Math.round(height)};
  await page.screenshot({path:dir+"/"+name+".png",clip,animations:"disabled"});
}
const refresh=()=>page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
const view=async(v,name)=>{await page.evaluate(([v,name])=>{
  const t=openprod.project.tracks.find(t=>t.name===name);
  openprod.selTrack=t.id;openprod.selClip=t.slots[0].id;openprod.detail="clip";
  openprodApi.view(v);
},[v,name]);await refresh();};
try{
  await page.goto(root);await page.evaluate(()=>localStorage.setItem("openprod-browser","0"));await page.reload();
  await page.locator(".studio-entry").click();await page.waitForFunction(()=>window.openprodApi);
  await page.evaluate(async p=>{openprodApi.load(p);await openprodApi.samples();},p);
  if(mode==="audio"){
    await view("master","Arp");
    await page.getByText("Use this project").click();
    await page.locator(".dropzone").first().getByText("Replace").waitFor();
    await page.locator(".master-opts select").selectOption("-11");
    await snap("target",await box(".master-opts"));
    await page.getByText("Master it",{exact:true}).click();
    await page.locator(".stats").waitFor();
    console.log(await page.locator(".stats").innerText());
    await snap("stats",await box(".stats"));
    await page.locator(".master-out select").selectOption("wav24");
    const download=page.waitForEvent("download");
    await page.locator(".master-out").getByText("Export",{exact:true}).click();
    await (await download).saveAs(dir+"/Night-Glass.wav");
    await snap("send",await box('[title^="Analyse it and add"]'));
  }
  if(mode==="proof"||mode==="synth"){
    await view("sound","Arp");
    const knob='[data-control="[Arp].cutoff"]';
    const area=await page.locator(knob).locator("xpath=../..").boundingBox();
    console.log(area,await box(knob));
    const log=[];
    for(const i of mode==="proof"?[0,25,50]:Array.from({length:51},(_,i)=>i)){
      const beat=6+i/10,hz=valueAt(p.tracks[0].auto[0].points,beat);
      const value=await page.evaluate(n=>{
        openprodApi.controls.set("[Arp].cutoff",n);
        return openprod.track.instrument.params.cutoff;
      },Math.log(hz/40)/Math.log(450));
      if(Math.abs(value-hz)>.01)throw Error("Knob missed its automation value");
      log.push([beat,hz,value]);await snap("s"+i,area);
    }
    writeFileSync(dir+"/synth.json",JSON.stringify(log));
  }
  if(mode==="rhythm"){
    const notes=p.tracks[2].slots[0].notes;
    for(let i=0;i<=notes.length;i++){
      await page.evaluate(notes=>{openprod.project.tracks[2].slots[0].notes=notes;},notes.slice(0,i));
      await view("session","Pulse");
      const roll=await box("canvas.roll");
      const trim=await page.locator("canvas.roll").evaluate(c=>c.parentElement.scrollTop);
      if(trim)throw Error("Drums scrolled");
      const data=await page.locator("canvas.roll").evaluate(canvas=>{
        const out=document.createElement("canvas");out.width=600*3;out.height=58*3;
        out.getContext("2d").drawImage(canvas,0,0,canvas.width,58*3,0,0,out.width,out.height);
        return out.toDataURL().split(",")[1];
      });
      writeFileSync(dir+"/r"+i+".png",Buffer.from(data,"base64"));
      console.log(i,roll.width,notes[i]?.t);
    }
  }
  if(mode==="mix"){
    await view("mix","Bass");
    const strip=await box(".strip.sel"),slider=await box('[aria-label="Bass volume"]');
    console.log(strip,slider);
    const log=[];
    for(let i=0;i<=40;i++){
      const beat=25+i/10,db=-2+valueAt(p.tracks[1].auto[0].points,beat);
      const read=await page.evaluate(v=>{
        openprodApi.controls.set("[Bass].volume",(v+60)/66);
        return openprod.track.vol;
      },db);
      if(Math.abs(read-db)>.01)throw Error("Level mismatch");
      log.push([beat,db,read]);
      await snap("m"+i,{x:strip.x-85,y:strip.y,width:254,height:slider.y+slider.height+26-strip.y});
    }
    writeFileSync(dir+"/mix.json",JSON.stringify(log));
  }
  if(mode==="dj"){
    await page.route(root+"song.wav",r=>r.fulfill({path:dir+"/Night-Glass.wav",contentType:"audio/wav"}));
    await view("dj","Arp");
    console.log(await page.evaluate(async()=>{
      const d=openprodApi.dj;await d.ready();
      const [id]=await d.importFiles([new File([await (await fetch("song.wav")).arrayBuffer()],"Night Glass Long Play.wav",{type:"audio/wav"})]);
      await d.load(0,id);return d.tracks().map(t=>[t.title,t.bpm,t.firstBeat,t.keySource]);
    }));
    await refresh();
    const area=await box(".deck-a"),wave=await box(".wave-zoom");
    console.log(area,wave);
    for(let i=0;i<=108;i++){
      await page.evaluate(n=>openprodApi.dj.seekBeat(0,60+n/12),i);await refresh();
      const data=await page.locator(".wave-zoom").first().evaluate(c=>c.toDataURL().split(",")[1]);
      writeFileSync(dir+"/w"+i+".png",Buffer.from(data,"base64"));
      if(i%2===0)await snap("j"+i,{...area,height:Math.min(144,area.height)});
    }
  }
}finally{await browser.close();await server.close();}
