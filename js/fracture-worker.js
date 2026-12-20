// Breaks the vase off the main thread, so a tap never stalls the picture.
import { loadWasm, fractureData } from './fracture-core.js';

const ready = loadWasm(new URL('../wasm/fracture.wasm', import.meta.url).href);
self.onmessage = async (e) => {
  const { id, tap, seed } = e.data;
  try {
    await ready;
    const shards = fractureData(tap, seed);
    const transfer = [];
    for (const s of shards) transfer.push(s.pos.buffer, s.nor.buffer, s.uv.buffer, s.idx.buffer);
    self.postMessage({ id, shards }, transfer);
  } catch (err) {
    self.postMessage({ id, error: String(err) });
  }
};
