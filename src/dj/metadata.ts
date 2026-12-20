// Read small, bounded metadata blocks only. Never resolve a path or URL in a tag.
export type Tags = Partial<Record<"title"|"artist"|"albumArtist"|"album"|"genre"|"year"|"isrc"|"bpm"|"key",string>>;
export type Media = { container?:string; codec?:string; bits?:number; rate?:number; channels?:number;
  tags:Tags; compressed?:boolean; vbr?:boolean; cover?:Blob };
const fields = new Map<string,keyof Tags>([
  ["TIT2","title"],["TPE1","artist"],["TPE2","albumArtist"],["TALB","album"],["TCON","genre"],
  ["TYER","year"],["TDRC","year"],["TSRC","isrc"],["TBPM","bpm"],["TKEY","key"],
  ["INAM","title"],["IART","artist"],["IPRD","album"],["IGNR","genre"],["ICRD","year"],
  ["TITLE","title"],["ARTIST","artist"],["ALBUMARTIST","albumArtist"],["ALBUM","album"],
  ["GENRE","genre"],["DATE","year"],["ISRC","isrc"],["BPM","bpm"],["INITIALKEY","key"]
]);
const text = (b: Uint8Array, enc="utf-8") => new TextDecoder(enc).decode(b.subarray(0,2048)).split("\0")[0].trim().slice(0,256);
const ascii = (b:Uint8Array,i:number,n=4)=>String.fromCharCode(...b.subarray(i,i+n));
const validSize=(w:number,h:number)=>w>0 && h>0 && w<=2048 && h<=2048;
export function raster(b: Uint8Array) {
  if (b.length<32 || b.length>512*1024) return;
  const v = new DataView(b.buffer,b.byteOffset,b.length);
  if (v.getUint32(0)===0x89504e47 && v.getUint32(4)===0x0d0a1a0a && v.getUint32(8)===13 &&
    ascii(b,12)==="IHDR" && validSize(v.getUint32(16),v.getUint32(20)) && ascii(b,b.length-8)==="IEND")
    return new Blob([b.slice()],{type:"image/png"});
  if (v.getUint16(0)!==0xffd8 || v.getUint16(b.length-2)!==0xffd9) return;
  for(let i=2;i+9<b.length && b[i]===255;){
    const len=v.getUint16(i+2);
    if(len<2 || i+2+len>b.length) return;
    if([192,193,194].includes(b[i+1])) {
      if(len>=8 && validSize(v.getUint16(i+5),v.getUint16(i+7))) return new Blob([b.slice()],{type:"image/jpeg"});
      return;
    }
    i+=2+len;
  }
}
export function mediaInfo(b:Uint8Array):Media {
  const m:Media={tags:{}}, v=new DataView(b.buffer,b.byteOffset,b.length);
  const set=(key:string,value:string)=>{const k=fields.get(key);if(k && value) m.tags[k]=value;};
  const check=(ok:boolean)=>{if(!ok)throw Error("Truncated or oversized audio metadata");};
  const sync=(i:number)=>{
    const a=b.subarray(i,i+4);
    check(a.length===4 && a.every(x=>x<128));
    return a.reduce((s,x)=>128*s+x,0);
  };
  const id3=(i:number,end:number)=>{
    check(i+10<=end);
    const version=b[i+3], stop=i+10+sync(i+6);
    check(stop<=end && stop-i<=4*1024*1024);
    if((version!==3 && version!==4) || (b[i+5]&0xc0)) return stop;
    for(let j=i+10,n=0;j+10<=stop && b[j] && n++<512;){
      const tag=ascii(b,j), len=version===4?sync(j+4):v.getUint32(j+4);
      check(j+10+len<=stop);
      const a=b.subarray(j+10,j+10+len), flags=b[j+9];
      j+=10+len;
      if(flags || !len || a[0]>3) continue;
      if(tag==="APIC" && a.length<=525000 && (a[0]===0 || a[0]===3)){
        const mime=a.indexOf(0,1), desc=a.indexOf(0,mime+2);
        if(mime>1 && desc>mime && a[mime+1]===3) m.cover=raster(a.subarray(desc+1));
      } else if(fields.has(tag)) set(tag,text(a.subarray(1),["windows-1252","utf-16","utf-16be","utf-8"][a[0]]));
    }
    return stop;
  };
  const off=ascii(b,0,3)==="ID3"?id3(0,b.length):0;
  if(ascii(b,off)==="RIFF" && ascii(b,off+8)==="WAVE"){
    m.container="WAV";
    const end=off+8+v.getUint32(off+4,true);check(end<=b.length);
    for(let i=off+12,n=0;i+8<=end && n++<2048;){
      const kind=ascii(b,i), a=i+8, len=v.getUint32(i+4,true), stop=a+len;
      check(stop<=end);
      if(kind==="fmt "){
        check(len>=16);
        const code=v.getUint16(a,true);
        m.channels=v.getUint16(a+2,true);m.rate=v.getUint32(a+4,true);
        if(code===1 || code===3){m.codec=code===1?"PCM":"Float PCM";m.bits=v.getUint16(a+14,true);}
      }
      if(kind.toLowerCase()==="id3 " && ascii(b,a,3)==="ID3") id3(a,stop);
      if(kind==="LIST" && ascii(b,a)==="INFO") for(let j=a+4,k=0;j+8<=stop && k++<128;){
        const size=v.getUint32(j+4,true);check(j+8+size<=stop);
        set(ascii(b,j),text(b.subarray(j+8,j+8+size)));j+=8+size+(size&1);
      }
      i=stop+(len&1);
    }
  } else if(ascii(b,off)==="fLaC"){
    m.container=m.codec="FLAC";
    for(let i=off+4,n=0;i+4<=b.length && n++<128;){
      const type=b[i]&127, a=i+4, stop=a+(v.getUint32(i)&0xffffff);
      check(stop<=b.length && stop-a<=4194304);
      if(type===0){
        check(stop-a===34);
        const h=v.getUint32(a+10);
        m.rate=h>>>12;m.channels=1+((h>>>9)&7);m.bits=1+((h>>>4)&31);
      }
      if(type===4){
        let j=a;
        const next=()=>{check(j+4<=stop);j+=4;return v.getUint32(j-4,true);};
        const vendor=next();j+=vendor;
        const count=next(); check(count<=1024);
        for(let k=0;k<count;k++){
          const len=next();check(j+len<=stop);
          const line=text(b.subarray(j,j+len)), eq=line.indexOf("=");
          if(eq>0)set(line.slice(0,eq).toUpperCase(),line.slice(eq+1));
          j+=len;
        }
      }
      if(type===6 && a+8<=stop && v.getUint32(a)===3){
        let j=a+8+v.getUint32(a+4);check(j+4<=stop);
        j+=4+v.getUint32(j)+16;check(j+4<=stop);
        const len=v.getUint32(j);check(j+4+len<=stop);
        m.cover=raster(b.subarray(j+4,j+4+len));
      }
      if(b[i]&128)break;
      i=stop;
    }
  } else if(off+4<=b.length && b[off]===255 && (b[off+1]&0xe6)===0xe2){
    const ver=(b[off+1]>>3)&3, freq=(b[off+2]>>2)&3;
    if(ver!==1 && freq!==3){
      m.container="MP3";m.codec="MPEG Layer III";m.compressed=true;
      m.rate=[44100,48000,32000][freq]/(ver===3?1:ver===2?2:4);
      m.channels=b[off+3]>>6===3?1:2;
      const marker=off+4+(b[off+1]&1?0:2)+(ver===3?(m.channels===1?17:32):(m.channels===1?9:17));
      if(ascii(b,marker)==="Xing")m.vbr=true;
    }
  }
  return m;
}
