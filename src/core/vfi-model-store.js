(function init(root, factory) {
  const modelFormat = root && root.BiliTubeVfiModelFormat || (typeof require === 'function' ? require('./vfi-model-format.js') : null);
  const api = factory(modelFormat);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BiliTubeVfiModelStore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createVfiModelStoreModule(ModelFormat) {
  'use strict';

  const DB_NAME = 'bilitube-vfi-models';
  const DB_VERSION = 1;
  const META_STORE = 'meta';
  const WEIGHTS_STORE = 'weights';
  const DEFAULT_MODEL_ID = 'rife-v4.25-lite';
  const HF_OFFICIAL = 'https://huggingface.co/Gaurox/frameshift-models/resolve/main/rife/rife_v425_lite.onnx';
  const HF_MIRROR = 'https://hf-mirror.com/Gaurox/frameshift-models/resolve/main/rife/rife_v425_lite.onnx';

  function openDb() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') {
        reject(new Error('IndexedDB is unavailable in this context'));
        return;
      }
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(META_STORE)) db.createObjectStore(META_STORE, { keyPath: 'id' });
        if (!db.objectStoreNames.contains(WEIGHTS_STORE)) db.createObjectStore(WEIGHTS_STORE, { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
    });
  }

  function txDone(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
      tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
    });
  }

  function reqResult(req) {
    return new Promise((resolve, reject) => {
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('IndexedDB request failed'));
    });
  }

  async function getMeta(id = DEFAULT_MODEL_ID) {
    const db = await openDb();
    try {
      const tx = db.transaction(META_STORE, 'readonly');
      const record = await reqResult(tx.objectStore(META_STORE).get(id));
      await txDone(tx);
      return record || null;
    } finally {
      db.close();
    }
  }

  async function getModel(id = DEFAULT_MODEL_ID) {
    const db = await openDb();
    try {
      const tx = db.transaction([META_STORE, WEIGHTS_STORE], 'readonly');
      const [meta, weights] = await Promise.all([
        reqResult(tx.objectStore(META_STORE).get(id)),
        reqResult(tx.objectStore(WEIGHTS_STORE).get(id)),
      ]);
      await txDone(tx);
      if (!meta || !weights || !(weights.buffer instanceof ArrayBuffer)) return null;
      return { meta, buffer: weights.buffer };
    } finally {
      db.close();
    }
  }

  async function saveModel(meta, buffer, id = DEFAULT_MODEL_ID) {
    const db = await openDb();
    try {
      const tx = db.transaction([META_STORE, WEIGHTS_STORE], 'readwrite');
      const recordMeta = { ...meta, id, byteLength: buffer.byteLength, updatedAt: Date.now() };
      tx.objectStore(META_STORE).put(recordMeta);
      tx.objectStore(WEIGHTS_STORE).put({ id, buffer });
      await txDone(tx);
      return recordMeta;
    } finally {
      db.close();
    }
  }

  async function deleteModel(id = DEFAULT_MODEL_ID) {
    const db = await openDb();
    try {
      const tx = db.transaction([META_STORE, WEIGHTS_STORE], 'readwrite');
      tx.objectStore(META_STORE).delete(id);
      tx.objectStore(WEIGHTS_STORE).delete(id);
      await txDone(tx);
      return true;
    } finally {
      db.close();
    }
  }

  function isBtrifeBuffer(buffer) {
    if (!buffer || buffer.byteLength < 8) return false;
    const head = new Uint8Array(buffer, 0, 8);
    let magic = '';
    for (let i = 0; i < 8; i += 1) magic += String.fromCharCode(head[i]);
    return magic === (ModelFormat?.MAGIC || 'BTRIFE01');
  }

  function validateParsedRife(parsed) {
    if (!parsed || !parsed.tensors || !parsed.tensors.has('ifnet.encode.cnn0.weight') || !parsed.tensors.has('ifnet.blocks.4.lastconv.0.weight')) {
      throw new Error('Model is not a supported RIFE v4.25-lite checkpoint');
    }
  }

  async function importArrayBuffer(arrayBuffer, sourceLabel = 'local', onProgress = null) {
    if (!ModelFormat) throw new Error('BiliTubeVfiModelFormat is required');
    if (!(arrayBuffer instanceof ArrayBuffer)) {
      throw new Error('Expected an ArrayBuffer');
    }
    if (typeof onProgress === 'function') onProgress({ phase: 'convert', loaded: 0, total: 1 });

    let btrifeBuffer;
    let parsed;
    if (isBtrifeBuffer(arrayBuffer)) {
      parsed = ModelFormat.parseBtrife(arrayBuffer);
      validateParsedRife(parsed);
      btrifeBuffer = arrayBuffer;
    } else {
      btrifeBuffer = ModelFormat.packOnnxToBtrife(arrayBuffer, { dtype: 'f16', foldBeta: true });
      parsed = ModelFormat.parseBtrife(btrifeBuffer);
      validateParsedRife(parsed);
    }

    if (typeof onProgress === 'function') onProgress({ phase: 'save', loaded: 1, total: 1 });
    const meta = await saveModel({
      arch: parsed.arch || 'rife-hdv3',
      variant: parsed.variant || 'v4.25-lite',
      dtype: parsed.dtype || 'f16',
      foldedBeta: Boolean(parsed.foldedBeta),
      tensorCount: parsed.tensors.size,
      source: sourceLabel,
    }, btrifeBuffer);
    return meta;
  }

  function resolveDownloadUrl(sourceOrUrl) {
    if (sourceOrUrl === 'mirror') return HF_MIRROR;
    if (!sourceOrUrl || sourceOrUrl === 'hf' || sourceOrUrl === 'official') return HF_OFFICIAL;
    return String(sourceOrUrl);
  }

  async function downloadModel(sourceOrUrl = 'hf', onProgress = null, signal = undefined) {
    const url = resolveDownloadUrl(sourceOrUrl);
    const response = await fetch(url, { redirect: 'follow', signal });
    if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);

    const totalHeader = Number(response.headers.get('content-length')) || 0;
    if (!response.body || typeof response.body.getReader !== 'function') {
      const buf = await response.arrayBuffer();
      if (typeof onProgress === 'function') onProgress({ phase: 'download', loaded: buf.byteLength, total: buf.byteLength });
      return importArrayBuffer(buf, url, onProgress);
    }

    const reader = response.body.getReader();
    const chunks = [];
    let loaded = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value && value.byteLength) {
        chunks.push(value);
        loaded += value.byteLength;
        if (typeof onProgress === 'function') onProgress({ phase: 'download', loaded, total: totalHeader });
      }
    }

    const combined = new Uint8Array(loaded);
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return importArrayBuffer(combined.buffer, url, onProgress);
  }

  return {
    DB_NAME,
    DEFAULT_MODEL_ID,
    HF_OFFICIAL,
    HF_MIRROR,
    resolveDownloadUrl,
    getMeta,
    getModel,
    saveModel,
    deleteModel,
    importArrayBuffer,
    downloadModel,
  };
});
