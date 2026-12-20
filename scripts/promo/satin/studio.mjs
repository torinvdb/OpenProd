import {chromium} from 'playwright-core';
import {preview} from 'vite';
import {readFileSync,writeFileSync} from 'node:fs';
const [a,d]=process.argv.slice(2);
const server=await preview({preview:{host:"127.0.0.1",port:0}});
const root=server.resolvedUrls.local[0];
const br=await chromium.launch({executablePath:process.env.OPENPROD_CHROME});
try{
  const page=await br.newPage({viewport:{width:1280,height:900}});
  await page.route("**/*",r=>r.request().url().startsWith(root)?r.continue():r.abort());
  await page.goto(root);await page.evaluate(()=>localStorage.setItem("openprod-browser","0"));await page.reload();
  await page.locator(".studio-entry").click();await page.waitForFunction(()=>window.openprodApi);
  await page.evaluate(async raw=>{openprodApi.load(raw);await openprodApi.samples();openprodApi.arrangement();},readFileSync(a+"/Night-Glass.openprod","utf8"));
  const frames={};
  const shot=async name=>page.screenshot({path:d+"/"+name+".jpg",quality:95});
  for(const [view,track] of [["sound",0],["session",2],["mix",1],["arrange",0],["master",0],["dj",0]]){
    if(process.argv[4]==="proof"&&view!=="sound")continue;
    await page.evaluate(([v,i])=>{const t=openprod.project.tracks[i];openprod.selTrack=t.id;openprod.selClip=t.slots[0].id;openprod.detail="clip";openprodApi.view(v)},[view,track]);
    if(view==="arrange")for(let i=0;i<3;i++)await page.locator(".arr-scroll").dispatchEvent("wheel",{ctrlKey:true,deltaY:120});
    if(view==="master"){
      await page.getByText("Use this project").click();await page.locator(".dropzone").first().getByText("Replace").waitFor();
      await page.locator(".master-opts select").selectOption("-11");
    }
    if(view==="dj"){
      await page.route(root+"glass.wav",r=>r.fulfill({path:a+"/Night-Glass.wav",contentType:"audio/wav"}));
      await page.evaluate(async()=>{const d=openprodApi.dj;await d.ready();const [id]=await d.importFiles([new File([await (await fetch("glass.wav")).arrayBuffer()],"Night Glass Long Play.wav",{type:"audio/wav"})]);await d.load(0,id);d.seekBeat(0,60);});
    }
    if(view==="sound")await page.evaluate(()=>openprodApi.controls.set("[Arp].cutoff",Math.log(8)/Math.log(450)));
    if(view==="mix")await page.evaluate(()=>openprodApi.controls.set("[Bass].volume",26/66));
    await page.waitForTimeout(view==="master"?4400:180);await shot(view);
    if(view==="mix"||view==="arrange"){
      const rows=frames[view]=[];
      await page.evaluate(()=>{openprodApi.controls.set("[Bass].volume",58/66);openprodApi.arrangement();openprodApi.play(76)});
      for(let n=0;n<200;n++){
        const beat=await page.evaluate(()=>openprod.engine.beat);
        await shot(view+n);
        const end=await page.evaluate(()=>openprod.engine.beat);
        rows.push([(beat+end)/2,view+n]);if(end>=89)break;
      }
      await page.evaluate(()=>openprodApi.stop());console.log(view,rows.length,rows[0],rows.at(-1));
    }
  }
  writeFileSync(d+"/studio.json",JSON.stringify(frames));
}finally{await br.close();await server.close();}
