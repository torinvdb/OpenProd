import test from "node:test";
import assert from "node:assert/strict";
import {localSession} from "../src/dj/adapter.ts";
import {fromM3u,fromSeratoCrate,toM3u} from "../src/dj/library.ts";

const record={id:"one",title:"One",artist:"Demo",file:"1.wav",duration:8,bpm:120,key:"4A",cues:[{n:2,sec:1,end:3,name:"private"}]};
test("offline adapter grants are per capability, session and track",async()=>{
  const a=localSession(record),b=localSession(record);
  assert.equal(a.manifest.version,1);
  assert.ok(a.manifest.offline);
  await assert.rejects(a.read("metadata.read","one"));
  for(const cap of ["playlists.write","stream.play","tempo.sync","files.transfer","cues.write","constructor"])
    assert.throws(()=>a.grant(cap));
  a.grant("metadata.read");
  await assert.rejects(a.read("metadata.read","two"));
  await assert.rejects(b.read("metadata.read","one"));
  await assert.rejects(a.read("cues.read","one"));
  assert.deepEqual(Object.keys(await a.read("metadata.read","one")),["title","artist","bpm","key"]);
  a.grant("cues.read");
  const first=await a.read("cues.read","one");
  assert.equal(first[0].name,undefined);
  first[0].sec=2;
  for(let i=0;i<4;i++)assert.equal((await a.read("cues.read","one"))[0].sec,1);
  await assert.rejects(a.read("cues.read","one"),/quota/);
  const pending=a.read("metadata.read","one");
  a.revoke("metadata.read");
  await assert.rejects(pending);
  a.disconnect();assert.throws(()=>a.grant("metadata.read"));
  await assert.rejects(a.read("cues.read","one"));
});
test("playlist injection, remote paths and truncated crates",()=>{
  const out=toM3u([{...record,title:"music\nother.wav"}],"Local");
  assert.deepEqual(fromM3u(out+"https://example.invalid/file.wav").files,["1.wav"]);
  assert.throws(()=>fromSeratoCrate(new Uint8Array([111,116,114,107,255,255,255,255])));
});
