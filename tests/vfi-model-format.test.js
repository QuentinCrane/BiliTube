const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const ModelFormat = require('../src/core/vfi-model-format.js');
const VfiEngine = require('../src/core/vfi-engine.js');

function encodeVarint(value) {
  let v = BigInt(value);
  if (v < 0n) v = BigInt.asUintN(64, v);
  const bytes = [];
  do {
    let b = Number(v & 0x7fn);
    v >>= 7n;
    if (v !== 0n) b |= 0x80;
    bytes.push(b);
  } while (v !== 0n);
  return Uint8Array.from(bytes);
}

function concatBytes(parts) {
  const total = parts.reduce((sum, p) => sum + p.length, 0);
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) {
    out.set(p, off);
    off += p.length;
  }
  return out;
}

function fieldVarint(fieldNum, value) {
  return concatBytes([encodeVarint((fieldNum << 3) | 0), encodeVarint(value)]);
}

function fieldBytes(fieldNum, payload) {
  const bytes = typeof payload === 'string' ? new TextEncoder().encode(payload) : payload;
  return concatBytes([encodeVarint((fieldNum << 3) | 2), encodeVarint(bytes.length), bytes]);
}

function buildSyntheticTensorProto(name, dims, f32Values) {
  const raw = new Uint8Array(Float32Array.from(f32Values).buffer);
  const packedDims = concatBytes(dims.map(d => encodeVarint(d)));
  return concatBytes([
    fieldBytes(1, packedDims),
    fieldVarint(2, ModelFormat.ONNX_DTYPE.FLOAT),
    fieldBytes(8, name),
    fieldBytes(9, raw),
  ]);
}

function buildSyntheticOnnxModel() {
  const wEncode = buildSyntheticTensorProto('ifnet.encode.cnn0.weight', [2, 3, 3, 3], new Array(54).fill(0.25));
  const bEncode = buildSyntheticTensorProto('ifnet.encode.cnn0.bias', [2], [0.1, -0.1]);
  const wRes = buildSyntheticTensorProto('ifnet.blocks.0.convblock.0.conv.weight', [2, 2, 3, 3], new Array(36).fill(0.5));
  const bRes = buildSyntheticTensorProto('ifnet.blocks.0.convblock.0.conv.bias', [2], [1.0, -2.0]);
  const betaRes = buildSyntheticTensorProto('ifnet.blocks.0.convblock.0.beta', [1, 2, 1, 1], [0.5, 0.25]);

  const nodeConv = concatBytes([
    fieldBytes(1, 'img0'),
    fieldBytes(1, 'ifnet.encode.cnn0.weight'),
    fieldBytes(1, 'ifnet.encode.cnn0.bias'),
    fieldBytes(2, 'feat0'),
    fieldBytes(3, '/ifnet/encode/cnn0/Conv'),
    fieldBytes(4, 'Conv'),
  ]);
  const nodeMul = concatBytes([
    fieldBytes(1, 'res_conv'),
    fieldBytes(1, 'ifnet.blocks.0.convblock.0.beta'),
    fieldBytes(2, 'res_mul'),
    fieldBytes(3, '/ifnet/blocks.0/convblock.0/Mul'),
    fieldBytes(4, 'Mul'),
  ]);

  const inputInfo = fieldBytes(1, 'img0');
  const outputInfo = fieldBytes(1, 'middle');

  const graph = concatBytes([
    fieldBytes(1, nodeConv),
    fieldBytes(1, nodeMul),
    fieldBytes(2, 'synthetic-rife'),
    fieldBytes(5, wEncode),
    fieldBytes(5, bEncode),
    fieldBytes(5, wRes),
    fieldBytes(5, bRes),
    fieldBytes(5, betaRes),
    fieldBytes(11, inputInfo),
    fieldBytes(12, outputInfo),
  ]);

  return concatBytes([
    fieldVarint(1, 8),
    fieldBytes(2, 'bilitube-test'),
    fieldBytes(7, graph),
  ]).buffer;
}

test('f32ToF16 and f16ToF32 handle normal, zero, subnormal, clamping, and special values', () => {
  const cases = [0, -0, 1, -1, 0.5, 0.2, 12.345, -123.5, 1e-5];
  for (const val of cases) {
    const bits = ModelFormat.f32ToF16(val);
    const rt = ModelFormat.f16ToF32(bits);
    assert.ok(Math.abs(rt - val) <= Math.max(1e-4, Math.abs(val) * 2e-3), `roundtrip failed for ${val} -> ${rt}`);
  }
  assert.equal(ModelFormat.f16ToF32(ModelFormat.f32ToF16(100000)), 65504);
  assert.equal(ModelFormat.f16ToF32(ModelFormat.f32ToF16(-100000)), -65504);
  assert.ok(Number.isNaN(ModelFormat.f16ToF32(ModelFormat.f32ToF16(NaN))));
});

