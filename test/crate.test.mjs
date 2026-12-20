import test from "node:test";
import assert from "node:assert/strict";
import {mediaInfo,raster} from "../src/dj/metadata.ts";
import {detectTempo} from "../src/dj/analysis.ts";

test("bad or oversized tags and unsafe art never become resources",()=>{
  for(const b of [Buffer.from("ID3"),Buffer.from([73,68,51,3,0,0,127,127,127,127]),Buffer.from("RIFFxxxxWAVE"),Buffer.from("fLaC\x00\x10\x00\x00")])
    assert.throws(()=>mediaInfo(b));
  assert.equal(raster(Buffer.from("<svg onload='alert(1)'></svg>".repeat(3))),undefined);
  assert.equal(raster(Buffer.alloc(524289)),undefined);
  const png=Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=","base64");
  assert.equal(raster(png).type,"image/png");
  png.writeUInt32BE(10000,16);
  assert.equal(raster(png),undefined);
});
test("short silence has no confident grid",()=>{
  assert.equal(detectTempo(new Float32Array(3000),44100).confidence,0);
});
test("ID3 text, Xing and compressed audio are distinguished",()=>{
  const frame=(k,v)=>Buffer.concat([Buffer.from(k),Buffer.from([0,0,0,v.length+1,0,0,3]),Buffer.from(v)]);
  const body=Buffer.concat([frame("TPE2","Collective"),frame("TSRC","AA1112600001"),frame("TBPM","128")]);
  const b=Buffer.concat([Buffer.from([73,68,51,3,0,0,0,0,0,body.length]),body,Buffer.from([255,251,144,0]),Buffer.alloc(32),Buffer.from("Xing")]);
  const m=mediaInfo(b);
  assert.equal(m.tags.albumArtist,"Collective");assert.equal(m.tags.isrc,"AA1112600001");
  assert.equal(m.vbr,true);assert.equal(m.rate,44100);assert.equal(m.bits,undefined);
});
test("markup stays literal in ID3 titles",()=>{
  const tag=Buffer.from("<b>title</b>");
  const b=Buffer.concat([Buffer.from([73,68,51,3,0,0,0,0,0,tag.length+11]),Buffer.from("TIT2"),Buffer.from([0,0,0,tag.length+1,0,0,3]),tag]);
  assert.equal(mediaInfo(b).tags.title,"<b>title</b>");
});
