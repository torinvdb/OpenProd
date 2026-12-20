import test from "node:test";
import assert from "node:assert/strict";
import { demoProject } from "../src/core/project.ts";
import { parseProject } from "../src/io/songs.ts";
import { createServer } from "vite";

test("legacy nearest-root selection and explicit zone overlaps",async t=>{
  const server=await createServer({server:{middlewareMode:true,watch:null}});
  t.after(()=>server.close());
  const {Sampler}=await server.ssrLoadModule("/src/core/instruments.ts");
  const p={root:60}, s=new Sampler(null,null,p);
  const a={s:"a",lo:45,hi:70,root:60,vlo:0,vhi:1};
  const b={...a,s:"b",root:67,vlo:.65};
  s.zones=[a,b].map(z=>({z,buf:z.s}));
  const hits=[];
  s.sample=(_,z)=>hits.push(z.buf);
  const play=(pitch,vel)=>{s.play({pitch,vel});return hits.splice(0)};
  assert.deepEqual(play(100,.8),["b"]);
  assert.deepEqual(play(60,.8),["a"]);
  p.layered=true;
  assert.deepEqual(play(100,.8),[]);
  assert.deepEqual(play(60,.6),["a"]);
  assert.deepEqual(play(60,.65),["a","b"]);
});

test("bad zones or group assignments fail before replacement",()=>{
  const p=demoProject(), t=p.tracks[0];
  const z={s:"a",lo:0,hi:90,root:60,vlo:0,vhi:1};
  t.instrument={type:"sampler",params:{layered:true,zones:[z]}};
  const read=()=>parseProject(JSON.stringify(p));
  read();
  for(const bad of [{lo:92},{gain:-1},{start:1},{loop:"yes"},{seamMs:100},{vhi:1.1}]) {
    t.instrument.params.zones=[{...z,...bad}]; assert.throws(read);
  }
  t.instrument.params.zones=[z];
  t.group="Bass";assert.throws(read);
  p.groups={Bass:{mute:false,solo:true,vol:0,insert:"Off"}};read();
  p.groups.Bass.insert="unknown";assert.throws(read);
});
