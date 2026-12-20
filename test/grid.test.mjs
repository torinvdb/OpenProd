import test from "node:test";
import assert from "node:assert/strict";
import {matchCollection,pathKey,toRekordboxXml} from "../src/dj/library.ts";
import {usbFiles} from "../src/dj/usb.ts";

test("folder identity requires a unique path match and never traverses locations",()=>{
  const a={file:"x.wav",relative:"A/Disc/x.wav"}, b={file:"x.wav",relative:"B/Disc/x.wav"};
  const row={file:"x.wav",relative:"Volume/B/Disc/x.wav"};
  assert.deepEqual([...matchCollection([a,b],[row]).keys()],[b]);
  assert.equal(matchCollection([a,b],[{...row,relative:"Volume/Disc/x.wav"}]).size,0);
  assert.equal(matchCollection([a],[{...row,relative:"other/x.wav"}]).size,0);
  assert.equal(matchCollection([a,b],[row,row]).size,0);
  assert.equal(matchCollection([{file:"x.wav"}],[row,row]).size,0);
  assert.throws(()=>pathKey("A/../B/x.wav"));
});
test("desktop XML preserves grid changes while copied audio uses the new drive path",async()=>{
  const t={id:"1",file:"take.wav",relative:"Set/take.wav",artist:"",title:"Keys",duration:9,keyName:"Fm",bpm:120,firstBeat:.1,cues:[],
    grid:[{sec:.1,bpm:120,meter:"4/4",beat:1},{sec:4.1,bpm:123,meter:"3/4",beat:2}]};
  assert.match(toRekordboxXml([t],"Folder"),/Folder\/Set\/take.wav/);
  const result=await usbFiles([t],[],async()=>new Blob(["data"]),"Drive");
  const xml=result.files.find(f=>f.path.endsWith(".xml")).data;
  assert.match(xml,/Drive\/OpenProd\/Music\/Keys.wav/);
  assert.match(xml,/Inizio="4.1" Bpm="123" Metro="3\/4" Battito="2"/);
});