test('ONNX protobuf parser and .btrife packer fold ResConv beta and round-trip tensors', () => {
  const onnxBuf = buildSyntheticOnnxModel();
  const summary = ModelFormat.inspectOnnx(onnxBuf);
  assert.equal(summary.producerName, 'bilitube-test');
  assert.equal(summary.nodeCount, 2);
  assert.equal(summary.initializerCount, 5);
  assert.deepEqual(summary.inputs.map(i => i.name), ['img0']);
  assert.deepEqual(summary.outputs.map(o => o.name), ['middle']);

  const btrifeBuf = ModelFormat.packOnnxToBtrife(onnxBuf, { dtype: 'f16', foldBeta: true });
  const parsed = ModelFormat.parseBtrife(btrifeBuf);
  assert.equal(parsed.formatVersion, 1);
  assert.equal(parsed.foldedBeta, true);
  assert.equal(parsed.dtype, 'f16');
  assert.equal(parsed.tensors.has('ifnet.blocks.0.convblock.0.beta'), false, 'folded beta tensor should be omitted');

  const foldedWeight = ModelFormat.float16ArrayToFloat32Array(parsed.tensors.get('ifnet.blocks.0.convblock.0.conv.weight').data);
  const foldedBias = ModelFormat.float16ArrayToFloat32Array(parsed.tensors.get('ifnet.blocks.0.convblock.0.conv.bias').data);
  // Channel 0: 0.5 * 0.5 = 0.25, bias: 1.0 * 0.5 = 0.5
  // Channel 1: 0.5 * 0.25 = 0.125, bias: -2.0 * 0.25 = -0.5
  assert.ok(Math.abs(foldedWeight[0] - 0.25) < 1e-3);
  assert.ok(Math.abs(foldedWeight[18] - 0.125) < 1e-3);
  assert.ok(Math.abs(foldedBias[0] - 0.5) < 1e-3);
  assert.ok(Math.abs(foldedBias[1] + 0.5) < 1e-3);
});

test('local packed rife_v425_lite.btrife passes full schema and GPU weight packing if present', {
  skip: !fs.existsSync(path.join(ROOT, 'output', 'models', 'rife_v425_lite.btrife')),
}, () => {
  const buf = fs.readFileSync(path.join(ROOT, 'output', 'models', 'rife_v425_lite.btrife'));
  const parsed = ModelFormat.parseBtrife(buf);
  assert.equal(parsed.arch, 'rife-hdv3');
  assert.equal(parsed.variant, 'v4.25-lite');
  assert.equal(parsed.foldedBeta, true);
  assert.equal(parsed.tensors.size, 118);

  const gpuPacked = VfiEngine.packModelWeightsForGpu(parsed);
  assert.ok(gpuPacked.weightsU32.byteLength > 10_000_000);
  assert.ok(gpuPacked.biasesF32.byteLength > 4000);
  assert.equal(gpuPacked.registry.has('ifnet.encode.cnn0.weight'), true);
  assert.equal(gpuPacked.registry.has('ifnet.blocks.4.lastconv.0.weight'), true);
  for (let i = 0; i < gpuPacked.biasesF32.length; i += 1) {
    assert.ok(Number.isFinite(gpuPacked.biasesF32[i]), `bias[${i}] must be finite`);
  }

  // Verify NCHW4 blocked packing preserves exact values for 3x3 Conv and 4x4 ConvTranspose
  const cnn0OffsetVec4 = gpuPacked.registry.get('ifnet.encode.cnn0.weight');
  const cnn0Orig = ModelFormat.float16ArrayToFloat32Array(parsed.tensors.get('ifnet.encode.cnn0.weight').data);
  const packedF16 = new Uint16Array(gpuPacked.weightsU32.buffer);
  for (let oc = 0; oc < 4; oc += 1) {
    for (let ic = 0; ic < 3; ic += 1) {
      for (let k = 0; k < 9; k += 1) {
        const expected = cnn0Orig[(oc * 3 + ic) * 9 + k];
        const actual = ModelFormat.f16ToF32(packedF16[(cnn0OffsetVec4 * 4) + (k * 4 + ic) * 4 + oc]);
        assert.equal(actual, expected, `cnn0 mismatch at oc=${oc},ic=${ic},k=${k}`);
      }
    }
  }
  const convTOffsetVec4 = gpuPacked.registry.get('ifnet.encode.cnn3.weight');
  const convTOrig = ModelFormat.float16ArrayToFloat32Array(parsed.tensors.get('ifnet.encode.cnn3.weight').data);
  // shape [inC=16, outC=4, 4, 4], check ic=5 (ic4=1, icL=1), oc=2 (oc4=0, ocL=2), k=11
  const expConvT = convTOrig[(5 * 4 + 2) * 16 + 11];
  const actConvT = ModelFormat.f16ToF32(packedF16[(convTOffsetVec4 + 1 * 64) * 4 + (11 * 4 + 1) * 4 + 2]);
  assert.equal(actConvT, expConvT, 'cnn3 ConvTranspose blocked packing must preserve [inC,outC,4,4]');
});
