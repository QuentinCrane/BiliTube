(function init(root, factory) {
  const modelFormat = root && root.BiliTubeVfiModelFormat || (typeof require === 'function' ? require('./vfi-model-format.js') : null);
  const api = factory(modelFormat);
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BiliTubeVfiEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createVfiEngineModule(ModelFormat) {
  'use strict';

  const SCENE_CUT_THRESHOLD = 0.16;
  const ANIME_DUP_THRESHOLD = 0.0035;
  const LUMA_W = 32;
  const LUMA_H = 18;
  const BLOCK_SPECS = [
    { index: 0, inC: 15, midC: 96, outC: 192, scale: 16, resCount: 8 },
    { index: 1, inC: 28, midC: 64, outC: 128, scale: 8, resCount: 8 },
    { index: 2, inC: 28, midC: 48, outC: 96, scale: 4, resCount: 8 },
    { index: 3, inC: 28, midC: 32, outC: 64, scale: 2, resCount: 8 },
    { index: 4, inC: 28, midC: 12, outC: 24, scale: 1, resCount: 8 },
  ];

  function isSupported() {
    return typeof navigator !== 'undefined' && Boolean(navigator.gpu && typeof navigator.gpu.requestAdapter === 'function');
  }

  function requestPreferredAdapter() {
    const isWin = typeof navigator !== 'undefined' && /Windows/i.test(navigator.userAgent || '');
    if (isWin) return navigator.gpu.requestAdapter();
    return navigator.gpu.requestAdapter({ powerPreference: 'high-performance' })
      .then(adapter => adapter || navigator.gpu.requestAdapter());
  }

  async function probeCapabilities() {
    if (!isSupported()) {
      return { supported: false, adapter: false, f16: false, vendor: '', architecture: '', description: 'WebGPU unavailable' };
    }
    try {
      const adapter = await requestPreferredAdapter();
      if (!adapter) {
        return { supported: false, adapter: false, f16: false, vendor: '', architecture: '', description: 'No WebGPU adapter' };
      }
      const info = adapter.info || {};
      return {
        supported: true,
        adapter: true,
        f16: adapter.features ? adapter.features.has('shader-f16') : false,
        maxStorageBufferBindingSize: adapter.limits?.maxStorageBufferBindingSize || 0,
        vendor: info.vendor || '',
        architecture: info.architecture || '',
        description: info.description || info.device || 'WebGPU GPU',
      };
    } catch (error) {
      return { supported: false, adapter: false, f16: false, vendor: '', architecture: '', description: String(error?.message || error) };
    }
  }

  function buildShaders(useF16) {
    const T = useF16 ? 'f16' : 'f32';
    const F16_HEADER = useF16 ? 'enable f16;\n' : '';
    const WEIGHT_DECL = useF16
      ? '@group(0) @binding(2) var<storage, read> weightsPacked: array<vec4<f16>>;'
      : '@group(0) @binding(2) var<storage, read> weightsPacked: array<vec2<u32>>;';
    const WEIGHT_CONVT_DECL = useF16
      ? '@group(0) @binding(1) var<storage, read> weightsPacked: array<vec4<f16>>;'
      : '@group(0) @binding(1) var<storage, read> weightsPacked: array<vec2<u32>>;';
    const LOAD_W_FN = useF16
      ? `fn loadWVec4(idx: u32) -> vec4<f16> {
  return weightsPacked[idx];
}`
      : `fn loadWVec4(idx: u32) -> vec4<f32> {
  let pair = weightsPacked[idx];
  return vec4<f32>(unpack2x16float(pair.x), unpack2x16float(pair.y));
}`;
    const TO_FEAT_FN = useF16
      ? `fn toFeatVec4(v: vec4<f32>) -> vec4<f16> {
  return vec4<f16>(clamp(v, vec4<f32>(-65000.0), vec4<f32>(65000.0)));
}`
      : `fn toFeatVec4(v: vec4<f32>) -> vec4<f32> {
  return v;
}`;

    const WGSL_COMMON_F32 = /* wgsl */ `
fn sampleBilinearRGB(tex: texture_2d<f32>, dims: vec2<u32>, px: f32, py: f32) -> vec3<f32> {
  let maxX = f32(dims.x - 1u);
  let maxY = f32(dims.y - 1u);
  let cx = clamp(px, 0.0, maxX);
  let cy = clamp(py, 0.0, maxY);
  let x0 = u32(floor(cx));
  let y0 = u32(floor(cy));
  let x1 = min(x0 + 1u, dims.x - 1u);
  let y1 = min(y0 + 1u, dims.y - 1u);
  let fx = cx - f32(x0);
  let fy = cy - f32(y0);
  let c00 = textureLoad(tex, vec2<u32>(x0, y0), 0).rgb;
  let c10 = textureLoad(tex, vec2<u32>(x1, y0), 0).rgb;
  let c01 = textureLoad(tex, vec2<u32>(x0, y1), 0).rgb;
  let c11 = textureLoad(tex, vec2<u32>(x1, y1), 0).rgb;
  return mix(mix(c00, c10, fx), mix(c01, c11, fx), fy);
}

fn sampleF32Bilinear(buf: ptr<storage, array<f32>, read>, ch: u32, h: u32, w: u32, px: f32, py: f32) -> f32 {
  let maxX = f32(w - 1u);
  let maxY = f32(h - 1u);
  let cx = clamp(px, 0.0, maxX);
  let cy = clamp(py, 0.0, maxY);
  let x0 = u32(floor(cx));
  let y0 = u32(floor(cy));
  let x1 = min(x0 + 1u, w - 1u);
  let y1 = min(y0 + 1u, h - 1u);
  let fx = cx - f32(x0);
  let fy = cy - f32(y0);
  let base = ch * h * w;
  let v00 = (*buf)[base + y0 * w + x0];
  let v10 = (*buf)[base + y0 * w + x1];
  let v01 = (*buf)[base + y1 * w + x0];
  let v11 = (*buf)[base + y1 * w + x1];
  return mix(mix(v00, v10, fx), mix(v01, v11, fx), fy);
}

fn sampleVec4F32Bilinear(buf: ptr<storage, array<vec4<f32>>, read>, c4: u32, h: u32, w: u32, px: f32, py: f32) -> vec4<f32> {
  let maxX = f32(w - 1u);
  let maxY = f32(h - 1u);
  let cx = clamp(px, 0.0, maxX);
  let cy = clamp(py, 0.0, maxY);
  let x0 = u32(floor(cx));
  let y0 = u32(floor(cy));
  let x1 = min(x0 + 1u, w - 1u);
  let y1 = min(y0 + 1u, h - 1u);
  let fx = cx - f32(x0);
  let fy = cy - f32(y0);
  let base = c4 * h * w;
  let v00 = (*buf)[base + y0 * w + x0];
  let v10 = (*buf)[base + y0 * w + x1];
  let v01 = (*buf)[base + y1 * w + x0];
  let v11 = (*buf)[base + y1 * w + x1];
  return mix(mix(v00, v10, fx), mix(v01, v11, fx), fy);
}
`;

    const WGSL_COMMON = /* wgsl */ `
${WGSL_COMMON_F32}
fn sampleVec4FeatBilinear(buf: ptr<storage, array<vec4<${T}>>, read>, c4: u32, h: u32, w: u32, px: f32, py: f32) -> vec4<f32> {
  let maxX = f32(w - 1u);
  let maxY = f32(h - 1u);
  let cx = clamp(px, 0.0, maxX);
  let cy = clamp(py, 0.0, maxY);
  let x0 = u32(floor(cx));
  let y0 = u32(floor(cy));
  let x1 = min(x0 + 1u, w - 1u);
  let y1 = min(y0 + 1u, h - 1u);
  let fx = cx - f32(x0);
  let fy = cy - f32(y0);
  let base = c4 * h * w;
  let v00 = vec4<f32>((*buf)[base + y0 * w + x0]);
  let v10 = vec4<f32>((*buf)[base + y0 * w + x1]);
  let v01 = vec4<f32>((*buf)[base + y1 * w + x0]);
  let v11 = vec4<f32>((*buf)[base + y1 * w + x1]);
  return mix(mix(v00, v10, fx), mix(v01, v11, fx), fy);
}
`;

    const WGSL_INGEST_WITH_SAMPLER = /* wgsl */ `
@group(0) @binding(0) var extVideo: texture_external;
@group(0) @binding(1) var linearSamp: sampler;
@group(0) @binding(2) var outTex: texture_storage_2d<rgba8unorm, write>;

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let dims = textureDimensions(outTex);
  if (gid.x >= dims.x || gid.y >= dims.y) { return; }
  let uv = (vec2<f32>(gid.xy) + vec2<f32>(0.5, 0.5)) / vec2<f32>(dims);
  let col = textureSampleBaseClampToEdge(extVideo, linearSamp, uv);
  textureStore(outTex, gid.xy, vec4<f32>(col.rgb, 1.0));
}
`;

    const WGSL_LUMA_MAD = /* wgsl */ `
@group(0) @binding(0) var currTex: texture_2d<f32>;
@group(0) @binding(1) var prevTex: texture_2d<f32>;
@group(0) @binding(2) var<storage, read_write> outMad: array<f32>;

var<workgroup> partial: array<f32, 64>;

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(local_invocation_id) lid: vec3<u32>, @builtin(local_invocation_index) lidx: u32) {
  let dims = textureDimensions(currTex);
  var sum = 0.0;
  var count = 0.0;
  for (var sy: u32 = 0u; sy < 3u; sy += 1u) {
    for (var sx: u32 = 0u; sx < 4u; sx += 1u) {
      let gx = lid.x * 4u + sx;
      let gy = lid.y * 3u + sy;
      let px = u32((f32(gx) + 0.5) / 32.0 * f32(dims.x));
      let py = u32((f32(gy) + 0.5) / 24.0 * f32(dims.y));
      let c = textureLoad(currTex, vec2<u32>(min(px, dims.x - 1u), min(py, dims.y - 1u)), 0).rgb;
      let p = textureLoad(prevTex, vec2<u32>(min(px, dims.x - 1u), min(py, dims.y - 1u)), 0).rgb;
      let lc = dot(c, vec3<f32>(0.299, 0.587, 0.114));
      let lp = dot(p, vec3<f32>(0.299, 0.587, 0.114));
      sum += abs(lc - lp);
      count += 1.0;
    }
  }
  partial[lidx] = sum / max(count, 1.0);
  workgroupBarrier();
  if (lidx < 32u) { partial[lidx] += partial[lidx + 32u]; }
  workgroupBarrier();
  if (lidx < 16u) { partial[lidx] += partial[lidx + 16u]; }
  workgroupBarrier();
  if (lidx < 8u) { partial[lidx] += partial[lidx + 8u]; }
  workgroupBarrier();
  if (lidx < 4u) { partial[lidx] += partial[lidx + 4u]; }
  workgroupBarrier();
  if (lidx < 2u) { partial[lidx] += partial[lidx + 2u]; }
  workgroupBarrier();
  if (lidx == 0u) {
    outMad[0] = (partial[0] + partial[1]) / 64.0;
  }
}
`;

    const WGSL_IMG_TO_TENSOR = /* wgsl */ `
${F16_HEADER}
struct ImgToTensorParams {
  inferW: u32,
  inferH: u32,
  _pad0: u32,
  _pad1: u32,
}
@group(0) @binding(0) var srcTex: texture_2d<f32>;
@group(0) @binding(1) var<storage, read_write> dst: array<vec4<${T}>>;
@group(0) @binding(2) var<uniform> params: ImgToTensorParams;

${WGSL_COMMON}

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= params.inferW || gid.y >= params.inferH) { return; }
  let dims = textureDimensions(srcTex);
  let px = (f32(gid.x) + 0.5) * f32(dims.x) / f32(params.inferW) - 0.5;
  let py = (f32(gid.y) + 0.5) * f32(dims.y) / f32(params.inferH) - 0.5;
  let col = sampleBilinearRGB(srcTex, dims, px, py);
  let pos = gid.y * params.inferW + gid.x;
  dst[pos] = vec4<${T}>(${T}(col.r), ${T}(col.g), ${T}(col.b), ${T}(0.0));
}
`;

    const WGSL_CONV2D_3X3_S1 = /* wgsl */ `
${F16_HEADER}
struct ConvParams {
  inC4: u32,
  outC4: u32,
  inH: u32,
  inW: u32,
  outH: u32,
  outW: u32,
  flags: u32,
  weightOffsetVec4: u32,
  biasOffsetVec4: u32,
  _pad0: u32,
  _pad1: u32,
  _pad2: u32,
}
@group(0) @binding(0) var<storage, read> src: array<vec4<${T}>>;
@group(0) @binding(1) var<storage, read> resBuf: array<vec4<${T}>>;
${WEIGHT_DECL}
@group(0) @binding(3) var<storage, read> biases: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read_write> dst: array<vec4<${T}>>;
@group(0) @binding(5) var<uniform> p: ConvParams;

${LOAD_W_FN}
${TO_FEAT_FN}

var<workgroup> inTile: array<vec4<${T}>, 100>;
var<workgroup> wTile0: array<vec4<${T}>, 36>;
var<workgroup> wTile1: array<vec4<${T}>, 36>;

@compute @workgroup_size(8, 8, 1)
fn main(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
  @builtin(workgroup_id) wgId: vec3<u32>,
  @builtin(local_invocation_index) lidx: u32
) {
  let oc4_0 = wgId.z * 2u;
  let oc4_1 = oc4_0 + 1u;
  let hasOc1 = oc4_1 < p.outC4;

  var acc0 = biases[p.biasOffsetVec4 + oc4_0];
  var acc1 = vec4<f32>(0.0);
  if (hasOc1) {
    acc1 = biases[p.biasOffsetVec4 + oc4_1];
  }

  let inHW = p.inH * p.inW;
  let wgBaseY = i32(wgId.y * 8u) - 1;
  let wgBaseX = i32(wgId.x * 8u) - 1;

  for (var ic4: u32 = 0u; ic4 < p.inC4; ic4 += 1u) {
    let ic4Base = ic4 * inHW;
    for (var t: u32 = lidx; t < 100u; t += 64u) {
      let ty = t / 10u;
      let tx = t - ty * 10u;
      let iy = wgBaseY + i32(ty);
      let ix = wgBaseX + i32(tx);
      if (iy >= 0 && iy < i32(p.inH) && ix >= 0 && ix < i32(p.inW)) {
        inTile[t] = src[ic4Base + u32(iy) * p.inW + u32(ix)];
      } else {
        inTile[t] = vec4<${T}>(0.0);
      }
    }
    if (lidx < 36u) {
      wTile0[lidx] = loadWVec4(p.weightOffsetVec4 + (oc4_0 * p.inC4 + ic4) * 36u + lidx);
      if (hasOc1) {
        wTile1[lidx] = loadWVec4(p.weightOffsetVec4 + (oc4_1 * p.inC4 + ic4) * 36u + lidx);
      }
    }
    workgroupBarrier();

    let rowBase = lid.y * 10u + lid.x;
    for (var ky: u32 = 0u; ky < 3u; ky += 1u) {
      let tileRow = rowBase + ky * 10u;
      let kRow = ky * 12u;
      for (var kx: u32 = 0u; kx < 3u; kx += 1u) {
        let iv = vec4<f32>(inTile[tileRow + kx]);
        let wo = kRow + kx * 4u;
        acc0 = fma(vec4<f32>(iv.x), vec4<f32>(wTile0[wo]), acc0);
        acc0 = fma(vec4<f32>(iv.y), vec4<f32>(wTile0[wo + 1u]), acc0);
        acc0 = fma(vec4<f32>(iv.z), vec4<f32>(wTile0[wo + 2u]), acc0);
        acc0 = fma(vec4<f32>(iv.w), vec4<f32>(wTile0[wo + 3u]), acc0);
        if (hasOc1) {
          acc1 = fma(vec4<f32>(iv.x), vec4<f32>(wTile1[wo]), acc1);
          acc1 = fma(vec4<f32>(iv.y), vec4<f32>(wTile1[wo + 1u]), acc1);
          acc1 = fma(vec4<f32>(iv.z), vec4<f32>(wTile1[wo + 2u]), acc1);
          acc1 = fma(vec4<f32>(iv.w), vec4<f32>(wTile1[wo + 3u]), acc1);
        }
      }
    }
    workgroupBarrier();
  }

  if (gid.x < p.outW && gid.y < p.outH) {
    let outHW = p.outH * p.outW;
    let outSpatial = gid.y * p.outW + gid.x;
    if ((p.flags & 2u) != 0u) {
      acc0 += vec4<f32>(resBuf[oc4_0 * outHW + outSpatial]);
      if (hasOc1) {
        acc1 += vec4<f32>(resBuf[oc4_1 * outHW + outSpatial]);
      }
    }
    if ((p.flags & 1u) != 0u) {
      acc0 = select(acc0 * 0.2, acc0, acc0 >= vec4<f32>(0.0));
      if (hasOc1) {
        acc1 = select(acc1 * 0.2, acc1, acc1 >= vec4<f32>(0.0));
      }
    }
    dst[oc4_0 * outHW + outSpatial] = toFeatVec4(acc0);
    if (hasOc1) {
      dst[oc4_1 * outHW + outSpatial] = toFeatVec4(acc1);
    }
  }
}
`;

    const WGSL_CONV2D_3X3_S2 = /* wgsl */ `
${F16_HEADER}
struct ConvParams {
  inC4: u32,
  outC4: u32,
  inH: u32,
  inW: u32,
  outH: u32,
  outW: u32,
  flags: u32,
  weightOffsetVec4: u32,
  biasOffsetVec4: u32,
  _pad0: u32,
  _pad1: u32,
  _pad2: u32,
}
@group(0) @binding(0) var<storage, read> src: array<vec4<${T}>>;
${WEIGHT_DECL}
@group(0) @binding(3) var<storage, read> biases: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read_write> dst: array<vec4<${T}>>;
@group(0) @binding(5) var<uniform> p: ConvParams;

${LOAD_W_FN}
${TO_FEAT_FN}

var<workgroup> inTile: array<vec4<${T}>, 289>;
var<workgroup> wTile0: array<vec4<${T}>, 36>;
var<workgroup> wTile1: array<vec4<${T}>, 36>;

@compute @workgroup_size(8, 8, 1)
fn main(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(local_invocation_id) lid: vec3<u32>,
  @builtin(workgroup_id) wgId: vec3<u32>,
  @builtin(local_invocation_index) lidx: u32
) {
  let oc4_0 = wgId.z * 2u;
  let oc4_1 = oc4_0 + 1u;
  let hasOc1 = oc4_1 < p.outC4;

  var acc0 = biases[p.biasOffsetVec4 + oc4_0];
  var acc1 = vec4<f32>(0.0);
  if (hasOc1) {
    acc1 = biases[p.biasOffsetVec4 + oc4_1];
  }

  let inHW = p.inH * p.inW;
  let wgBaseY = i32(wgId.y * 16u) - 1;
  let wgBaseX = i32(wgId.x * 16u) - 1;

  for (var ic4: u32 = 0u; ic4 < p.inC4; ic4 += 1u) {
    let ic4Base = ic4 * inHW;
    for (var t: u32 = lidx; t < 289u; t += 64u) {
      let ty = t / 17u;
      let tx = t - ty * 17u;
      let iy = wgBaseY + i32(ty);
      let ix = wgBaseX + i32(tx);
      if (iy >= 0 && iy < i32(p.inH) && ix >= 0 && ix < i32(p.inW)) {
        inTile[t] = src[ic4Base + u32(iy) * p.inW + u32(ix)];
      } else {
        inTile[t] = vec4<${T}>(0.0);
      }
    }
    if (lidx < 36u) {
      wTile0[lidx] = loadWVec4(p.weightOffsetVec4 + (oc4_0 * p.inC4 + ic4) * 36u + lidx);
      if (hasOc1) {
        wTile1[lidx] = loadWVec4(p.weightOffsetVec4 + (oc4_1 * p.inC4 + ic4) * 36u + lidx);
      }
    }
    workgroupBarrier();

    let baseY = lid.y * 2u;
    let baseX = lid.x * 2u;
    for (var ky: u32 = 0u; ky < 3u; ky += 1u) {
      let tileRow = (baseY + ky) * 17u + baseX;
      let kRow = ky * 12u;
      for (var kx: u32 = 0u; kx < 3u; kx += 1u) {
        let iv = vec4<f32>(inTile[tileRow + kx]);
        let wo = kRow + kx * 4u;
        acc0 = fma(vec4<f32>(iv.x), vec4<f32>(wTile0[wo]), acc0);
        acc0 = fma(vec4<f32>(iv.y), vec4<f32>(wTile0[wo + 1u]), acc0);
        acc0 = fma(vec4<f32>(iv.z), vec4<f32>(wTile0[wo + 2u]), acc0);
        acc0 = fma(vec4<f32>(iv.w), vec4<f32>(wTile0[wo + 3u]), acc0);
        if (hasOc1) {
          acc1 = fma(vec4<f32>(iv.x), vec4<f32>(wTile1[wo]), acc1);
          acc1 = fma(vec4<f32>(iv.y), vec4<f32>(wTile1[wo + 1u]), acc1);
          acc1 = fma(vec4<f32>(iv.z), vec4<f32>(wTile1[wo + 2u]), acc1);
          acc1 = fma(vec4<f32>(iv.w), vec4<f32>(wTile1[wo + 3u]), acc1);
        }
      }
    }
    workgroupBarrier();
  }

  if (gid.x < p.outW && gid.y < p.outH) {
    let outHW = p.outH * p.outW;
    let outSpatial = gid.y * p.outW + gid.x;
    if ((p.flags & 1u) != 0u) {
      acc0 = select(acc0 * 0.2, acc0, acc0 >= vec4<f32>(0.0));
      if (hasOc1) {
        acc1 = select(acc1 * 0.2, acc1, acc1 >= vec4<f32>(0.0));
      }
    }
    dst[oc4_0 * outHW + outSpatial] = toFeatVec4(acc0);
    if (hasOc1) {
      dst[oc4_1 * outHW + outSpatial] = toFeatVec4(acc1);
    }
  }
}
`;

    const WGSL_CONV_TRANSPOSE_4X4_S2 = /* wgsl */ `
${F16_HEADER}
struct ConvTParams {
  inC4: u32,
  outC4: u32,
  inH: u32,
  inW: u32,
  outH: u32,
  outW: u32,
  weightOffsetVec4: u32,
  biasOffsetVec4: u32,
}
@group(0) @binding(0) var<storage, read> src: array<vec4<${T}>>;
${WEIGHT_CONVT_DECL}
@group(0) @binding(2) var<storage, read> biases: array<vec4<f32>>;
@group(0) @binding(3) var<storage, read_write> dst: array<vec4<${T}>>;
@group(0) @binding(4) var<uniform> p: ConvTParams;

${LOAD_W_FN}
${TO_FEAT_FN}

var<workgroup> inTile: array<vec4<${T}>, 36>;
var<workgroup> wTile: array<vec4<${T}>, 64>;

@compute @workgroup_size(8, 8, 1)
fn main(
  @builtin(global_invocation_id) gid: vec3<u32>,
  @builtin(workgroup_id) wgId: vec3<u32>,
  @builtin(local_invocation_index) lidx: u32
) {
  let oc4 = wgId.z;
  var acc = biases[p.biasOffsetVec4 + oc4];

  let inHW = p.inH * p.inW;
  let inBaseY = i32(wgId.y * 4u) - 1;
  let inBaseX = i32(wgId.x * 4u) - 1;
  let oy1 = i32(gid.y) + 1;
  let ox1 = i32(gid.x) + 1;
  let ky0 = u32(oy1 & 1);
  let kx0 = u32(ox1 & 1);

  for (var ic4: u32 = 0u; ic4 < p.inC4; ic4 += 1u) {
    if (lidx < 36u) {
      let ty = lidx / 6u;
      let tx = lidx - ty * 6u;
      let iy = inBaseY + i32(ty);
      let ix = inBaseX + i32(tx);
      if (iy >= 0 && iy < i32(p.inH) && ix >= 0 && ix < i32(p.inW)) {
        inTile[lidx] = src[ic4 * inHW + u32(iy) * p.inW + u32(ix)];
      } else {
        inTile[lidx] = vec4<${T}>(0.0);
      }
    }
    wTile[lidx] = loadWVec4(p.weightOffsetVec4 + (oc4 * p.inC4 + ic4) * 64u + lidx);
    workgroupBarrier();

    for (var ty: u32 = 0u; ty < 2u; ty += 1u) {
      let ky = ky0 + ty * 2u;
      let iy = (oy1 - i32(ky)) >> 1;
      if (iy >= 0 && iy < i32(p.inH)) {
        let tileRow = u32(iy - inBaseY) * 6u;
        for (var tx: u32 = 0u; tx < 2u; tx += 1u) {
          let kx = kx0 + tx * 2u;
          let ix = (ox1 - i32(kx)) >> 1;
          if (ix >= 0 && ix < i32(p.inW)) {
            let iv = vec4<f32>(inTile[tileRow + u32(ix - inBaseX)]);
            let wo = (ky * 4u + kx) * 4u;
            acc = fma(vec4<f32>(iv.x), vec4<f32>(wTile[wo]), acc);
            acc = fma(vec4<f32>(iv.y), vec4<f32>(wTile[wo + 1u]), acc);
            acc = fma(vec4<f32>(iv.z), vec4<f32>(wTile[wo + 2u]), acc);
            acc = fma(vec4<f32>(iv.w), vec4<f32>(wTile[wo + 3u]), acc);
          }
        }
      }
    }
    workgroupBarrier();
  }

  if (gid.x < p.outW && gid.y < p.outH) {
    let outHW = p.outH * p.outW;
    dst[oc4 * outHW + gid.y * p.outW + gid.x] = toFeatVec4(acc);
  }
}
`;

    const WGSL_DEPTH_TO_SPACE_RESIZE = /* wgsl */ `
${F16_HEADER}
struct D2SResizeParams {
  inH: u32,
  inW: u32,
  d2sH: u32,
  d2sW: u32,
  outH: u32,
  outW: u32,
  flowScale: f32,
  _pad: u32,
}
@group(0) @binding(0) var<storage, read> raw52: array<vec4<${T}>>;
@group(0) @binding(1) var<storage, read_write> flowBuf: array<vec4<f32>>;
@group(0) @binding(2) var<storage, read_write> maskBuf: array<f32>;
@group(0) @binding(3) var<storage, read_write> featBuf: array<vec4<${T}>>;
@group(0) @binding(4) var<uniform> p: D2SResizeParams;

${TO_FEAT_FN}

fn readD2S(c: u32, y: u32, x: u32, inHW: u32) -> f32 {
  let v = vec4<f32>(raw52[c * inHW + (y >> 1u) * p.inW + (x >> 1u)]);
  let rowPair = select(v.xy, v.zw, (y & 1u) == 1u);
  return select(rowPair.x, rowPair.y, (x & 1u) == 1u);
}

fn sampleD2S(c: u32, py: f32, px: f32) -> f32 {
  let maxX = f32(p.d2sW - 1u);
  let maxY = f32(p.d2sH - 1u);
  let cx = clamp(px, 0.0, maxX);
  let cy = clamp(py, 0.0, maxY);
  let x0 = u32(floor(cx));
  let y0 = u32(floor(cy));
  let x1 = min(x0 + 1u, p.d2sW - 1u);
  let y1 = min(y0 + 1u, p.d2sH - 1u);
  let fx = cx - f32(x0);
  let fy = cy - f32(y0);
  let inHW = p.inH * p.inW;
  let c00 = readD2S(c, y0, x0, inHW);
  let c10 = readD2S(c, y0, x1, inHW);
  let c01 = readD2S(c, y1, x0, inHW);
  let c11 = readD2S(c, y1, x1, inHW);
  return mix(mix(c00, c10, fx), mix(c01, c11, fx), fy);
}

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= p.outW || gid.y >= p.outH) { return; }
  let py = (f32(gid.y) + 0.5) * f32(p.d2sH) / f32(p.outH) - 0.5;
  let px = (f32(gid.x) + 0.5) * f32(p.d2sW) / f32(p.outW) - 0.5;
  let outHW = p.outH * p.outW;
  let pos = gid.y * p.outW + gid.x;

  let df = clamp(vec4<f32>(
    sampleD2S(0u, py, px),
    sampleD2S(1u, py, px),
    sampleD2S(2u, py, px),
    sampleD2S(3u, py, px)
  ), vec4<f32>(-1024.0), vec4<f32>(1024.0));
  flowBuf[pos] = clamp(flowBuf[pos] + df * p.flowScale, vec4<f32>(-2048.0), vec4<f32>(2048.0));
  maskBuf[pos] = clamp(sampleD2S(4u, py, px), -32.0, 32.0);
  featBuf[pos] = toFeatVec4(vec4<f32>(
    sampleD2S(5u, py, px),
    sampleD2S(6u, py, px),
    sampleD2S(7u, py, px),
    sampleD2S(8u, py, px)
  ));
  featBuf[outHW + pos] = toFeatVec4(vec4<f32>(
    sampleD2S(9u, py, px),
    sampleD2S(10u, py, px),
    sampleD2S(11u, py, px),
    sampleD2S(12u, py, px)
  ));
}
`;

    const WGSL_PREPARE_BLOCK0 = /* wgsl */ `
${F16_HEADER}
struct Block0PrepParams {
  inferW: u32,
  inferH: u32,
  outW: u32,
  outH: u32,
  timestep: f32,
  _pad0: u32,
  _pad1: u32,
  _pad2: u32,
}
@group(0) @binding(0) var<storage, read> img0: array<vec4<${T}>>;
@group(0) @binding(1) var<storage, read> img1: array<vec4<${T}>>;
@group(0) @binding(2) var<storage, read> f0: array<vec4<${T}>>;
@group(0) @binding(3) var<storage, read> f1: array<vec4<${T}>>;
@group(0) @binding(4) var<storage, read_write> dst: array<vec4<${T}>>;
@group(0) @binding(5) var<uniform> p: Block0PrepParams;

${WGSL_COMMON}

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= p.outW || gid.y >= p.outH) { return; }
  let px = (f32(gid.x) + 0.5) * f32(p.inferW) / f32(p.outW) - 0.5;
  let py = (f32(gid.y) + 0.5) * f32(p.inferH) / f32(p.outH) - 0.5;
  let outHW = p.outH * p.outW;
  let pos = gid.y * p.outW + gid.x;

  let i0 = sampleVec4FeatBilinear(&img0, 0u, p.inferH, p.inferW, px, py);
  let i1 = sampleVec4FeatBilinear(&img1, 0u, p.inferH, p.inferW, px, py);
  let h0 = sampleVec4FeatBilinear(&f0, 0u, p.inferH, p.inferW, px, py);
  let h1 = sampleVec4FeatBilinear(&f1, 0u, p.inferH, p.inferW, px, py);

  dst[pos] = vec4<${T}>(${T}(i0.x), ${T}(i0.y), ${T}(i0.z), ${T}(i1.x));
  dst[outHW + pos] = vec4<${T}>(${T}(i1.y), ${T}(i1.z), ${T}(h0.x), ${T}(h0.y));
  dst[2u * outHW + pos] = vec4<${T}>(${T}(h0.z), ${T}(h0.w), ${T}(h1.x), ${T}(h1.y));
  dst[3u * outHW + pos] = vec4<${T}>(${T}(h1.z), ${T}(h1.w), ${T}(p.timestep), ${T}(0.0));
}
`;

    const WGSL_PREPARE_BLOCK_N = /* wgsl */ `
${F16_HEADER}
struct BlockNPrepParams {
  inferW: u32,
  inferH: u32,
  outW: u32,
  outH: u32,
  timestep: f32,
  invScale: f32,
  _pad0: u32,
  _pad1: u32,
}
@group(0) @binding(0) var<storage, read> img0: array<vec4<${T}>>;
@group(0) @binding(1) var<storage, read> img1: array<vec4<${T}>>;
@group(0) @binding(2) var<storage, read> f0: array<vec4<${T}>>;
@group(0) @binding(3) var<storage, read> f1: array<vec4<${T}>>;
@group(0) @binding(4) var<storage, read> flow: array<vec4<f32>>;
@group(0) @binding(5) var<storage, read> mask: array<f32>;
@group(0) @binding(6) var<storage, read> feat: array<vec4<${T}>>;
@group(0) @binding(7) var<storage, read_write> dst: array<vec4<${T}>>;
@group(0) @binding(8) var<uniform> p: BlockNPrepParams;

${WGSL_COMMON}
${TO_FEAT_FN}

@compute @workgroup_size(8, 8, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  if (gid.x >= p.outW || gid.y >= p.outH) { return; }
  let px = (f32(gid.x) + 0.5) * f32(p.inferW) / f32(p.outW) - 0.5;
  let py = (f32(gid.y) + 0.5) * f32(p.inferH) / f32(p.outH) - 0.5;
  let outHW = p.outH * p.outW;
  let pos = gid.y * p.outW + gid.x;

  let fl = sampleVec4F32Bilinear(&flow, 0u, p.inferH, p.inferW, px, py);
  let wx0 = px + fl.x;
  let wy0 = py + fl.y;
  let wx1 = px + fl.z;
  let wy1 = py + fl.w;

  let i0 = sampleVec4FeatBilinear(&img0, 0u, p.inferH, p.inferW, wx0, wy0);
  let i1 = sampleVec4FeatBilinear(&img1, 0u, p.inferH, p.inferW, wx1, wy1);
  let h0 = sampleVec4FeatBilinear(&f0, 0u, p.inferH, p.inferW, wx0, wy0);
  let h1 = sampleVec4FeatBilinear(&f1, 0u, p.inferH, p.inferW, wx1, wy1);
  let m = sampleF32Bilinear(&mask, 0u, p.inferH, p.inferW, px, py);
  let ft0 = sampleVec4FeatBilinear(&feat, 0u, p.inferH, p.inferW, px, py);
  let ft1 = sampleVec4FeatBilinear(&feat, 1u, p.inferH, p.inferW, px, py);

  dst[pos] = toFeatVec4(vec4<f32>(i0.x, i0.y, i0.z, i1.x));
  dst[outHW + pos] = toFeatVec4(vec4<f32>(i1.y, i1.z, h0.x, h0.y));
  dst[2u * outHW + pos] = toFeatVec4(vec4<f32>(h0.z, h0.w, h1.x, h1.y));
  dst[3u * outHW + pos] = toFeatVec4(vec4<f32>(h1.z, h1.w, p.timestep, m));
  dst[4u * outHW + pos] = toFeatVec4(ft0);
  dst[5u * outHW + pos] = toFeatVec4(ft1);
  dst[6u * outHW + pos] = toFeatVec4(fl * p.invScale);
}
`;

    const WGSL_RENDER = /* wgsl */ `
struct RenderParams {
  inferW: u32,
  inferH: u32,
  passthrough: u32,
  _pad: u32,
}
@group(0) @binding(0) var tex0: texture_2d<f32>;
@group(0) @binding(1) var tex1: texture_2d<f32>;
@group(0) @binding(2) var linearSamp: sampler;
@group(0) @binding(3) var<storage, read> flow: array<vec4<f32>>;
@group(0) @binding(4) var<storage, read> mask: array<f32>;
@group(0) @binding(5) var<uniform> rp: RenderParams;

${WGSL_COMMON_F32}

struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
}

@vertex
fn vsMain(@builtin(vertex_index) vid: u32) -> VsOut {
  var positions = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(3.0, -1.0),
    vec2<f32>(-1.0, 3.0)
  );
  let p = positions[vid];
  var out: VsOut;
  out.pos = vec4<f32>(p, 0.0, 1.0);
  out.uv = vec2<f32>(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  return out;
}

@fragment
fn fsMain(in: VsOut) -> @location(0) vec4<f32> {
  if (rp.passthrough == 1u) {
    return textureSampleLevel(tex0, linearSamp, clamp(in.uv, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0);
  }
  if (rp.passthrough == 2u) {
    return textureSampleLevel(tex1, linearSamp, clamp(in.uv, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0);
  }

  let px = in.uv.x * f32(rp.inferW) - 0.5;
  let py = in.uv.y * f32(rp.inferH) - 0.5;

  let fl = sampleVec4F32Bilinear(&flow, 0u, rp.inferH, rp.inferW, px, py);
  let fx0 = fl.x / f32(rp.inferW);
  let fy0 = fl.y / f32(rp.inferH);
  let fx1 = fl.z / f32(rp.inferW);
  let fy1 = fl.w / f32(rp.inferH);

  let mRaw = sampleF32Bilinear(&mask, 0u, rp.inferH, rp.inferW, px, py);
  let m = 1.0 / (1.0 + exp(-clamp(mRaw, -16.0, 16.0)));

  let c0 = textureSampleLevel(tex0, linearSamp, clamp(in.uv + vec2<f32>(fx0, fy0), vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb;
  let c1 = textureSampleLevel(tex1, linearSamp, clamp(in.uv + vec2<f32>(fx1, fy1), vec2<f32>(0.0), vec2<f32>(1.0)), 0.0).rgb;
  let blended = clamp(c0 * m + c1 * (1.0 - m), vec3<f32>(0.0), vec3<f32>(1.0));
  return vec4<f32>(blended, 1.0);
}
`;

    const WGSL_BLIT = /* wgsl */ `
@group(0) @binding(0) var srcTex: texture_2d<f32>;
@group(0) @binding(1) var linearSamp: sampler;

struct VsOut {
  @builtin(position) pos: vec4<f32>,
  @location(0) uv: vec2<f32>,
}

@vertex
fn vsMain(@builtin(vertex_index) vid: u32) -> VsOut {
  var positions = array<vec2<f32>, 3>(
    vec2<f32>(-1.0, -1.0),
    vec2<f32>(3.0, -1.0),
    vec2<f32>(-1.0, 3.0)
  );
  let p = positions[vid];
  var out: VsOut;
  out.pos = vec4<f32>(p, 0.0, 1.0);
  out.uv = vec2<f32>(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
  return out;
}

@fragment
fn fsMain(in: VsOut) -> @location(0) vec4<f32> {
  return textureSampleLevel(srcTex, linearSamp, clamp(in.uv, vec2<f32>(0.0), vec2<f32>(1.0)), 0.0);
}
`;

    const WGSL_UNPACK_RGBA8_TO_TENSOR = /* wgsl */ `
${F16_HEADER}
struct UnpackParams {
  count: u32,
  _pad0: u32,
  _pad1: u32,
  _pad2: u32,
}
@group(0) @binding(0) var<storage, read> srcRgba: array<u32>;
@group(0) @binding(1) var<storage, read_write> dst: array<vec4<${T}>>;
@group(0) @binding(2) var<uniform> params: UnpackParams;

@compute @workgroup_size(64, 1, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let pos = gid.x;
  if (pos >= params.count) { return; }
  let col = unpack4x8unorm(srcRgba[pos]);
  dst[pos] = vec4<${T}>(${T}(col.r), ${T}(col.g), ${T}(col.b), ${T}(0.0));
}
`;

    const WGSL_PACK_FLOW_MASK = /* wgsl */ `
struct PackFlowParams {
  inferW: u32,
  inferH: u32,
  _pad0: u32,
  _pad1: u32,
}
@group(0) @binding(0) var<storage, read> flow: array<vec4<f32>>;
@group(0) @binding(1) var<storage, read> mask: array<f32>;
@group(0) @binding(2) var<storage, read_write> packedOut: array<u32>;
@group(0) @binding(3) var<uniform> pp: PackFlowParams;

@compute @workgroup_size(64, 1, 1)
fn main(@builtin(global_invocation_id) gid: vec3<u32>) {
  let baseIdx = gid.x * 4u;
  let total = pp.inferW * pp.inferH;
  if (baseIdx >= total) { return; }
  let invW = 1.0 / f32(pp.inferW);
  let invH = 1.0 / f32(pp.inferH);
  var maskBytes: u32 = 0u;
  for (var k: u32 = 0u; k < 4u; k += 1u) {
    let idx = baseIdx + k;
    if (idx < total) {
      let fl = flow[idx];
      let raw0 = vec2<f32>(fl.x * invW, fl.y * invH);
      let raw1 = vec2<f32>(fl.z * invW, fl.w * invH);
      let safe0 = select(vec2<f32>(0.0), raw0, raw0 == raw0);
      let safe1 = select(vec2<f32>(0.0), raw1, raw1 == raw1);
      let uvFl0 = clamp(safe0, vec2<f32>(-2.0), vec2<f32>(2.0));
      let uvFl1 = clamp(safe1, vec2<f32>(-2.0), vec2<f32>(2.0));
      packedOut[idx * 2u] = pack2x16float(uvFl0);
      packedOut[idx * 2u + 1u] = pack2x16float(uvFl1);
      let mVal = select(0.0, mask[idx], mask[idx] == mask[idx]);
      let mRaw = clamp(mVal, -16.0, 16.0);
      let m = 1.0 / (1.0 + exp(-mRaw));
      let mU8 = u32(clamp(round(m * 255.0), 0.0, 255.0));
      maskBytes |= (mU8 << (k * 8u));
    }
  }
  packedOut[total * 2u + gid.x] = maskBytes;
}
`;

    return {
      WGSL_INGEST_WITH_SAMPLER,
      WGSL_LUMA_MAD,
      WGSL_IMG_TO_TENSOR,
      WGSL_UNPACK_RGBA8_TO_TENSOR,
      WGSL_PACK_FLOW_MASK,
      WGSL_CONV2D_3X3_S1,
      WGSL_CONV2D_3X3_S2,
      WGSL_CONV_TRANSPOSE_4X4_S2,
      WGSL_DEPTH_TO_SPACE_RESIZE,
      WGSL_PREPARE_BLOCK0,
      WGSL_PREPARE_BLOCK_N,
      WGSL_RENDER,
      WGSL_BLIT,
    };
  }

  function tensorToF32(entry) {
    if (entry.dtype === 'f32' && entry.data instanceof Float32Array) return entry.data;
    if (entry.dtype === 'f16' && entry.data instanceof Uint16Array) {
      return ModelFormat.float16ArrayToFloat32Array(entry.data);
    }
    throw new Error(`Unsupported tensor dtype for ${entry.name}: ${entry.dtype}`);
  }

  function packConv3x3BlockedF16(f32Weight, outC, inC) {
    const outC4 = Math.ceil(outC / 4);
    const inC4 = Math.ceil(inC / 4);
    const f16 = new Uint16Array(outC4 * inC4 * 9 * 16);
    const f32ToF16 = ModelFormat.f32ToF16;
    for (let oc4 = 0; oc4 < outC4; oc4 += 1) {
      for (let ic4 = 0; ic4 < inC4; ic4 += 1) {
        const blockBase = (oc4 * inC4 + ic4) * 144;
        for (let k = 0; k < 9; k += 1) {
          for (let icL = 0; icL < 4; icL += 1) {
            const ic = ic4 * 4 + icL;
            const vecBase = blockBase + (k * 4 + icL) * 4;
            if (ic >= inC) continue;
            for (let ocL = 0; ocL < 4; ocL += 1) {
              const oc = oc4 * 4 + ocL;
              if (oc >= outC) continue;
              const val = f32Weight[(oc * inC + ic) * 9 + k];
              f16[vecBase + ocL] = f32ToF16(val);
            }
          }
        }
      }
    }
    return f16;
  }

  function packConvT4x4BlockedF16(f32Weight, inC, outC) {
    const outC4 = Math.ceil(outC / 4);
    const inC4 = Math.ceil(inC / 4);
    const f16 = new Uint16Array(outC4 * inC4 * 16 * 16);
    const f32ToF16 = ModelFormat.f32ToF16;
    for (let oc4 = 0; oc4 < outC4; oc4 += 1) {
      for (let ic4 = 0; ic4 < inC4; ic4 += 1) {
        const blockBase = (oc4 * inC4 + ic4) * 256;
        for (let k = 0; k < 16; k += 1) {
          for (let icL = 0; icL < 4; icL += 1) {
            const ic = ic4 * 4 + icL;
            const vecBase = blockBase + (k * 4 + icL) * 4;
            if (ic >= inC) continue;
            for (let ocL = 0; ocL < 4; ocL += 1) {
              const oc = oc4 * 4 + ocL;
              if (oc >= outC) continue;
              const val = f32Weight[(ic * outC + oc) * 16 + k];
              f16[vecBase + ocL] = f32ToF16(val);
            }
          }
        }
      }
    }
    return f16;
  }

  function packModelWeightsForGpu(parsedModel) {
    const tensors = parsedModel.tensors;
    const f16Chunks = [];
    const f32Chunks = [];
    let f16TotalElems = 0;
    let f32TotalElems = 0;
    const registry = new Map();

    const addWeightF16Blocked = (packedU16) => {
      // Every blocked weight array has length divisible by 4 (each vec4 = 4 f16 values).
      const offsetVec4 = f16TotalElems >> 2;
      f16Chunks.push({ data: packedU16, offsetF16: f16TotalElems });
      f16TotalElems += packedU16.length;
      return offsetVec4;
    };

    const addBiasPadded = (f32Bias) => {
      const outC4 = Math.ceil(f32Bias.length / 4);
      const padded = new Float32Array(outC4 * 4);
      padded.set(f32Bias);
      const offsetVec4 = f32TotalElems >> 2;
      f32Chunks.push({ data: padded, offsetF32: f32TotalElems });
      f32TotalElems += padded.length;
      return offsetVec4;
    };

    const addConvPair = (wName, bName, betaName = null, isConvT = false) => {
      const wEntry = tensors.get(wName);
      if (!wEntry) throw new Error(`Missing model tensor: ${wName}`);
      const bEntry = tensors.get(bName);
      if (!bEntry) throw new Error(`Missing model bias: ${bName}`);

      let wF32 = tensorToF32(wEntry);
      let bF32 = tensorToF32(bEntry);
      if (betaName && !parsedModel.foldedBeta && tensors.has(betaName)) {
        const betaF32 = tensorToF32(tensors.get(betaName));
        const folded = ModelFormat.foldResConvBeta(wF32, bF32, betaF32, wEntry.shape[0]);
        wF32 = folded.weight;
        bF32 = folded.bias;
      }

      const d0 = wEntry.shape[0];
      const d1 = wEntry.shape[1];
      const packedU16 = isConvT
        ? packConvT4x4BlockedF16(wF32, d0, d1)
        : packConv3x3BlockedF16(wF32, d0, d1);

      registry.set(wName, addWeightF16Blocked(packedU16));
      registry.set(bName, addBiasPadded(bF32));
    };

    for (let i = 0; i < 4; i += 1) {
      addConvPair(`ifnet.encode.cnn${i}.weight`, `ifnet.encode.cnn${i}.bias`, null, i === 3);
    }
    for (const b of BLOCK_SPECS) {
      addConvPair(`ifnet.blocks.${b.index}.conv0.0.0.weight`, `ifnet.blocks.${b.index}.conv0.0.0.bias`);
      addConvPair(`ifnet.blocks.${b.index}.conv0.1.0.weight`, `ifnet.blocks.${b.index}.conv0.1.0.bias`);
      for (let r = 0; r < b.resCount; r += 1) {
        addConvPair(
          `ifnet.blocks.${b.index}.convblock.${r}.conv.weight`,
          `ifnet.blocks.${b.index}.convblock.${r}.conv.bias`,
          `ifnet.blocks.${b.index}.convblock.${r}.beta`
        );
      }
      addConvPair(`ifnet.blocks.${b.index}.lastconv.0.weight`, `ifnet.blocks.${b.index}.lastconv.0.bias`, null, true);
    }

    const packedF16 = new Uint16Array(Math.max(4, f16TotalElems));
    for (const chunk of f16Chunks) packedF16.set(chunk.data, chunk.offsetF16);

    const packedBiases = new Float32Array(Math.max(4, f32TotalElems));
    for (const chunk of f32Chunks) packedBiases.set(chunk.data, chunk.offsetF32);

    return {
      weightsU32: new Uint32Array(packedF16.buffer),
      biasesF32: packedBiases,
      registry,
    };
  }

  function align64(n) {
    return Math.max(64, Math.ceil(n / 64) * 64);
  }

  function computeLumaGridAndMad(rgbaBytes, w, h, currGrid, prevGrid, hasPrev) {
    let diffSum = 0;
    let idx = 0;
    for (let gy = 0; gy < LUMA_H; gy += 1) {
      const py = Math.min(h - 1, Math.floor(((gy + 0.5) / LUMA_H) * h));
      const rowBase = py * w;
      for (let gx = 0; gx < LUMA_W; gx += 1) {
        const px = Math.min(w - 1, Math.floor(((gx + 0.5) / LUMA_W) * w));
        const off = (rowBase + px) * 4;
        const luma = (0.299 * rgbaBytes[off] + 0.587 * rgbaBytes[off + 1] + 0.114 * rgbaBytes[off + 2]) / 255;
        if (hasPrev) diffSum += Math.abs(luma - prevGrid[idx]);
        currGrid[idx] = luma;
        idx += 1;
      }
    }
    return hasPrev ? diffSum / (LUMA_W * LUMA_H) : 0;
  }

  function createWebGL2Presenter(canvas, onLost) {
    if (!canvas || typeof canvas.getContext !== 'function') return null;
    let gl = null;
    try {
      gl = canvas.getContext('webgl2', {
        alpha: false,
        antialias: false,
        depth: false,
        stencil: false,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      });
    } catch {
      return null;
    }
    if (!gl) return null;

    const handleContextLost = (ev) => {
      if (ev && typeof ev.preventDefault === 'function') ev.preventDefault();
      if (typeof onLost === 'function') onLost();
    };
    if (typeof canvas.addEventListener === 'function') {
      canvas.addEventListener('webglcontextlost', handleContextLost);
    }

    const compileProgram = (vsSrc, fsSrc) => {
      const vs = gl.createShader(gl.VERTEX_SHADER);
      gl.shaderSource(vs, vsSrc);
      gl.compileShader(vs);
      if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
        const msg = gl.getShaderInfoLog(vs);
        gl.deleteShader(vs);
        throw new Error(`WebGL2 VS error: ${msg}`);
      }
      const fs = gl.createShader(gl.FRAGMENT_SHADER);
      gl.shaderSource(fs, fsSrc);
      gl.compileShader(fs);
      if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
        const msg = gl.getShaderInfoLog(fs);
        gl.deleteShader(vs);
        gl.deleteShader(fs);
        throw new Error(`WebGL2 FS error: ${msg}`);
      }
      const prog = gl.createProgram();
      gl.attachShader(prog, vs);
      gl.attachShader(prog, fs);
      gl.linkProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
        const msg = gl.getProgramInfoLog(prog);
        gl.deleteProgram(prog);
        throw new Error(`WebGL2 link error: ${msg}`);
      }
      return prog;
    };

    const downscaleProg = compileProgram(
      `#version 300 es
      out vec2 vUv;
      void main() {
        vec2 pos[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
        vec2 p = pos[gl_VertexID];
        gl_Position = vec4(p, 0.0, 1.0);
        vUv = vec2(p.x * 0.5 + 0.5, p.y * 0.5 + 0.5);
      }`,
      `#version 300 es
      precision highp float;
      in vec2 vUv;
      out vec4 outColor;
      uniform sampler2D uSrc;
      void main() {
        outColor = vec4(texture(uSrc, clamp(vUv, vec2(0.0), vec2(1.0))).rgb, 1.0);
      }`
    );

    const warpProg = compileProgram(
      `#version 300 es
      out vec2 vUv;
      void main() {
        vec2 pos[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
        vec2 p = pos[gl_VertexID];
        gl_Position = vec4(p, 0.0, 1.0);
        vUv = vec2(p.x * 0.5 + 0.5, 0.5 - p.y * 0.5);
      }`,
      `#version 300 es
      precision highp float;
      in vec2 vUv;
      out vec4 outColor;
      uniform sampler2D uTex0;
      uniform sampler2D uTex1;
      uniform sampler2D uFlow;
      uniform sampler2D uMask;
      uniform int uPassthrough;
      uniform float uTimestep;
      void main() {
        vec2 uv = clamp(vUv, vec2(0.0), vec2(1.0));
        vec3 s0 = texture(uTex0, uv).rgb;
        if (uPassthrough == 1) { outColor = vec4(s0, 1.0); return; }
        vec3 s1 = texture(uTex1, uv).rgb;
        if (uPassthrough == 2) { outColor = vec4(s1, 1.0); return; }
        vec4 fl = texture(uFlow, uv);
        float m = texture(uMask, uv).r;
        vec3 c0 = texture(uTex0, clamp(uv + fl.xy, vec2(0.0), vec2(1.0))).rgb;
        vec3 c1 = texture(uTex1, clamp(uv + fl.zw, vec2(0.0), vec2(1.0))).rgb;
        vec3 warped = clamp(c0 * m + c1 * (1.0 - m), vec3(0.0), vec3(1.0));
        vec3 dStatic = abs(s0 - s1);
        vec3 dWarp = abs(c0 - c1);
        float staticErr = max(dStatic.r, max(dStatic.g, dStatic.b));
        float warpErr = max(dWarp.r, max(dWarp.g, dWarp.b));
        float uiGuard = (1.0 - smoothstep(0.008, 0.025, staticErr)) * smoothstep(0.045, 0.16, warpErr - staticErr * 3.0);
        vec3 unwarped = mix(s0, s1, clamp(uTimestep, 0.0, 1.0));
        outColor = vec4(mix(warped, unwarped, uiGuard), 1.0);
      }`
    );

    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.BLEND);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.pixelStorei(gl.PACK_ALIGNMENT, 1);

    gl.useProgram(downscaleProg);
    gl.uniform1i(gl.getUniformLocation(downscaleProg, 'uSrc'), 0);

    gl.useProgram(warpProg);
    gl.uniform1i(gl.getUniformLocation(warpProg, 'uTex0'), 0);
    gl.uniform1i(gl.getUniformLocation(warpProg, 'uTex1'), 1);
    gl.uniform1i(gl.getUniformLocation(warpProg, 'uFlow'), 2);
    gl.uniform1i(gl.getUniformLocation(warpProg, 'uMask'), 3);
    const uPassthroughLoc = gl.getUniformLocation(warpProg, 'uPassthrough');
    const uTimestepLoc = gl.getUniformLocation(warpProg, 'uTimestep');

    let frameW = 0, frameH = 0;
    let inferW = 0, inferH = 0;
    let flowTexW = 0, flowTexH = 0;
    let slotTex = [null, null, null, null];
    let slotValid = [false, false, false, false];
    let inferTex = null;
    let inferFbo = null;
    let flowTex = null;
    let maskTex = null;
    let downscaleRgba = null;

    const createTex2D = (internalFmt, w, h, fmt, type) => {
      const tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, internalFmt, w, h, 0, fmt, type, null);
      return tex;
    };

    function ensureFrameSize(w, h) {
      if (frameW === w && frameH === h && slotTex[0]) return;
      for (const t of slotTex) if (t) gl.deleteTexture(t);
      slotTex = [0, 1, 2, 3].map(() => createTex2D(gl.RGBA8, w, h, gl.RGBA, gl.UNSIGNED_BYTE));
      slotValid = [false, false, false, false];
      frameW = w;
      frameH = h;
    }

    function ensureInferSize(iw, ih) {
      if (inferW === iw && inferH === ih && inferFbo) return;
      if (inferFbo) gl.deleteFramebuffer(inferFbo);
      if (inferTex) gl.deleteTexture(inferTex);
      inferTex = createTex2D(gl.RGBA8, iw, ih, gl.RGBA, gl.UNSIGNED_BYTE);
      inferFbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, inferFbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, inferTex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      downscaleRgba = new Uint8Array(iw * ih * 4);
      inferW = iw;
      inferH = ih;
    }

    function ensureFlowSize(fw, fh) {
      if (flowTexW === fw && flowTexH === fh && flowTex && maskTex) return;
      if (flowTex) gl.deleteTexture(flowTex);
      if (maskTex) gl.deleteTexture(maskTex);
      flowTex = createTex2D(gl.RGBA16F, fw, fh, gl.RGBA, gl.HALF_FLOAT);
      maskTex = createTex2D(gl.R8, fw, fh, gl.RED, gl.UNSIGNED_BYTE);
      flowTexW = fw;
      flowTexH = fh;
    }

    function downscaleSlotToBytes(slot, iw, ih) {
      ensureInferSize(iw, ih);
      gl.bindFramebuffer(gl.FRAMEBUFFER, inferFbo);
      gl.viewport(0, 0, iw, ih);
      gl.useProgram(downscaleProg);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, slotTex[slot]);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.readPixels(0, 0, iw, ih, gl.RGBA, gl.UNSIGNED_BYTE, downscaleRgba);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return downscaleRgba;
    }

    function ingestVideoToSlot(video, slot, w, h, iw, ih) {
      ensureFrameSize(w, h);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, slotTex[slot]);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
      slotValid[slot] = true;
      return downscaleSlotToBytes(slot, iw, ih);
    }

    function present({ videoW, videoH, mode, t = 0.5, s0, s1, flowW, flowH, flowF16, maskU8 }) {
      if (!slotTex[s0] || !slotTex[s1] || !slotValid[s0] || !slotValid[s1]) return false;
      if (canvas.width !== videoW || canvas.height !== videoH) {
        canvas.width = videoW;
        canvas.height = videoH;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, videoW, videoH);
      gl.useProgram(warpProg);

      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, slotTex[s0]);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, slotTex[s1]);

      if (mode === 0 && flowF16 && maskU8) {
        ensureFlowSize(flowW, flowH);
        gl.activeTexture(gl.TEXTURE2);
        gl.bindTexture(gl.TEXTURE_2D, flowTex);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, flowW, flowH, gl.RGBA, gl.HALF_FLOAT, flowF16);
        gl.activeTexture(gl.TEXTURE3);
        gl.bindTexture(gl.TEXTURE_2D, maskTex);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, flowW, flowH, gl.RED, gl.UNSIGNED_BYTE, maskU8);
      }

      gl.uniform1i(uPassthroughLoc, mode);
      gl.uniform1f(uTimestepLoc, Number.isFinite(t) ? t : 0.5);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      // Match Lossless Scaling [rendering] flush = 1 (ID3D11DeviceContext::Flush) so ANGLE submits
      // D3D11 work immediately and DirectComposition never scans out an incomplete frame.
      gl.flush();
      return true;
    }

    function destroy() {
      if (typeof canvas.removeEventListener === 'function') {
        canvas.removeEventListener('webglcontextlost', handleContextLost);
      }
      for (const t of slotTex) if (t) gl.deleteTexture(t);
      if (inferFbo) gl.deleteFramebuffer(inferFbo);
      if (inferTex) gl.deleteTexture(inferTex);
      if (flowTex) gl.deleteTexture(flowTex);
      if (maskTex) gl.deleteTexture(maskTex);
      gl.deleteVertexArray(vao);
      gl.deleteProgram(downscaleProg);
      gl.deleteProgram(warpProg);
    }

    return {
      ensureFrameSize,
      downscaleSlotToBytes,
      ingestVideoToSlot,
      present,
      destroy,
    };
  }

  async function createEngine({ canvas, btrifeBuffer, flowScale = 0.5 }) {
    if (!isSupported()) throw new Error('WebGPU is not supported in this browser');
    if (!ModelFormat) throw new Error('BiliTubeVfiModelFormat is required');
    const parsedModel = ModelFormat.parseBtrife(btrifeBuffer);
    const gpuData = packModelWeightsForGpu(parsedModel);

    const adapter = await requestPreferredAdapter();
    if (!adapter) throw new Error('Failed to acquire a WebGPU GPUAdapter');
    const useF16 = Boolean(adapter.features && adapter.features.has('shader-f16'));
    const device = await adapter.requestDevice(useF16 ? { requiredFeatures: ['shader-f16'] } : undefined);

    let lost = false;
    let gpuErrorCount = 0;
    let lastGpuError = '';
    device.lost.then(() => { lost = true; });
    device.addEventListener('uncapturederror', (ev) => {
      gpuErrorCount += 1;
      lastGpuError = ev?.error?.message || 'WebGPU uncaptured error';
    });

    const vec4Bytes = useF16 ? 8 : 16;
    const shaders = buildShaders(useF16);

    // Primary display & video ingest path: pure WebGL2 (ANGLE D3D11 on Windows), keeping WebGPU 100%
    // headless (buffers only) so Dawn D3D12 never creates a DXGI SharedImage / IDXGIKeyedMutex swapchain
    // or locks the live <video> D3D11VideoDecoder surface across APIs.
    const glPresenter = createWebGL2Presenter(canvas, () => {
      lost = true;
      gpuErrorCount += 1;
      lastGpuError = 'WebGL2 context lost';
    });

    let canvasFormat = 'rgba8unorm';
    let ctx = null;
    if (!glPresenter) {
      canvasFormat = navigator.gpu.getPreferredCanvasFormat();
      ctx = canvas.getContext('webgpu');
      if (!ctx) throw new Error('Failed to obtain WebGL2 or WebGPU canvas context');
      ctx.configure({ device, format: canvasFormat, alphaMode: 'premultiplied' });
    }

    const linearSampler = device.createSampler({ magFilter: 'linear', minFilter: 'linear', addressModeU: 'clamp-to-edge', addressModeV: 'clamp-to-edge' });

    const weightBuffer = device.createBuffer({
      size: gpuData.weightsU32.byteLength,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(weightBuffer, 0, gpuData.weightsU32);

    const biasBuffer = device.createBuffer({
      size: gpuData.biasesF32.byteLength,
      usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
    });
    device.queue.writeBuffer(biasBuffer, 0, gpuData.biasesF32);

    const madResultBuffer = device.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
    const madStagingBuffers = [
      device.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }),
      device.createBuffer({ size: 16, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST }),
    ];
    let stagingIdx = 0;
    let stagingBusy = [false, false];
    let latestMad = 0;
    let prevLumaGrid = new Float32Array(LUMA_W * LUMA_H);
    let currLumaGrid = new Float32Array(LUMA_W * LUMA_H);
    let hasLumaPrev = false;

    const createComputePipeline = (code, label) => {
      const module = device.createShaderModule({ code, label });
      return device.createComputePipeline({ label, layout: 'auto', compute: { module, entryPoint: 'main' } });
    };

    const unpackRgbaPipeline = createComputePipeline(shaders.WGSL_UNPACK_RGBA8_TO_TENSOR, 'vfi-unpack-rgba8');
    const packFlowMaskPipeline = createComputePipeline(shaders.WGSL_PACK_FLOW_MASK, 'vfi-pack-flow-mask');
    const ingestPipeline = glPresenter ? null : createComputePipeline(shaders.WGSL_INGEST_WITH_SAMPLER, 'vfi-ingest');
    const lumaMadPipeline = glPresenter ? null : createComputePipeline(shaders.WGSL_LUMA_MAD, 'vfi-luma-mad');
    const imgToTensorPipeline = glPresenter ? null : createComputePipeline(shaders.WGSL_IMG_TO_TENSOR, 'vfi-img-to-tensor');
    const convS1Pipeline = createComputePipeline(shaders.WGSL_CONV2D_3X3_S1, 'vfi-conv2d-s1');
    const convS2Pipeline = createComputePipeline(shaders.WGSL_CONV2D_3X3_S2, 'vfi-conv2d-s2');
    const convTPipeline = createComputePipeline(shaders.WGSL_CONV_TRANSPOSE_4X4_S2, 'vfi-convt-4x4');
    const d2sResizePipeline = createComputePipeline(shaders.WGSL_DEPTH_TO_SPACE_RESIZE, 'vfi-d2s-resize');
    const prepBlock0Pipeline = createComputePipeline(shaders.WGSL_PREPARE_BLOCK0, 'vfi-prep-b0');
    const prepBlockNPipeline = createComputePipeline(shaders.WGSL_PREPARE_BLOCK_N, 'vfi-prep-bn');

    let renderPipeline = null;
    let blitPipeline = null;
    if (!glPresenter) {
      const renderModule = device.createShaderModule({ code: shaders.WGSL_RENDER, label: 'vfi-render' });
      renderPipeline = device.createRenderPipeline({
        label: 'vfi-render-pipeline',
        layout: 'auto',
        vertex: { module: renderModule, entryPoint: 'vsMain' },
        fragment: { module: renderModule, entryPoint: 'fsMain', targets: [{ format: 'rgba8unorm' }] },
        primitive: { topology: 'triangle-list' },
      });
      const blitModule = device.createShaderModule({ code: shaders.WGSL_BLIT, label: 'vfi-blit' });
      blitPipeline = device.createRenderPipeline({
        label: 'vfi-blit-pipeline',
        layout: 'auto',
        vertex: { module: blitModule, entryPoint: 'vsMain' },
        fragment: { module: blitModule, entryPoint: 'fsMain', targets: [{ format: canvasFormat }] },
        primitive: { topology: 'triangle-list' },
      });
    }

    const dummyResBuffer = device.createBuffer({ size: 16, usage: GPUBufferUsage.STORAGE });

    const SLOT_COUNT = 4;
    const SLOTS = [0, 1, 2, 3];
    let framePool = null;
    let pool = null;
    let currentFlowScale = flowScale;
    let slotTextures = [null, null, null, null];
    let rgbaUploadBuffers = [null, null, null, null];
    let headFeatBuffers = [null, null, null, null];
    let imgTensorBuffers = [null, null, null, null];
    let currSlot = 0;
    let prevSlot = 1;
    let inFlightS0 = -1;
    let inFlightS1 = -1;
    let pendingNextSlot = -1;
    let pendingSceneCut = false;
    let validFrames = 0;
    let sceneCut = false;
    let pairId = 0;
    let inFlight = false;
    let hasOutput = false;
    let readyOutSlot = -1;
    let readyFrame = null;
    let outputVersion = 0;
    let lastPresentedOutVer = -1;
    let lastGpuMs = 0;
    let outputEpoch = 0;
    let destroyed = false;

    function createStaticUniform(typedArray, allocated) {
      const size = Math.max(16, Math.ceil(typedArray.byteLength / 16) * 16);
      const buf = device.createBuffer({ size, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(buf, 0, typedArray);
      allocated.push(buf);
      return buf;
    }

    function createConvStep(srcBuf, resBuf, dstBuf, inC4, outC4, inH, inW, outH, outW, stride, flags, wName, bName, allocated) {
      const pipeline = stride === 2 ? convS2Pipeline : convS1Pipeline;
      const u = new Uint32Array([
        inC4, outC4, inH, inW, outH, outW, flags,
        gpuData.registry.get(wName), gpuData.registry.get(bName), 0, 0, 0,
      ]);
      const uBuf = createStaticUniform(u, allocated);
      const entries = [
        { binding: 0, resource: { buffer: srcBuf } },
        { binding: 2, resource: { buffer: weightBuffer } },
        { binding: 3, resource: { buffer: biasBuffer } },
        { binding: 4, resource: { buffer: dstBuf } },
        { binding: 5, resource: { buffer: uBuf } },
      ];
      if (stride !== 2) {
        entries.push({ binding: 1, resource: { buffer: resBuf || dummyResBuffer } });
      }
      const bindGroup = device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries,
      });
      return {
        pipeline,
        bindGroup,
        wgX: Math.ceil(outW / 8),
        wgY: Math.ceil(outH / 8),
        wgZ: Math.ceil(outC4 / 2),
      };
    }

    function createConvTStep(srcBuf, dstBuf, inC4, outC4, inH, inW, outH, outW, wName, bName, allocated) {
      const u = new Uint32Array([
        inC4, outC4, inH, inW, outH, outW,
        gpuData.registry.get(wName), gpuData.registry.get(bName),
      ]);
      const uBuf = createStaticUniform(u, allocated);
      const bindGroup = device.createBindGroup({
        layout: convTPipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: { buffer: srcBuf } },
          { binding: 1, resource: { buffer: weightBuffer } },
          { binding: 2, resource: { buffer: biasBuffer } },
          { binding: 3, resource: { buffer: dstBuf } },
          { binding: 4, resource: { buffer: uBuf } },
        ],
      });
      return {
        pipeline: convTPipeline,
        bindGroup,
        wgX: Math.ceil(outW / 8),
        wgY: Math.ceil(outH / 8),
        wgZ: outC4,
      };
    }

    function releaseInferPool() {
      if (pool) {
        for (const buf of pool.buffers) buf.destroy();
        for (const buf of rgbaUploadBuffers) if (buf) buf.destroy();
        for (const buf of headFeatBuffers) if (buf) buf.destroy();
        for (const buf of imgTensorBuffers) if (buf) buf.destroy();
        if (pool.flowStagingBuf) {
          try { pool.flowStagingBuf.destroy(); } catch {}
        }
      }
      pool = null;
      rgbaUploadBuffers = [null, null, null, null];
      headFeatBuffers = [null, null, null, null];
      imgTensorBuffers = [null, null, null, null];
    }

    function releasePool() {
      outputEpoch += 1;
      hasOutput = false;
      readyOutSlot = -1;
      readyFrame = null;
      lastPresentedOutVer = -1;
      pendingNextSlot = -1;
      pendingSceneCut = false;
      hasLumaPrev = false;
      releaseInferPool();
      if (framePool) {
        for (const tex of slotTextures) if (tex) tex.destroy();
        if (framePool.outputTextures) {
          for (const outTex of framePool.outputTextures) if (outTex) outTex.destroy();
        }
      }
      framePool = null;
      slotTextures = [null, null, null, null];
      validFrames = 0;
      sceneCut = false;
    }

    function dispatchStep(pass, step) {
      pass.setPipeline(step.pipeline);
      pass.setBindGroup(0, step.bindGroup);
      pass.dispatchWorkgroups(step.wgX, step.wgY, step.wgZ);
    }

    function encodeHeadForSlot(encoder, slot) {
      const head = pool.headStepsBySlot[slot];
      const pass = encoder.beginComputePass();
      dispatchStep(pass, head.imgStep);
      for (const step of head.steps) dispatchStep(pass, step);
      pass.end();
    }

    function pickNextSlot() {
      if (validFrames === 0) return 0;
      if (validFrames === 1) return 1;
      const busyA = inFlight ? inFlightS0 : -1;
      const busyB = inFlight ? inFlightS1 : -1;
      const readyA = readyFrame ? readyFrame.s0 : -1;
      for (let s = 0; s < SLOT_COUNT; s += 1) {
        if (s !== currSlot && s !== prevSlot && s !== busyA && s !== busyB && s !== readyA) {
          return s;
        }
      }
      for (let s = 0; s < SLOT_COUNT; s += 1) {
        if (s !== currSlot && s !== prevSlot && s !== busyA && s !== busyB) {
          return s;
        }
      }
      return (currSlot + 1) & 3;
    }

    function ensurePool(videoW, videoH, nextScale) {
      const inferW = align64(videoW * nextScale);
      const inferH = align64(videoH * nextScale);
      const sameFrameSize = Boolean(framePool && framePool.videoW === videoW && framePool.videoH === videoH);
      if (sameFrameSize && pool && pool.inferW === inferW && pool.inferH === inferH) {
        return true;
      }
      if (inFlight && (framePool || pool)) {
        return false;
      }

      if (!sameFrameSize) {
        releasePool();
        if (glPresenter) {
          glPresenter.ensureFrameSize(videoW, videoH);
          framePool = { videoW, videoH };
        } else {
          if (canvas.width !== videoW || canvas.height !== videoH) {
            canvas.width = videoW;
            canvas.height = videoH;
            ctx.configure({ device, format: canvasFormat, alphaMode: 'premultiplied' });
          }
          for (let i = 0; i < SLOT_COUNT; i += 1) {
            slotTextures[i] = device.createTexture({
              size: [videoW, videoH, 1],
              format: 'rgba8unorm',
              usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.STORAGE_BINDING,
            });
          }
          const outputTextures = [0, 1].map(() => device.createTexture({
            size: [videoW, videoH, 1],
            format: 'rgba8unorm',
            usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.TEXTURE_BINDING,
          }));
          const outputViews = outputTextures.map(t => t.createView());
          const blitBindGroups = outputViews.map(view => device.createBindGroup({
            layout: blitPipeline.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: view },
              { binding: 1, resource: linearSampler },
            ],
          }));
          const madBindGroups = SLOTS.map(ns => SLOTS.map(cs => (
            ns === cs ? null : device.createBindGroup({
              layout: lumaMadPipeline.getBindGroupLayout(0),
              entries: [
                { binding: 0, resource: slotTextures[ns].createView() },
                { binding: 1, resource: slotTextures[cs].createView() },
                { binding: 2, resource: { buffer: madResultBuffer } },
              ],
            })
          )));
          framePool = {
            videoW,
            videoH,
            outputTextures,
            outputViews,
            blitBindGroups,
            madBindGroups,
          };
        }
        currSlot = 0;
        prevSlot = 1;
      } else {
        releaseInferPool();
      }

      const allocated = [];
      const makeVec4Buf = (vec4Count, extraUsage = 0) => {
        const buf = device.createBuffer({
          size: Math.max(16, vec4Count * vec4Bytes),
          usage: GPUBufferUsage.STORAGE | extraUsage,
        });
        allocated.push(buf);
        return buf;
      };
      const makeF32Buf = (elems, extraUsage = 0) => {
        const buf = device.createBuffer({
          size: Math.max(16, elems * 4),
          usage: GPUBufferUsage.STORAGE | extraUsage,
        });
        allocated.push(buf);
        return buf;
      };

      const hwInfer = inferH * inferW;
      for (let i = 0; i < SLOT_COUNT; i += 1) {
        if (glPresenter) {
          rgbaUploadBuffers[i] = device.createBuffer({
            size: Math.max(16, hwInfer * 4),
            usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST,
          });
        }
        headFeatBuffers[i] = device.createBuffer({ size: Math.max(16, hwInfer * vec4Bytes), usage: GPUBufferUsage.STORAGE });
        imgTensorBuffers[i] = device.createBuffer({ size: Math.max(16, hwInfer * vec4Bytes), usage: GPUBufferUsage.STORAGE });
      }

      const headMidH = inferH >> 1;
      const headMidW = inferW >> 1;
      const headScratchA = makeVec4Buf(4 * headMidH * headMidW);
      const headScratchB = makeVec4Buf(4 * headMidH * headMidW);

      const flowBuf = makeF32Buf(4 * hwInfer, GPUBufferUsage.COPY_DST);
      const maskBuf = makeF32Buf(hwInfer);
      const featBuf = makeVec4Buf(2 * hwInfer);

      const unpackUniform = glPresenter
        ? createStaticUniform(new Uint32Array([hwInfer, 0, 0, 0]), allocated)
        : null;
      const imgToTensorUniform = glPresenter
        ? null
        : createStaticUniform(new Uint32Array([inferW, inferH, 0, 0]), allocated);

      const headStepsBySlot = SLOTS.map(slot => {
        const imgStep = glPresenter
          ? {
            pipeline: unpackRgbaPipeline,
            bindGroup: device.createBindGroup({
              layout: unpackRgbaPipeline.getBindGroupLayout(0),
              entries: [
                { binding: 0, resource: { buffer: rgbaUploadBuffers[slot] } },
                { binding: 1, resource: { buffer: imgTensorBuffers[slot] } },
                { binding: 2, resource: { buffer: unpackUniform } },
              ],
            }),
            wgX: Math.ceil(hwInfer / 64),
            wgY: 1,
            wgZ: 1,
          }
          : {
            pipeline: imgToTensorPipeline,
            bindGroup: device.createBindGroup({
              layout: imgToTensorPipeline.getBindGroupLayout(0),
              entries: [
                { binding: 0, resource: slotTextures[slot].createView() },
                { binding: 1, resource: { buffer: imgTensorBuffers[slot] } },
                { binding: 2, resource: { buffer: imgToTensorUniform } },
              ],
            }),
            wgX: Math.ceil(inferW / 8),
            wgY: Math.ceil(inferH / 8),
            wgZ: 1,
          };
        const steps = [
          createConvStep(imgTensorBuffers[slot], null, headScratchA, 1, 4, inferH, inferW, headMidH, headMidW, 2, 1, 'ifnet.encode.cnn0.weight', 'ifnet.encode.cnn0.bias', allocated),
          createConvStep(headScratchA, null, headScratchB, 4, 4, headMidH, headMidW, headMidH, headMidW, 1, 1, 'ifnet.encode.cnn1.weight', 'ifnet.encode.cnn1.bias', allocated),
          createConvStep(headScratchB, null, headScratchA, 4, 4, headMidH, headMidW, headMidH, headMidW, 1, 1, 'ifnet.encode.cnn2.weight', 'ifnet.encode.cnn2.bias', allocated),
          createConvTStep(headScratchA, headFeatBuffers[slot], 4, 1, headMidH, headMidW, inferH, inferW, 'ifnet.encode.cnn3.weight', 'ifnet.encode.cnn3.bias', allocated),
        ];
        return { imgStep, steps };
      });

      const prepUniforms = BLOCK_SPECS.map(() => {
        const buf = device.createBuffer({ size: 32, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        allocated.push(buf);
        return buf;
      });

      const blockScratch = BLOCK_SPECS.map(b => {
        const bh = inferH / b.scale;
        const bw = inferW / b.scale;
        const innerH = bh >> 2;
        const innerW = bw >> 2;
        const halfH = bh >> 1;
        const halfW = bw >> 1;
        const inC4 = Math.ceil(b.inC / 4);
        const midC4 = b.midC >> 2;
        const outC4 = b.outC >> 2;

        const prep = makeVec4Buf(inC4 * bh * bw);
        const mid0 = makeVec4Buf(midC4 * halfH * halfW);
        const ping = makeVec4Buf(outC4 * innerH * innerW);
        const pong = makeVec4Buf(outC4 * innerH * innerW);
        const raw52 = makeVec4Buf(13 * halfH * halfW);

        const convSteps = [
          createConvStep(prep, null, mid0, inC4, midC4, bh, bw, halfH, halfW, 2, 1, `ifnet.blocks.${b.index}.conv0.0.0.weight`, `ifnet.blocks.${b.index}.conv0.0.0.bias`, allocated),
          createConvStep(mid0, null, ping, midC4, outC4, halfH, halfW, innerH, innerW, 2, 1, `ifnet.blocks.${b.index}.conv0.1.0.weight`, `ifnet.blocks.${b.index}.conv0.1.0.bias`, allocated),
        ];
        let curIn = ping;
        let curOut = pong;
        for (let r = 0; r < b.resCount; r += 1) {
          convSteps.push(createConvStep(
            curIn, curIn, curOut, outC4, outC4, innerH, innerW, innerH, innerW, 1, 3,
            `ifnet.blocks.${b.index}.convblock.${r}.conv.weight`,
            `ifnet.blocks.${b.index}.convblock.${r}.conv.bias`,
            allocated
          ));
          const tmp = curIn; curIn = curOut; curOut = tmp;
        }
        convSteps.push(createConvTStep(
          curIn, raw52, outC4, 13, innerH, innerW, halfH, halfW,
          `ifnet.blocks.${b.index}.lastconv.0.weight`,
          `ifnet.blocks.${b.index}.lastconv.0.bias`,
          allocated
        ));

        const ud = new ArrayBuffer(32);
        new Uint32Array(ud, 0, 6).set([halfH, halfW, bh, bw, inferH, inferW]);
        new Float32Array(ud, 24, 1).set([b.scale]);
        const d2sUniform = createStaticUniform(new Uint32Array(ud), allocated);
        const d2sBindGroup = device.createBindGroup({
          layout: d2sResizePipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: raw52 } },
            { binding: 1, resource: { buffer: flowBuf } },
            { binding: 2, resource: { buffer: maskBuf } },
            { binding: 3, resource: { buffer: featBuf } },
            { binding: 4, resource: { buffer: d2sUniform } },
          ],
        });

        const prepBindGroups = SLOTS.map(pSlot => SLOTS.map(cSlot => {
          if (b.index === 0) {
            return device.createBindGroup({
              layout: prepBlock0Pipeline.getBindGroupLayout(0),
              entries: [
                { binding: 0, resource: { buffer: imgTensorBuffers[pSlot] } },
                { binding: 1, resource: { buffer: imgTensorBuffers[cSlot] } },
                { binding: 2, resource: { buffer: headFeatBuffers[pSlot] } },
                { binding: 3, resource: { buffer: headFeatBuffers[cSlot] } },
                { binding: 4, resource: { buffer: prep } },
                { binding: 5, resource: { buffer: prepUniforms[0] } },
              ],
            });
          }
          return device.createBindGroup({
            layout: prepBlockNPipeline.getBindGroupLayout(0),
            entries: [
              { binding: 0, resource: { buffer: imgTensorBuffers[pSlot] } },
              { binding: 1, resource: { buffer: imgTensorBuffers[cSlot] } },
              { binding: 2, resource: { buffer: headFeatBuffers[pSlot] } },
              { binding: 3, resource: { buffer: headFeatBuffers[cSlot] } },
              { binding: 4, resource: { buffer: flowBuf } },
              { binding: 5, resource: { buffer: maskBuf } },
              { binding: 6, resource: { buffer: featBuf } },
              { binding: 7, resource: { buffer: prep } },
              { binding: 8, resource: { buffer: prepUniforms[b.index] } },
            ],
          });
        }));

        return {
          bh, bw,
          convSteps,
          d2sStep: { pipeline: d2sResizePipeline, bindGroup: d2sBindGroup, wgX: Math.ceil(inferW / 8), wgY: Math.ceil(inferH / 8), wgZ: 1 },
          prepBindGroups,
          prepPipeline: b.index === 0 ? prepBlock0Pipeline : prepBlockNPipeline,
        };
      });

      let packedFlowMaskBuf = null;
      let flowStagingBuf = null;
      let packStep = null;
      let cpuFlowF16 = null;
      let cpuMaskU8 = null;
      let renderUniformBuf = null;
      let renderBindGroups = null;

      if (glPresenter) {
        const packedByteSize = hwInfer * 8 + hwInfer;
        packedFlowMaskBuf = device.createBuffer({
          size: packedByteSize,
          usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC,
        });
        allocated.push(packedFlowMaskBuf);
        flowStagingBuf = device.createBuffer({
          size: packedByteSize,
          usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST,
        });
        cpuFlowF16 = new Uint16Array(hwInfer * 4);
        cpuMaskU8 = new Uint8Array(hwInfer);
        const packUniform = createStaticUniform(new Uint32Array([inferW, inferH, 0, 0]), allocated);
        const packBg = device.createBindGroup({
          layout: packFlowMaskPipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: { buffer: flowBuf } },
            { binding: 1, resource: { buffer: maskBuf } },
            { binding: 2, resource: { buffer: packedFlowMaskBuf } },
            { binding: 3, resource: { buffer: packUniform } },
          ],
        });
        packStep = {
          pipeline: packFlowMaskPipeline,
          bindGroup: packBg,
          wgX: Math.ceil(hwInfer / 256),
          wgY: 1,
          wgZ: 1,
          packedByteSize,
        };
      } else {
        renderUniformBuf = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
        allocated.push(renderUniformBuf);
        renderBindGroups = SLOTS.map(s0 => SLOTS.map(s1 => device.createBindGroup({
          layout: renderPipeline.getBindGroupLayout(0),
          entries: [
            { binding: 0, resource: slotTextures[s0].createView() },
            { binding: 1, resource: slotTextures[s1].createView() },
            { binding: 2, resource: linearSampler },
            { binding: 3, resource: { buffer: flowBuf } },
            { binding: 4, resource: { buffer: maskBuf } },
            { binding: 5, resource: { buffer: renderUniformBuf } },
          ],
        })));
      }

      pool = {
        videoW, videoH, inferW, inferH,
        blockScratch,
        flowBuf,
        packedFlowMaskBuf,
        flowStagingBuf,
        packStep,
        cpuFlowF16,
        cpuMaskU8,
        madBindGroups: framePool.madBindGroups || null,
        headStepsBySlot,
        prepUniforms,
        renderUniformBuf,
        renderBindGroups,
        buffers: allocated,
      };

      if (sameFrameSize && validFrames > 0) {
        const reheadEnc = device.createCommandEncoder();
        const activeSlots = validFrames >= 2 && prevSlot !== currSlot ? [currSlot, prevSlot] : [currSlot];
        for (const s of activeSlots) {
          if (glPresenter) {
            const bytes = glPresenter.downscaleSlotToBytes(s, inferW, inferH);
            device.queue.writeBuffer(rgbaUploadBuffers[s], 0, bytes);
          }
          encodeHeadForSlot(reheadEnc, s);
        }
        device.queue.submit([reheadEnc.finish()]);
      }
      return true;
    }

    function scheduleMadReadback(encoder) {
      const idx = stagingIdx;
      if (stagingBusy[idx]) return -1;
      const staging = madStagingBuffers[idx];
      encoder.copyBufferToBuffer(madResultBuffer, 0, staging, 0, 16);
      stagingBusy[idx] = true;
      stagingIdx = 1 - idx;
      return idx;
    }

    function finalizeMadReadback(idx) {
      if (idx < 0) return;
      const staging = madStagingBuffers[idx];
      staging.mapAsync(GPUMapMode.READ).then(() => {
        if (!destroyed && !lost) {
          const val = new Float32Array(staging.getMappedRange())[0];
          if (Number.isFinite(val)) latestMad = val;
        }
        staging.unmap();
        stagingBusy[idx] = false;
      }).catch(() => {
        stagingBusy[idx] = false;
      });
    }

    function queueRealPairEndpointFrame() {
      if (!glPresenter || !framePool || validFrames === 0) return;
      const mode = (validFrames < 2 || sceneCut) ? 2 : 1;
      const s0 = validFrames < 2 ? currSlot : prevSlot;
      const s1 = currSlot;
      readyFrame = {
        videoW: framePool.videoW,
        videoH: framePool.videoH,
        mode,
        pairId,
        t: mode === 2 ? 1 : 0,
        s0,
        s1,
        flowW: 0,
        flowH: 0,
        flowF16: null,
        maskU8: null,
      };
      hasOutput = true;
      outputVersion += 1;
    }

    function pushVideoFrame(video, { animeMode = false, flowScale: requestedScale } = {}) {
      if (destroyed || lost) return { ingested: false, duplicate: false, sceneCut: false, mad: latestMad };
      const videoW = video.videoWidth;
      const videoH = video.videoHeight;
      if (!videoW || !videoH) return { ingested: false, duplicate: false, sceneCut: false, mad: latestMad };

      if (typeof requestedScale === 'number' && requestedScale > 0) currentFlowScale = requestedScale;
      if (!ensurePool(videoW, videoH, currentFlowScale)) {
        return { ingested: false, duplicate: false, sceneCut: false, mad: latestMad };
      }

      const nextSlot = pickNextSlot();

      if (glPresenter) {
        const rgbaBytes = glPresenter.ingestVideoToSlot(video, nextSlot, videoW, videoH, pool.inferW, pool.inferH);
        latestMad = computeLumaGridAndMad(rgbaBytes, pool.inferW, pool.inferH, currLumaGrid, prevLumaGrid, hasLumaPrev);
        const isDuplicate = animeMode && validFrames >= 2 && latestMad < ANIME_DUP_THRESHOLD;
        if (!isDuplicate) {
          const tmpGrid = prevLumaGrid;
          prevLumaGrid = currLumaGrid;
          currLumaGrid = tmpGrid;
          hasLumaPrev = true;

          device.queue.writeBuffer(rgbaUploadBuffers[nextSlot], 0, rgbaBytes);
          const encoder = device.createCommandEncoder();
          encodeHeadForSlot(encoder, nextSlot);
          device.queue.submit([encoder.finish()]);

          if (inFlight && validFrames >= 2) {
            pendingNextSlot = nextSlot;
            pendingSceneCut = latestMad > SCENE_CUT_THRESHOLD;
          } else {
            pendingNextSlot = -1;
            prevSlot = currSlot;
            currSlot = nextSlot;
            validFrames += 1;
            pairId += 1;
            sceneCut = validFrames >= 2 && latestMad > SCENE_CUT_THRESHOLD;
            queueRealPairEndpointFrame();
          }
        }
        return { ingested: true, duplicate: isDuplicate, sceneCut, mad: latestMad };
      }

      const extTex = device.importExternalTexture({ source: video });
      const encoder = device.createCommandEncoder();

      const ingestPass = encoder.beginComputePass();
      ingestPass.setPipeline(ingestPipeline);
      ingestPass.setBindGroup(0, device.createBindGroup({
        layout: ingestPipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: extTex },
          { binding: 1, resource: linearSampler },
          { binding: 2, resource: slotTextures[nextSlot].createView() },
        ],
      }));
      ingestPass.dispatchWorkgroups(Math.ceil(videoW / 8), Math.ceil(videoH / 8), 1);
      ingestPass.end();

      let pendingMadIdx = -1;
      if (validFrames > 0) {
        const madBg = pool.madBindGroups[nextSlot][currSlot];
        if (madBg) {
          const madPass = encoder.beginComputePass();
          madPass.setPipeline(lumaMadPipeline);
          madPass.setBindGroup(0, madBg);
          madPass.dispatchWorkgroups(1, 1, 1);
          madPass.end();
          pendingMadIdx = scheduleMadReadback(encoder);
        }
      }

      const isDuplicate = animeMode && validFrames >= 2 && latestMad < ANIME_DUP_THRESHOLD;
      if (!isDuplicate) {
        encodeHeadForSlot(encoder, nextSlot);
        if (inFlight && validFrames >= 2) {
          pendingNextSlot = nextSlot;
          pendingSceneCut = latestMad > SCENE_CUT_THRESHOLD;
        } else {
          pendingNextSlot = -1;
          prevSlot = currSlot;
          currSlot = nextSlot;
          validFrames += 1;
          pairId += 1;
          sceneCut = validFrames >= 2 && latestMad > SCENE_CUT_THRESHOLD;
        }
      }

      device.queue.submit([encoder.finish()]);
      finalizeMadReadback(pendingMadIdx);
      return { ingested: true, duplicate: isDuplicate, sceneCut, mad: latestMad };
    }

    function runIFNet(timestep, s0, s1) {
      const { inferW, inferH, blockScratch, flowBuf, prepUniforms, packStep } = pool;
      const encoder = device.createCommandEncoder();
      encoder.clearBuffer(flowBuf);

      const computePass = encoder.beginComputePass();
      for (const b of BLOCK_SPECS) {
        const s = blockScratch[b.index];
        const ub = new ArrayBuffer(32);
        new Uint32Array(ub, 0, 4).set([inferW, inferH, s.bw, s.bh]);
        if (b.index === 0) {
          new Float32Array(ub, 16, 1).set([timestep]);
        } else {
          new Float32Array(ub, 16, 2).set([timestep, 1 / b.scale]);
        }
        device.queue.writeBuffer(prepUniforms[b.index], 0, ub);

        computePass.setPipeline(s.prepPipeline);
        computePass.setBindGroup(0, s.prepBindGroups[s0][s1]);
        computePass.dispatchWorkgroups(Math.ceil(s.bw / 8), Math.ceil(s.bh / 8), 1);

        for (const step of s.convSteps) dispatchStep(computePass, step);
        dispatchStep(computePass, s.d2sStep);
      }
      if (packStep) {
        dispatchStep(computePass, packStep);
      }
      computePass.end();
      return encoder;
    }

    function promotePendingSlot() {
      if (pendingNextSlot !== -1 && pool) {
        prevSlot = currSlot;
        currSlot = pendingNextSlot;
        pendingNextSlot = -1;
        validFrames += 1;
        pairId += 1;
        sceneCut = pendingSceneCut;
        queueRealPairEndpointFrame();
      }
    }

    function renderInterpolated(timestep) {
      if (destroyed || lost || !pool || !framePool || validFrames === 0 || inFlight) return false;
      const t = Math.max(0, Math.min(1, Number(timestep) || 0));
      let passthroughMode = 0;
      if (validFrames < 2 || sceneCut || t >= 0.95) passthroughMode = 2;
      else if (t <= 0.05) passthroughMode = 1;

      const epoch = outputEpoch;
      const errBefore = gpuErrorCount;
      const targetPairId = pairId;
      const s0 = validFrames < 2 ? currSlot : prevSlot;
      const s1 = currSlot;

      if (glPresenter) {
        if (passthroughMode !== 0) {
          const sameFrame = Boolean(
            readyFrame &&
            readyFrame.pairId === targetPairId &&
            readyFrame.mode === passthroughMode &&
            readyFrame.s0 === s0 &&
            readyFrame.s1 === s1
          );
          if (!sameFrame) {
            readyFrame = {
              videoW: framePool.videoW,
              videoH: framePool.videoH,
              mode: passthroughMode,
              pairId: targetPairId,
              t: passthroughMode === 2 ? 1 : 0,
              s0,
              s1,
              flowW: 0,
              flowH: 0,
              flowF16: null,
              maskU8: null,
            };
            hasOutput = true;
            outputVersion += 1;
          }
          promotePendingSlot();
          return true;
        }

        const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const activePool = pool;
        const { inferW, inferH, packedFlowMaskBuf, flowStagingBuf, packStep, cpuFlowF16, cpuMaskU8 } = activePool;
        const hwInfer = inferW * inferH;
        inFlight = true;
        inFlightS0 = s0;
        inFlightS1 = s1;

        const encoder = runIFNet(t, s0, s1);
        encoder.copyBufferToBuffer(packedFlowMaskBuf, 0, flowStagingBuf, 0, packStep.packedByteSize);
        device.queue.submit([encoder.finish()]);

        flowStagingBuf.mapAsync(GPUMapMode.READ).then(() => {
          inFlight = false;
          inFlightS0 = -1;
          inFlightS1 = -1;
          if (destroyed || lost || pool !== activePool) {
            try { flowStagingBuf.unmap(); } catch {}
            return;
          }
          const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
          lastGpuMs = Math.max(0, endMs - startMs);
          if (epoch === outputEpoch && gpuErrorCount === errBefore && framePool && pairId === targetPairId && pendingNextSlot === -1) {
            const mapped = flowStagingBuf.getMappedRange();
            cpuFlowF16.set(new Uint16Array(mapped, 0, hwInfer * 4));
            cpuMaskU8.set(new Uint8Array(mapped, hwInfer * 8, hwInfer));
            readyFrame = {
              videoW: framePool.videoW,
              videoH: framePool.videoH,
              mode: 0,
              pairId: targetPairId,
              t,
              s0,
              s1,
              flowW: inferW,
              flowH: inferH,
              flowF16: cpuFlowF16,
              maskU8: cpuMaskU8,
            };
            hasOutput = true;
            outputVersion += 1;
          }
          flowStagingBuf.unmap();
          promotePendingSlot();
        }, () => {
          inFlight = false;
          inFlightS0 = -1;
          inFlightS1 = -1;
          promotePendingSlot();
        });
        return true;
      }

      const writeSlot = readyOutSlot === 0 ? 1 : 0;
      const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
      inFlight = true;
      inFlightS0 = s0;
      inFlightS1 = s1;

      const encoder = passthroughMode === 0 ? runIFNet(t, s0, s1) : device.createCommandEncoder();

      const ur = new Uint32Array([pool.inferW, pool.inferH, passthroughMode, 0]);
      device.queue.writeBuffer(pool.renderUniformBuf, 0, ur);

      const renderPass = encoder.beginRenderPass({
        colorAttachments: [{
          view: framePool.outputViews[writeSlot],
          clearValue: { r: 0, g: 0, b: 0, a: 0 },
          loadOp: 'clear',
          storeOp: 'store',
        }],
      });
      renderPass.setPipeline(renderPipeline);
      renderPass.setBindGroup(0, pool.renderBindGroups[s0][s1]);
      renderPass.draw(3);
      renderPass.end();
      device.queue.submit([encoder.finish()]);

      device.queue.onSubmittedWorkDone().then(() => {
        inFlight = false;
        inFlightS0 = -1;
        inFlightS1 = -1;
        if (destroyed || lost) return;
        const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (passthroughMode === 0) {
          lastGpuMs = Math.max(0, endMs - startMs);
        }
        if (epoch === outputEpoch && gpuErrorCount === errBefore && framePool) {
          readyOutSlot = writeSlot;
          hasOutput = true;
          outputVersion += 1;
        }
        promotePendingSlot();
      }, () => {
        inFlight = false;
        inFlightS0 = -1;
        inFlightS1 = -1;
      });
      return true;
    }

    function presentToCanvas() {
      if (destroyed || lost || !framePool || !hasOutput) return false;
      if (glPresenter) {
        if (!readyFrame) return false;
        const ok = glPresenter.present(readyFrame);
        if (ok) lastPresentedOutVer = outputVersion;
        return ok;
      }
      if (readyOutSlot < 0) return false;
      const { videoW, videoH, blitBindGroups } = framePool;
      if (canvas.width !== videoW || canvas.height !== videoH) {
        canvas.width = videoW;
        canvas.height = videoH;
        ctx.configure({ device, format: canvasFormat, alphaMode: 'premultiplied' });
      }
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginRenderPass({
        colorAttachments: [{
          view: ctx.getCurrentTexture().createView(),
          clearValue: { r: 0, g: 0, b: 0, a: 0 },
          loadOp: 'clear',
          storeOp: 'store',
        }],
      });
      pass.setPipeline(blitPipeline);
      pass.setBindGroup(0, blitBindGroups[readyOutSlot]);
      pass.draw(3);
      pass.end();
      device.queue.submit([encoder.finish()]);
      lastPresentedOutVer = outputVersion;
      return true;
    }

    function renderFrame(timestep) {
      let presented = false;
      if (hasOutput && outputVersion !== lastPresentedOutVer) {
        presented = presentToCanvas();
      }
      const rendered = renderInterpolated(timestep);
      if (!presented && hasOutput && outputVersion !== lastPresentedOutVer) {
        presented = presentToCanvas();
      }
      return rendered || presented;
    }

    function setFlowScale(nextScale) {
      if (typeof nextScale === 'number' && nextScale > 0 && nextScale <= 1.0) {
        currentFlowScale = nextScale;
      }
    }

    function resetPair() {
      outputEpoch += 1;
      validFrames = 0;
      sceneCut = false;
      latestMad = 0;
      hasLumaPrev = false;
      hasOutput = false;
      readyOutSlot = -1;
      readyFrame = null;
      lastPresentedOutVer = -1;
      pendingNextSlot = -1;
      pendingSceneCut = false;
      pairId += 1;
    }

    function destroy() {
      if (destroyed) return;
      destroyed = true;
      releasePool();
      weightBuffer.destroy();
      biasBuffer.destroy();
      madResultBuffer.destroy();
      dummyResBuffer.destroy();
      for (const b of madStagingBuffers) b.destroy();
      if (glPresenter) {
        try { glPresenter.destroy(); } catch {}
      }
      if (ctx) {
        try { ctx.unconfigure(); } catch {}
      }
      try { device.destroy(); } catch {}
    }

    return {
      modelInfo: { arch: parsedModel.arch, variant: parsedModel.variant, dtype: parsedModel.dtype, foldedBeta: parsedModel.foldedBeta },
      getFlowScale: () => currentFlowScale,
      setFlowScale,
      isBusy: () => inFlight,
      hasValidOutput: () => hasOutput,
      getOutputVersion: () => outputVersion,
      getGpuErrorCount: () => gpuErrorCount,
      getLastGpuError: () => lastGpuError,
      isUsingF16: () => useF16,
      getLastGpuMs: () => lastGpuMs,
      getPairId: () => pairId,
      pushVideoFrame,
      renderInterpolated,
      presentToCanvas,
      renderFrame,
      resetPair,
      destroy,
    };
  }

  return {
    SCENE_CUT_THRESHOLD,
    ANIME_DUP_THRESHOLD,
    BLOCK_SPECS,
    isSupported,
    probeCapabilities,
    packModelWeightsForGpu,
    createEngine,
  };
});
