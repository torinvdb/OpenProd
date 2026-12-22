// Build first. Pass the two local CLI renders in Night Drive, Second Sun order.
import { chromium } from "playwright-core";
import { preview } from "vite";
import { resolve } from "node:path";
import { execFileSync } from "node:child_process";
import { encodeWav } from "../src/io/wav.ts";
import { line, sing } from "./voice.mjs";
import { mkdtempSync, unlinkSync, rmdirSync } from "node:fs";

const [night, sun] = process.argv.slice(2);
if (!night || !sun) throw Error("Pass both demo WAV paths");
const server = await preview({ preview: {host:"127.0.0.1", port:0} });
const root = server.resolvedUrls.local[0];
const browser = await chromium.launch(process.env.OPENPROD_CHROME ? { executablePath:process.env.OPENPROD_CHROME } : { channel:"chrome" });
const errors = [];
async function fresh(width = 1440, height = 900) {
  const page = await browser.newPage({viewport:{width,height}, reducedMotion:"reduce", isMobile:width<500, hasTouch:width<500});
  page.on("pageerror", e => errors.push(e.message));
  await page.route("**/*", r => r.request().url().startsWith(root) ? r.continue() : r.abort());
  await page.goto(root);
  await page.evaluate(() => localStorage.setItem("openprod-browser","0"));
  await page.reload();
  return page;
}
async function shot(page, name) {
  await page.mouse.move(1,1);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(350);
  await page.screenshot({path:"docs/media/"+name+".png",animations:"disabled"});
  console.log(name);
}
const click = (page,name) => page.getByRole("button",{name,exact:true}).click();
try {
  const phone = await fresh(390,844);
  await click(phone,"Make a beat");
  await click(phone,"Tom, step 3");
  await shot(phone,"phone");
  await phone.close();
  const beat = await fresh(1280,720);
  await shot(beat,"intro");
  await click(beat,"Make a beat");
  for (const n of [3,8,11,16]) await click(beat,"Tom, step "+n);
  await shot(beat,"beat");
  for(const [name,file] of [["Studio Linen","linen"],["Signal Terminal","terminal"]]) {
    await click(beat,"Appearance and themes");
    await beat.getByTitle(name,{exact:true}).click();
    await beat.locator(".modal").getByTitle("Close",{exact:true}).click();
    await shot(beat,file);
  }
  await beat.close();
  const guide = await fresh();
  await click(guide,"Produce a track");
  for(let i=0;i<4;i++) await click(guide,"Next step");
  await shot(guide,"guide");
  await guide.close();
  const p = await fresh();
  await p.locator(".studio-entry").click();
  await p.waitForFunction(()=>window.openprodApi);
  await click(p,"Songs");
  await shot(p,"songs");
  await click(p,"Generate music");
  await p.getByLabel("Seed",{exact:true}).fill("472");
  await shot(p,"generate");
  await p.keyboard.press("Escape");
  await p.getByTitle("Close library").click();
  await p.evaluate(() => openprodApi.view("code"));
  await p.locator(".code-in").press("Control+Enter");
  await p.waitForFunction(() => openprod.engine.playing);
  await shot(p,"code");
  await p.evaluate(() => openprodApi.stop());
  await p.evaluate(async()=>{
    const api=openprodApi;
    const song=api.buildProject("Night Drive");
    api.load(song);
    await api.samples();
    const track=song.tracks.find(t=>t.name==="Acid");
    openprod.selTrack=track.id;
    openprod.selClip=track.slots.find(Boolean).id;
    openprod.detail="clip";
    api.view("session");
  });
  await p.keyboard.press("Control+p");
  await shot(p,"session");
  await p.keyboard.press("Control+p");
  await p.evaluate(()=>openprodApi.view("sound"));
  await click(p,"Audition");
  await shot(p,"synth");
  await p.evaluate(()=>{openprodApi.view("arrange");openprodApi.arrangement()});
  await p.getByTitle("Show the whole song").click();
  await p.getByTitle("Show automation").nth(3).click();
  await p.evaluate(()=>openprodApi.play(256));
  await shot(p,"arrange");
  await p.evaluate(()=>openprodApi.view("mix"));
  await shot(p,"mixer");
  await p.evaluate(()=>openprodApi.stop());
  await p.getByTitle("Customize the workspace").click();
  await shot(p,"customize");
  await p.locator(".customize").getByTitle("Close",{exact:true}).click();
  // The singer in the recording picture is computed, not a person.
  const take = sing(line(60/98), 44100);
  await p.evaluate(async b64=>{
    const bytes=Uint8Array.from(atob(b64),c=>c.charCodeAt(0));
    openprodApi.load({...openprodApi.buildProject("Low Water"), bpm:98});
    await openprodApi.samples();
    await openprodApi.addAudio(new Blob([bytes],{type:"audio/wav"}),{track:"Vocal",name:"Vocal.wav",beat:16});
    const t=openprod.project.tracks.at(-1), c=t.pool[0];
    c.audio.tune={amount:1,speed:.3};
    openprod.selClip=c.id; openprod.detail="clip";
    openprodApi.view("arrange"); openprodApi.changed();
  },Buffer.from(encodeWav([take],44100)).toString("base64"));
  await p.waitForTimeout(3000);
  await shot(p,"recording");
  await p.evaluate(()=>openprodApi.stop());
  await p.getByTitle("Appearance and themes").click();
  await shot(p,"themes");
  await p.locator(".modal").getByTitle("Close",{exact:true}).click();
  await p.evaluate(()=>openprodApi.view("master"));
  const folder=mkdtempSync("node_modules/docs-");
  const clip=folder+"/Night Drive.wav";
  execFileSync("ffmpeg",["-v","error","-ss","112.5","-i",night,"-t","15","-af","volume=-6dB",clip]);
  const picker=p.waitForEvent("filechooser");
  await p.getByText("Choose file",{exact:true}).first().click();
  await (await picker).setFiles(clip);
  await p.locator(".dropzone").first().getByText("Replace").waitFor();
  await click(p,"Master it");
  await p.locator(".stats").waitFor();
  await shot(p,"master");
  unlinkSync(clip);
  rmdirSync(folder);
  for(const [i,path] of [night,sun].entries()) await p.route(root+"demo"+i,r=>r.fulfill({path:resolve(path),contentType:"audio/wav"}));
  await p.evaluate(async()=>{
    openprodApi.view("dj");
    const d=openprodApi.dj;
    await d.ready();
    for(let i=0;i<2;i++){
      const file=new File([await (await fetch("demo"+i)).arrayBuffer()],["Night Drive.wav","Second Sun.wav"][i],{type:"audio/wav"});
      const [id]=await d.importFiles([file]);
      await d.load(i,id);
    }
    d.xfader(0);
    d.seekBeat(0,380);
    d.play(0);
  });
  await p.waitForTimeout(250);
  await p.evaluate(()=>openprodApi.dj.automix(32));
  await p.waitForFunction(()=>openprodApi.dj.mixing?.phase==="mix");
  await p.waitForTimeout(4500);
  await shot(p,"dj-mix");
  if(errors.length) throw Error(errors.join("\n"));
} finally {
  await browser.close();
  await server.close();
}
