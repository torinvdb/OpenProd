import {chromium} from "playwright-core";
import {execFileSync,spawn} from "node:child_process";
import {once} from "node:events";
import {readFileSync,writeFileSync,readdirSync} from "node:fs";
import {route} from "./path.mjs";
import {film} from "./screen.mjs";
import {wordmarkSvg} from "../../../src/brand.ts";
const [a,d,mode]=process.argv.slice(2);
const proof=mode==="proof",wav=d+"/Night-Glass.wav";
const buffer=execFileSync("ffmpeg",["-loglevel","error","-i",wav,"-af","pan=mono|c0=0.5*c0+0.5*c1","-ar","44100","-f","f32le","-"],{maxBuffer:10e6});
const signal=new Float32Array(buffer.buffer,buffer.byteOffset,buffer.length/4);
const trim=signal.findIndex(x=>Math.abs(x)>.00001);
if(trim!==1416)throw Error("Wrong master");
const assets=new Map();
const src={logo:"data:image/svg+xml;base64,"+Buffer.from(wordmarkSvg("dark")).toString("base64")};
for(const file of readdirSync(a)){
  if(/^([rsm]\d+|target|stats)\.png$/.test(file)){assets.set(file,a+"/"+file);src[file.split(".")[0]]="http://127.0.0.1/"+file;}
}
for(const file of readdirSync(d)){

  if(/^[jw]\d+\.png$/.test(file)){assets.set(file,d+"/"+file);src[file.split(".")[0]]="http://127.0.0.1/"+file;}
  if(/^(v\d+|arrange\d+|mix\d*|master|dj|sound|session)\.jpg$/.test(file)){assets.set(file,d+"/"+file);src[file.split(".")[0]]="http://127.0.0.1/"+file;}
}
const studio=proof?{}:JSON.parse(readFileSync(d+"/studio.json"));
const contacts=readFileSync(d+"/positions-0","utf8").trim().split("\n").map(line=>line.split(" ").slice(1,3).map(Number));
const browser=await chromium.launch({executablePath:process.env.OPENPROD_CHROME});
try{
  const page=await browser.newPage();
  await page.route("**/*",r=>{
    if(r.request().isNavigationRequest())return r.fulfill({contentType:"text/html",body:"<html></html>"});
    const path=assets.get(new URL(r.request().url()).pathname.slice(1));
    return path?r.fulfill({path}):r.abort();
  });
  await page.goto("http://127.0.0.1/");
  await page.addScriptTag({content:"window.route="+route.toString()});
  await page.evaluate(film,{src,pcm:buffer.subarray(trim*4).toString("base64"),contacts,studio,proof});
  const soundtrack="atrim=start_sample="+trim+",asetpts=PTS-STARTPTS,adelay=4000:all=1,afade=out:st=47.5:d=0.5,atrim=end_sample=2116800";
  const enc=spawn("ffmpeg",[
    "-loglevel","error","-y","-f","image2pipe","-framerate","60","-vcodec","mjpeg","-i","-",
    "-i",wav,"-map","0:v","-map","1:a","-af",soundtrack+(proof?",atrim=end_sample=529200":""),
    "-c:v","libx264","-threads","3","-preset","veryfast","-crf","16","-maxrate","3010k","-bufsize","3010k",
    "-pix_fmt","yuv420p","-c:a","aac","-b:a","256k","-movflags","+faststart",
    d+(proof?"/proof.mp4":"/OpenProd-Satin.mp4")
  ],{stdio:["pipe","inherit","inherit"]});
  const done=once(enc,"exit");
  try{
    for(let i=0;i<(proof?720:2880);i++){
      const data=Buffer.from(await page.evaluate(i=>window.paint(i),i),"base64");
      if(!enc.stdin.write(data))await once(enc.stdin,"drain");
      if(i%180===0)console.log(i);
    }
  }finally{enc.stdin.end();}
  if((await done)[0])throw Error("Encoder failed");
}finally{await browser.close();}
