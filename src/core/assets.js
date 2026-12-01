// Asset loading with one cache: every URL is fetched once, concurrent requests share the promise (TERV 8.1:
// GLB / KTX2 / bin cache, preloading behind the loading screen). Loaders for GLB and KTX2 are imported on first use,
// so a page that never loads a model does not download GLTFLoader.
//
//   await assets.preload(['assets/characters/hero-ranger.glb', 'assets/world/barrow-downs/height/0_0.bin'], (done, total) => …);
//   const gltf = await assets.glb('assets/characters/hero-ranger.glb');   // cached: instant the second time
//
// Paths are relative to index.html. A failed load rejects and is dropped from the cache (a retry fetches again).

const cache = new Map();
let renderer = null;
let gltfLoader = null;
let ktx2Loader = null;
const stats = { requested: 0, loaded: 0, failed: 0, bytes: 0 };

function cached(key, make) {
  let p = cache.get(key);
  if (!p) {
    stats.requested++;
    p = make().then(
      (v) => {
        stats.loaded++;
        return v;
      },
      (e) => {
        stats.failed++;
        cache.delete(key);
        throw e;
      },
    );
    cache.set(key, p);
  }
  return p;
}

async function fetchOk(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`assets: ${url}: HTTP ${r.status}`);
  return r;
}

async function getKtx2() {
  if (!ktx2Loader) {
    if (!renderer) throw new Error('assets: KTX2 needs assets.init({ renderer }) first');
    const { KTX2Loader } = await import('three/addons/loaders/KTX2Loader.js');
    // The transcoder comes from the same pinned three build as the importmap.
    ktx2Loader = new KTX2Loader().setTranscoderPath(import.meta.resolve('three/addons/libs/basis/')).detectSupport(renderer);
  }
  return ktx2Loader;
}

async function getGltf() {
  if (!gltfLoader) {
    const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js');
    gltfLoader = new GLTFLoader();
    if (ktx2Loader || renderer) gltfLoader.setKTX2Loader(await getKtx2());
  }
  return gltfLoader;
}

export const assets = {
  stats,
  /** Gives the loaders the renderer (KTX2 format detection). Called once by main.js. */
  init(opts) {
    renderer = opts.renderer;
  },
  bin(url) {
    return cached(`bin:${url}`, async () => {
      const b = await (await fetchOk(url)).arrayBuffer();
      stats.bytes += b.byteLength;
      return b;
    });
  },
  json(url) {
    return cached(`json:${url}`, async () => (await fetchOk(url)).json());
  },
  text(url) {
    return cached(`text:${url}`, async () => (await fetchOk(url)).text());
  },
  /** A glTF binary; resolves to the GLTFLoader result (share it: clone with SkeletonUtils for several actors). */
  glb(url) {
    return cached(`glb:${url}`, async () => {
      const buf = await assets.bin(url);
      const loader = await getGltf();
      return loader.parseAsync(buf, url.slice(0, url.lastIndexOf('/') + 1));
    });
  },
  /** A KTX2 (Basis) texture. */
  ktx2(url) {
    return cached(`ktx2:${url}`, async () => (await getKtx2()).loadAsync(url));
  },
  /** A plain image texture (JPG/PNG interim textures, D-30). colorSpace: 'srgb' for colour maps. */
  texture(url, { srgb = true } = {}) {
    return cached(`tex:${url}:${srgb}`, async () => {
      const THREE = await import('three');
      const t = await new THREE.TextureLoader().loadAsync(url);
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      return t;
    });
  },
  /** Loads by extension; onProgress(done, total) after each file. Rejects on the first failure. */
  async preload(urls, onProgress = null) {
    let done = 0;
    const one = (u) => {
      const ext = u.slice(u.lastIndexOf('.') + 1).toLowerCase();
      const p = ext === 'glb' ? assets.glb(u) : ext === 'ktx2' ? assets.ktx2(u) : ext === 'json' ? assets.json(u) : ext === 'png' || ext === 'jpg' ? assets.texture(u) : assets.bin(u);
      return p.then((v) => {
        done++;
        if (onProgress) onProgress(done, urls.length);
        return v;
      });
    };
    return Promise.all(urls.map(one));
  },
  has(kind, url) {
    return cache.has(`${kind}:${url}`);
  },
};
