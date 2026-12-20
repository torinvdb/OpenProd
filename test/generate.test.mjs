import test from "node:test";
import assert from "node:assert/strict";
import {genres,generate} from "../src/songs/generate.ts";
import {parseProject} from "../src/io/songs.ts";
const score=p=>p.tracks.map(t=>t.slots.map(c=>c?.notes));
test("genre, form and seed survive project transfer and reproduce the score",()=>{
  for(const [name,r] of Object.entries(genres)){
    for(const form of ["Beat","Loop","Song"]){
      const p=generate(r,form,421,name);
      const {recipe,seed}=parseProject(JSON.stringify(p)).generator;
      assert.deepEqual(score(p),score(generate(recipe,form,seed,name)));
      assert.notDeepEqual(score(p),score(generate(recipe,form,422,name)));
      assert.equal(p.tracks.length,form==="Beat"?2:5);
      assert.equal(p.arrangeLen,form==="Song"?32:4);
      for(const t of p.tracks)for(const c of t.slots.filter(Boolean))for(const n of c.notes)
        assert.ok(n.t>=0 && n.t<16 && n.p>=0 && n.p<=127 && n.v>0 && n.v<=1);
      if(form==="Song"){
        assert.equal(p.tracks[0].slots[4],null);
        assert.ok(p.tracks.at(-1).slots[6].notes.length>0);
      }
    }
  }
});
test("custom kick pattern is respected and invalid recipes fail",()=>{
  const r={...genres["Boom bap"],kick:"x..x..x........."};
  const project=generate(r,"Beat",3,"Custom");
  assert.deepEqual(project.tracks[0].slots[0].notes.filter(n=>n.p===36 && n.t<4).map(n=>n.t),[0,.75,1.5]);
  for(const bad of [{bpm:0},{kick:"................"},{key:12},{swing:100},{density:-1}])
    assert.throws(()=>generate({...r,...bad},"Loop",0,"bad"));
});
