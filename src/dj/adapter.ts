import type { DjTrack } from "./library.ts";

// Only bundled, reviewed implementations can be registered. No third-party code
// runs here. The host projects permitted fields before dispatching a request.
export type Capability = "metadata.read" | "cues.read" | "playlists.read" | "playlists.write" |
  "cues.write" | "stream.play" | "files.transfer" | "tempo.sync";
type Reads = {
  "metadata.read": Pick<DjTrack,"title"|"artist"|"bpm"|"key">;
  "cues.read": { n:number; sec:number; end?:number }[];
};
type Read = keyof Reads;
export interface AdapterV1 {
  readonly version:1;
  readonly id:string;
  readonly capabilities:readonly Capability[];
  readonly offline:boolean;
  read<K extends Read>(cap:K, payload:Reads[K], signal:AbortSignal):Promise<Reads[K]>;
}
const local:AdapterV1 = {
  version:1, id:"local-preview",offline:true,capabilities:["metadata.read","cues.read"],
  async read(_,payload,signal){ signal.throwIfAborted(); return structuredClone(payload); }
};
const policy = {
  "metadata.read":{quota:10,timeout:1000},
  "cues.read":{quota:5,timeout:1000}
} as const;

export function localSession(track:DjTrack) {
  const grants=new Set<Read>(), pending=new Map<AbortController,Read>();
  const calls={"metadata.read":0,"cues.read":0};
  let closed=false;
  function allowed(cap:Capability):cap is Read {
    return !closed && Object.hasOwn(policy,cap) && local.capabilities.includes(cap);
  }
  function revoke(cap:Read) {
    grants.delete(cap);
    for(const [request,k] of pending) if(k===cap) request.abort();
  }
  return {
    manifest:{...local,read:undefined,capabilities:[...local.capabilities]},
    grant(cap:Capability){
      if(!allowed(cap)) throw Error("Capability unavailable");
      grants.add(cap);
    },
    revoke,
    disconnect(){closed=true;for(const cap of grants)revoke(cap);},
    async read<K extends Read>(cap:K,id:string):Promise<Reads[K]> {
      if(!allowed(cap) || id!==track.id || !grants.has(cap))throw Error("No permission");
      if(++calls[cap]>policy[cap].quota)throw Error("Session quota reached");
      const ac=new AbortController();
      pending.set(ac,cap);
      const timer=setTimeout(()=>ac.abort(),policy[cap].timeout);
      try {
        const payload=cap==="metadata.read" ? {
          title:track.title.slice(0,256),artist:track.artist.slice(0,256),bpm:track.bpm,key:track.key.slice(0,8)
        } : track.cues.slice(0,128).map(({n,sec,end})=>({n,sec,end}));
        const data=await Promise.race([
          local.read(cap,payload as Reads[K],ac.signal),
          new Promise<never>((_,reject)=>ac.signal.addEventListener("abort",()=>reject(Error("Request cancelled")),{once:true}))
        ]);
        ac.signal.throwIfAborted();
        return data;
      } finally {clearTimeout(timer);pending.delete(ac);}
    }
  };
}
