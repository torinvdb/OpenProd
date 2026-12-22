// The part of the Web Audio Modules 2 interface that lives on the audio thread. Plugins look for it under
// `webAudioModules`. It keeps track of who is there and passes events between them.
if (!globalThis.webAudioModules) {
  const scopes = new Map(), groups = new Map();
  const group = (id) => {
    const g = groups.get(id);
    if (!g) throw new Error("No plugin group " + id);
    return g;
  };

  class Group {
    constructor(groupId, key) {
      this.groupId = groupId;
      this.validate = (k) => k === key;
      this.processors = new Map();
      this.eventGraph = new Map(); // from -> one set of receivers per output
    }
    addWam(wam) { this.processors.set(wam.instanceId, wam); }
    removeWam(wam) {
      this.eventGraph.delete(wam);
      for (const outs of this.eventGraph.values()) for (const set of outs) set?.delete(wam);
      this.processors.delete(wam.instanceId);
    }
    connectEvents(fromId, toId, output = 0) {
      const from = this.processors.get(fromId), to = this.processors.get(toId);
      if (!from || !to) return;
      if (!this.eventGraph.has(from)) this.eventGraph.set(from, []);
      const outs = this.eventGraph.get(from);
      (outs[output] ??= new Set()).add(to);
    }
    disconnectEvents(fromId, toId, output) {
      const outs = this.eventGraph.get(this.processors.get(fromId)) ?? [], to = this.processors.get(toId);
      outs.forEach((set, i) => { if (output === undefined || output === i) toId === undefined ? set?.clear() : set?.delete(to); });
    }
    emitEvents(from, ...events) {
      for (const set of this.eventGraph.get(from) ?? []) for (const to of set ?? []) to.scheduleEvents(...events);
    }
  }

  globalThis.webAudioModules = {
    apiVersion: "2.0.0-alpha.6",
    getModuleScope(id) { if (!scopes.has(id)) scopes.set(id, {}); return scopes.get(id); },
    getGroup(id, key) { const g = group(id); if (!g.validate(key)) throw new Error("Wrong group key"); return g; },
    addGroup(g) { if (!groups.has(g.groupId)) groups.set(g.groupId, g); },
    removeGroup(g) { groups.delete(g.groupId); },
    addWam(wam) { group(wam.groupId).addWam(wam); },
    removeWam(wam) { group(wam.groupId).removeWam(wam); },
    connectEvents(id, from, to, output) { group(id).connectEvents(from, to, output); },
    disconnectEvents(id, from, to, output) { group(id).disconnectEvents(from, to, output); },
    emitEvents(from, ...events) { group(from.groupId).emitEvents(from, ...events); },
  };
  globalThis.webAudioModules.addGroup(new Group("openprod", "openprod"));
}
