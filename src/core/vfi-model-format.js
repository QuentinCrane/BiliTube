(function init(root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.BiliTubeVfiModelFormat = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function createVfiModelFormatModule() {
  'use strict';

  const MAGIC = 'BTRIFE01';
  const FORMAT_VERSION = 1;
  const ONNX_DTYPE = {
    UNDEFINED: 0,
    FLOAT: 1,
    UINT8: 2,
    INT8: 3,
    UINT16: 4,
    INT16: 5,
    INT32: 6,
    INT64: 7,
    STRING: 8,
    BOOL: 9,
    FLOAT16: 10,
    DOUBLE: 11,
    UINT32: 12,
    UINT64: 13,
  };

  const textDecoder = new TextDecoder('utf-8');
  const textEncoder = new TextEncoder();
  const f32Scratch = new Float32Array(1);
  const u32Scratch = new Uint32Array(f32Scratch.buffer);

  function f32ToF16(value) {
    if (!Number.isFinite(value)) {
      if (Number.isNaN(value)) return 0x7e00;
      return value < 0 ? 0xfc00 : 0x7c00;
    }
    const clamped = value > 65504 ? 65504 : value < -65504 ? -65504 : value;
    f32Scratch[0] = clamped;
    const x = u32Scratch[0];
    const sign = (x >>> 16) & 0x8000;
    const mantissa = x & 0x007fffff;
    const exp = (x >>> 23) & 0xff;
    if (exp === 0) return sign;
    const newExp = exp - 127 + 15;
    if (newExp >= 31) return sign | 0x7bff;
    if (newExp <= 0) {
      if (newExp < -10) return sign;
      const m = (mantissa | 0x00800000) >>> (1 - newExp);
      const roundBit = (m >>> 12) & 1;
      const sticky = m & 0xfff;
      const odd = (m >>> 13) & 1;
      return sign | ((m >>> 13) + (roundBit && (sticky || odd) ? 1 : 0));
    }
    const roundBit = (mantissa >>> 12) & 1;
    const sticky = mantissa & 0xfff;
    const odd = (mantissa >>> 13) & 1;
    let out = sign | (newExp << 10) | (mantissa >>> 13);
    if (roundBit && (sticky || odd)) out += 1;
    if ((out & 0x7fff) >= 0x7c00) out = sign | 0x7bff;
    return out & 0xffff;
  }

  function f16ToF32(bits) {
    const h = bits & 0xffff;
    const sign = (h & 0x8000) << 16;
    const exp = (h >>> 10) & 0x1f;
    const mantissa = h & 0x03ff;
    let out;
    if (exp === 0) {
      if (mantissa === 0) {
        out = sign;
      } else {
        let e = 127 - 14;
        let m = mantissa;
        while ((m & 0x0400) === 0) {
          m <<= 1;
          e -= 1;
        }
        m &= 0x03ff;
        out = sign | (e << 23) | (m << 13);
      }
    } else if (exp === 31) {
      out = sign | 0x7f800000 | (mantissa << 13);
    } else {
      out = sign | ((exp - 15 + 127) << 23) | (mantissa << 13);
    }
    u32Scratch[0] = out >>> 0;
    return f32Scratch[0];
  }

  function float32ArrayToFloat16Array(input) {
    const out = new Uint16Array(input.length);
    for (let i = 0; i < input.length; i += 1) out[i] = f32ToF16(input[i]);
    return out;
  }

  function float16ArrayToFloat32Array(input) {
    const out = new Float32Array(input.length);
    for (let i = 0; i < input.length; i += 1) out[i] = f16ToF32(input[i]);
    return out;
  }

  class ProtoReader {
    constructor(bytes, start = 0, end = bytes.length) {
      this.bytes = bytes;
      this.pos = start;
      this.end = end;
      this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    }

    eof() {
      return this.pos >= this.end;
    }

    readVarintBigInt() {
      let result = 0n;
      let shift = 0n;
      while (this.pos < this.end) {
        const b = this.bytes[this.pos++];
        result |= BigInt(b & 0x7f) << shift;
        if ((b & 0x80) === 0) return result;
        shift += 7n;
      }
      throw new Error('Unexpected EOF while reading protobuf varint');
    }

    readVarintSigned() {
      const val = this.readVarintBigInt();
      const signed = BigInt.asIntN(64, val);
      const num = Number(signed);
      return Number.isSafeInteger(num) ? num : signed;
    }

    readVarintUint() {
      const val = this.readVarintBigInt();
      if (val > 0x1fffffffffffffn) throw new Error(`Varint too large for JS safe integer: ${val}`);
      return Number(val);
    }

    readFloat32() {
      if (this.pos + 4 > this.end) throw new Error('Unexpected EOF reading float32');
      const v = this.view.getFloat32(this.pos, true);
      this.pos += 4;
      return v;
    }

    readFloat64() {
      if (this.pos + 8 > this.end) throw new Error('Unexpected EOF reading float64');
      const v = this.view.getFloat64(this.pos, true);
      this.pos += 8;
      return v;
    }

    readInt32() {
      if (this.pos + 4 > this.end) throw new Error('Unexpected EOF reading int32');
      const v = this.view.getInt32(this.pos, true);
      this.pos += 4;
      return v;
    }

    readBytes() {
      const len = this.readVarintUint();
      if (this.pos + len > this.end) throw new Error('Unexpected EOF reading length-delimited field');
      const slice = this.bytes.subarray(this.pos, this.pos + len);
      this.pos += len;
      return slice;
    }

    readString() {
      return textDecoder.decode(this.readBytes());
    }

    skipField(wireType) {
      if (wireType === 0) {
        this.readVarintBigInt();
      } else if (wireType === 1) {
        if (this.pos + 8 > this.end) throw new Error('Unexpected EOF skipping 64-bit field');
        this.pos += 8;
      } else if (wireType === 2) {
        const len = this.readVarintUint();
        if (this.pos + len > this.end) throw new Error('Unexpected EOF skipping length-delimited field');
        this.pos += len;
      } else if (wireType === 5) {
        if (this.pos + 4 > this.end) throw new Error('Unexpected EOF skipping 32-bit field');
        this.pos += 4;
      } else {
        throw new Error(`Unsupported protobuf wire type: ${wireType}`);
      }
    }
  }

  function readPackedVarintSigned(bytes) {
    const r = new ProtoReader(bytes);
    const out = [];
    while (!r.eof()) out.push(r.readVarintSigned());
    return out;
  }

  function readPackedFloat32(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const out = new Array(Math.floor(bytes.byteLength / 4));
    for (let i = 0; i < out.length; i += 1) out[i] = view.getFloat32(i * 4, true);
    return out;
  }

  function readPackedFloat64(bytes) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const out = new Array(Math.floor(bytes.byteLength / 8));
    for (let i = 0; i < out.length; i += 1) out[i] = view.getFloat64(i * 8, true);
    return out;
  }

  function decodeTensorProto(bytes) {
    const r = new ProtoReader(bytes);
    const tensor = {
      name: '',
      dims: [],
      dataType: ONNX_DTYPE.UNDEFINED,
      floatData: [],
      int32Data: [],
      int64Data: [],
      doubleData: [],
      rawData: null,
    };
    while (!r.eof()) {
      const tag = r.readVarintUint();
      const field = tag >>> 3;
      const wireType = tag & 7;
      if (field === 1) {
        if (wireType === 2) tensor.dims.push(...readPackedVarintSigned(r.readBytes()));
        else tensor.dims.push(r.readVarintSigned());
      } else if (field === 2 && wireType === 0) {
        tensor.dataType = r.readVarintSigned();
      } else if (field === 4) {
        if (wireType === 2) tensor.floatData.push(...readPackedFloat32(r.readBytes()));
        else tensor.floatData.push(r.readFloat32());
      } else if (field === 5) {
        if (wireType === 2) tensor.int32Data.push(...readPackedVarintSigned(r.readBytes()));
        else tensor.int32Data.push(r.readVarintSigned());
      } else if (field === 7) {
        if (wireType === 2) tensor.int64Data.push(...readPackedVarintSigned(r.readBytes()));
        else tensor.int64Data.push(r.readVarintSigned());
      } else if (field === 8 && wireType === 2) {
        tensor.name = r.readString();
      } else if (field === 9 && wireType === 2) {
        tensor.rawData = r.readBytes();
      } else if (field === 10) {
        if (wireType === 2) tensor.doubleData.push(...readPackedFloat64(r.readBytes()));
        else tensor.doubleData.push(r.readFloat64());
      } else {
        r.skipField(wireType);
      }
    }
    return tensor;
  }

  function decodeTensorValues(tensor) {
    const count = tensor.dims.length ? tensor.dims.reduce((a, b) => a * Number(b), 1) : 1;
    const dt = tensor.dataType;
    if (tensor.rawData) {
      const raw = tensor.rawData;
      const view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
      if (dt === ONNX_DTYPE.FLOAT) {
        const out = new Float32Array(count);
        for (let i = 0; i < count; i += 1) out[i] = view.getFloat32(i * 4, true);
        return out;
      }
      if (dt === ONNX_DTYPE.FLOAT16) {
        const out = new Uint16Array(count);
        for (let i = 0; i < count; i += 1) out[i] = view.getUint16(i * 2, true);
        return out;
      }
      if (dt === ONNX_DTYPE.DOUBLE) {
        const out = new Float32Array(count);
        for (let i = 0; i < count; i += 1) out[i] = view.getFloat64(i * 8, true);
        return out;
      }
      if (dt === ONNX_DTYPE.INT32) {
        const out = new Int32Array(count);
        for (let i = 0; i < count; i += 1) out[i] = view.getInt32(i * 4, true);
        return out;
      }
      if (dt === ONNX_DTYPE.INT64) {
        const out = new Int32Array(count);
        for (let i = 0; i < count; i += 1) out[i] = Number(view.getBigInt64(i * 8, true));
        return out;
      }
      if (dt === ONNX_DTYPE.UINT8) return new Uint8Array(raw.buffer, raw.byteOffset, count);
      if (dt === ONNX_DTYPE.INT8) return new Int8Array(raw.buffer, raw.byteOffset, count);
      if (dt === ONNX_DTYPE.BOOL) return new Uint8Array(raw.buffer, raw.byteOffset, count);
    }
    if (dt === ONNX_DTYPE.FLOAT && tensor.floatData.length) return Float32Array.from(tensor.floatData);
    if (dt === ONNX_DTYPE.FLOAT16 && tensor.int32Data.length) return Uint16Array.from(tensor.int32Data);
    if (dt === ONNX_DTYPE.DOUBLE && tensor.doubleData.length) return Float32Array.from(tensor.doubleData);
    if (dt === ONNX_DTYPE.INT32 && tensor.int32Data.length) return Int32Array.from(tensor.int32Data);
    if (dt === ONNX_DTYPE.INT64 && tensor.int64Data.length) return Int32Array.from(tensor.int64Data.map(v => Number(v)));
    return null;
  }

  function decodeAttributeProto(bytes) {
    const r = new ProtoReader(bytes);
    const attr = { name: '', type: 0 };
    while (!r.eof()) {
      const tag = r.readVarintUint();
      const field = tag >>> 3;
      const wireType = tag & 7;
      if (field === 1 && wireType === 2) attr.name = r.readString();
      else if (field === 2 && wireType === 5) attr.f = r.readFloat32();
      else if (field === 3 && wireType === 0) attr.i = r.readVarintSigned();
      else if (field === 4 && wireType === 2) attr.s = r.readString();
      else if (field === 5 && wireType === 2) attr.t = decodeTensorProto(r.readBytes());
      else if (field === 7) {
        attr.floats = attr.floats || [];
        if (wireType === 2) attr.floats.push(...readPackedFloat32(r.readBytes()));
        else attr.floats.push(r.readFloat32());
      } else if (field === 8) {
        attr.ints = attr.ints || [];
        if (wireType === 2) attr.ints.push(...readPackedVarintSigned(r.readBytes()));
        else attr.ints.push(r.readVarintSigned());
      } else if (field === 9 && wireType === 2) {
        attr.strings = attr.strings || [];
        attr.strings.push(r.readString());
      } else if (field === 20 && wireType === 0) {
        attr.type = r.readVarintSigned();
      } else {
        r.skipField(wireType);
      }
    }
    return attr;
  }

  function decodeNodeProto(bytes) {
    const r = new ProtoReader(bytes);
    const node = { input: [], output: [], name: '', opType: '', attributes: {} };
    while (!r.eof()) {
      const tag = r.readVarintUint();
      const field = tag >>> 3;
      const wireType = tag & 7;
      if (field === 1 && wireType === 2) node.input.push(r.readString());
      else if (field === 2 && wireType === 2) node.output.push(r.readString());
      else if (field === 3 && wireType === 2) node.name = r.readString();
      else if (field === 4 && wireType === 2) node.opType = r.readString();
      else if (field === 5 && wireType === 2) {
        const attr = decodeAttributeProto(r.readBytes());
        node.attributes[attr.name] = attr;
      } else {
        r.skipField(wireType);
      }
    }
    return node;
  }

  function decodeValueInfoProto(bytes) {
    const r = new ProtoReader(bytes);
    const info = { name: '', elemType: 0, shape: [] };
    while (!r.eof()) {
      const tag = r.readVarintUint();
      const field = tag >>> 3;
      const wireType = tag & 7;
      if (field === 1 && wireType === 2) {
        info.name = r.readString();
      } else if (field === 2 && wireType === 2) {
        const tr = new ProtoReader(r.readBytes());
        while (!tr.eof()) {
          const tTag = tr.readVarintUint();
          const tField = tTag >>> 3;
          const tWire = tTag & 7;
          if (tField === 1 && tWire === 2) {
            const tensorReader = new ProtoReader(tr.readBytes());
            while (!tensorReader.eof()) {
              const ttTag = tensorReader.readVarintUint();
              const ttField = ttTag >>> 3;
              const ttWire = ttTag & 7;
              if (ttField === 1 && ttWire === 0) info.elemType = tensorReader.readVarintSigned();
              else if (ttField === 2 && ttWire === 2) {
                const sr = new ProtoReader(tensorReader.readBytes());
                while (!sr.eof()) {
                  const sTag = sr.readVarintUint();
                  const sField = sTag >>> 3;
                  const sWire = sTag & 7;
                  if (sField === 1 && sWire === 2) {
                    const dr = new ProtoReader(sr.readBytes());
                    let dim = '?';
                    while (!dr.eof()) {
                      const dTag = dr.readVarintUint();
                      const dField = dTag >>> 3;
                      const dWire = dTag & 7;
                      if (dField === 1 && dWire === 0) dim = dr.readVarintSigned();
                      else if (dField === 2 && dWire === 2) dim = dr.readString();
                      else dr.skipField(dWire);
                    }
                    info.shape.push(dim);
                  } else {
                    sr.skipField(sWire);
                  }
                }
              } else {
                tensorReader.skipField(ttWire);
              }
            }
          } else {
            tr.skipField(tWire);
          }
        }
      } else {
        r.skipField(wireType);
      }
    }
    return info;
  }

  function decodeGraphProto(bytes) {
    const r = new ProtoReader(bytes);
    const graph = { name: '', nodes: [], initializers: [], inputs: [], outputs: [] };
    while (!r.eof()) {
      const tag = r.readVarintUint();
      const field = tag >>> 3;
      const wireType = tag & 7;
      if (field === 1 && wireType === 2) graph.nodes.push(decodeNodeProto(r.readBytes()));
      else if (field === 2 && wireType === 2) graph.name = r.readString();
      else if (field === 5 && wireType === 2) graph.initializers.push(decodeTensorProto(r.readBytes()));
      else if (field === 11 && wireType === 2) graph.inputs.push(decodeValueInfoProto(r.readBytes()));
      else if (field === 12 && wireType === 2) graph.outputs.push(decodeValueInfoProto(r.readBytes()));
      else r.skipField(wireType);
    }
    return graph;
  }

  function decodeOperatorSetIdProto(bytes) {
    const r = new ProtoReader(bytes);
    const opset = { domain: '', version: 0 };
    while (!r.eof()) {
      const tag = r.readVarintUint();
      const field = tag >>> 3;
      const wireType = tag & 7;
      if (field === 1 && wireType === 2) opset.domain = r.readString();
      else if (field === 2 && wireType === 0) opset.version = r.readVarintSigned();
      else r.skipField(wireType);
    }
    return opset;
  }

  function parseOnnx(arrayBuffer) {
    const bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
    const r = new ProtoReader(bytes);
    const model = { irVersion: 0, opsets: [], producerName: '', graph: null };
    while (!r.eof()) {
      const tag = r.readVarintUint();
      const field = tag >>> 3;
      const wireType = tag & 7;
      if (field === 1 && wireType === 0) model.irVersion = r.readVarintSigned();
      else if (field === 2 && wireType === 2) model.producerName = r.readString();
      else if (field === 7 && wireType === 2) model.graph = decodeGraphProto(r.readBytes());
      else if (field === 8 && wireType === 2) model.opsets.push(decodeOperatorSetIdProto(r.readBytes()));
      else r.skipField(wireType);
    }
    if (!model.graph) throw new Error('ONNX file does not contain a GraphProto');
    return model;
  }

  function inspectOnnx(arrayBuffer) {
    const model = parseOnnx(arrayBuffer);
    const graph = model.graph;
    const initializerNames = new Set(graph.initializers.map(t => t.name));
    const inputs = graph.inputs.filter(i => !initializerNames.has(i.name));
    const opCounts = {};
    for (const node of graph.nodes) {
      opCounts[node.opType] = (opCounts[node.opType] || 0) + 1;
    }
    const initializers = graph.initializers.map(t => ({
      name: t.name,
      dims: t.dims,
      dataType: t.dataType,
    }));
    const convNodes = graph.nodes
      .filter(n => n.opType === 'Conv' || n.opType === 'ConvTranspose' || n.opType === 'Resize' || n.opType === 'GridSample' || n.opType === 'DepthToSpace')
      .map(n => ({
        opType: n.opType,
        name: n.name,
        inputs: n.input,
        outputs: n.output,
        attrs: Object.fromEntries(
          Object.entries(n.attributes).map(([k, v]) => [k, v.ints ?? v.floats ?? v.i ?? v.f ?? v.s ?? v.type])
        ),
      }));
    return {
      irVersion: model.irVersion,
      producerName: model.producerName,
      opsets: model.opsets,
      inputs,
      outputs: graph.outputs,
      nodeCount: graph.nodes.length,
      initializerCount: graph.initializers.length,
      opCounts,
      initializers,
      convNodes,
    };
  }

  function foldResConvBeta(weightF32, biasF32, betaF32, outChannels) {
    const out = new Float32Array(weightF32.length);
    const stride = Math.floor(weightF32.length / outChannels);
    for (let oc = 0; oc < outChannels; oc += 1) {
      const b = betaF32[oc];
      const base = oc * stride;
      for (let j = 0; j < stride; j += 1) out[base + j] = weightF32[base + j] * b;
    }
    const bias = new Float32Array(outChannels);
    if (biasF32) {
      for (let oc = 0; oc < outChannels; oc += 1) bias[oc] = biasF32[oc] * betaF32[oc];
    }
    return { weight: out, bias };
  }

  function toFloat32Array(tensor) {
    const decoded = decodeTensorValues(tensor);
    if (!decoded) return null;
    if (decoded instanceof Float32Array) return decoded;
    if (tensor.dataType === ONNX_DTYPE.FLOAT16 && decoded instanceof Uint16Array) {
      return float16ArrayToFloat32Array(decoded);
    }
    return null;
  }

  function packTensorsToBtrife({ arch = 'rife-hdv3', variant = 'v4.25-lite', dtype = 'f16', foldedBeta = false, inputs = [], outputs = [], config = {}, tensors = [] }) {
    const align4 = n => (n + 3) & ~3;
    const tensorEntries = [];
    const payloadChunks = [];
    let offset = 0;

    for (const item of tensors) {
      let rawBytes;
      let storedDtype = item.dtype || dtype;
      if (item.data instanceof Uint16Array && storedDtype === 'f16') {
        rawBytes = new Uint8Array(item.data.buffer, item.data.byteOffset, item.data.byteLength);
      } else if (item.data instanceof Float32Array) {
        if (storedDtype === 'f16') {
          const f16 = float32ArrayToFloat16Array(item.data);
          rawBytes = new Uint8Array(f16.buffer, f16.byteOffset, f16.byteLength);
        } else {
          storedDtype = 'f32';
          rawBytes = new Uint8Array(item.data.buffer, item.data.byteOffset, item.data.byteLength);
        }
      } else if (item.data instanceof Uint8Array) {
        rawBytes = item.data;
      } else {
        throw new Error(`Unsupported tensor buffer type for ${item.name}`);
      }

      const paddedSize = align4(rawBytes.byteLength);
      tensorEntries.push({
        name: item.name,
        shape: item.shape,
        dtype: storedDtype,
        offset,
        byteLength: rawBytes.byteLength,
      });
      payloadChunks.push({ bytes: rawBytes, offset, paddedSize });
      offset += paddedSize;
    }

    const headerObj = {
      formatVersion: FORMAT_VERSION,
      arch,
      variant,
      dtype,
      foldedBeta: Boolean(foldedBeta),
      inputs,
      outputs,
      config,
      tensors: tensorEntries,
    };
    const headerJsonBytes = textEncoder.encode(JSON.stringify(headerObj));
    const headerLen = headerJsonBytes.byteLength;
    const dataStart = align4(12 + headerLen);
    const totalSize = dataStart + offset;

    const out = new Uint8Array(totalSize);
    for (let i = 0; i < MAGIC.length; i += 1) out[i] = MAGIC.charCodeAt(i);
    const view = new DataView(out.buffer);
    view.setUint32(8, headerLen, true);
    out.set(headerJsonBytes, 12);
    for (const chunk of payloadChunks) {
      out.set(chunk.bytes, dataStart + chunk.offset);
    }
    return out.buffer;
  }

  const RIFE_V425_LITE_SPEC = {
    arch: 'rife-hdv3',
    variant: 'v4.25-lite',
    scales: [16, 8, 4, 2, 1],
    blocks: [
      { index: 0, inChannels: 15, midChannels: 96, outChannels: 192, scale: 16, resCount: 8 },
      { index: 1, inChannels: 28, midChannels: 64, outChannels: 128, scale: 8, resCount: 8 },
      { index: 2, inChannels: 28, midChannels: 48, outChannels: 96, scale: 4, resCount: 8 },
      { index: 3, inChannels: 28, midChannels: 32, outChannels: 64, scale: 2, resCount: 8 },
      { index: 4, inChannels: 28, midChannels: 12, outChannels: 24, scale: 1, resCount: 8 },
    ],
  };

  function detectRifeSpec(initializerMap) {
    if (!initializerMap.has('ifnet.encode.cnn0.weight')) return null;
    const blocks = [];
    for (let i = 0; i < 8; i += 1) {
      const c0 = initializerMap.get(`ifnet.blocks.${i}.conv0.0.0.weight`);
      const c1 = initializerMap.get(`ifnet.blocks.${i}.conv0.1.0.weight`);
      if (!c0 || !c1) break;
      let resCount = 0;
      while (initializerMap.has(`ifnet.blocks.${i}.convblock.${resCount}.conv.weight`)) resCount += 1;
      blocks.push({
        index: i,
        inChannels: Number(c0.dims[1]),
        midChannels: Number(c0.dims[0]),
        outChannels: Number(c1.dims[0]),
        scale: RIFE_V425_LITE_SPEC.scales[i] ?? Math.max(1, 16 >> i),
        resCount,
      });
    }
    if (!blocks.length) return null;
    return {
      arch: 'rife-hdv3',
      variant: blocks.length === 5 && blocks[4].outChannels === 24 ? 'v4.25-lite' : `custom-${blocks.length}b`,
      scales: blocks.map(b => b.scale),
      blocks,
    };
  }

  function packOnnxToBtrife(onnxArrayBuffer, options = {}) {
    const model = parseOnnx(onnxArrayBuffer);
    const graph = model.graph;
    const targetDtype = options.dtype === 'f32' ? 'f32' : 'f16';
    const shouldFoldBeta = options.foldBeta !== false;
    const initializerNames = new Set(graph.initializers.map(t => t.name));
    const initMap = new Map(graph.initializers.map(t => [t.name, t]));
    const inputs = graph.inputs.filter(i => !initializerNames.has(i.name));
    const rifeSpec = detectRifeSpec(initMap);
    const tensors = [];
    const consumedBeta = new Set();

    for (const init of graph.initializers) {
      if (shouldFoldBeta && init.name.endsWith('.beta')) {
        const prefix = init.name.slice(0, -'.beta'.length);
        if (initMap.has(`${prefix}.conv.weight`)) {
          consumedBeta.add(init.name);
          continue;
        }
      }
      let f32 = toFloat32Array(init);
      if (!f32) continue;

      if (shouldFoldBeta && init.name.endsWith('.conv.weight')) {
        const prefix = init.name.slice(0, -'.conv.weight'.length);
        const betaTensor = initMap.get(`${prefix}.beta`);
        if (betaTensor) {
          const betaF32 = toFloat32Array(betaTensor);
          const outChannels = Number(init.dims[0]);
          const folded = foldResConvBeta(f32, null, betaF32, outChannels);
          f32 = folded.weight;
        }
      } else if (shouldFoldBeta && init.name.endsWith('.conv.bias')) {
        const prefix = init.name.slice(0, -'.conv.bias'.length);
        const betaTensor = initMap.get(`${prefix}.beta`);
        if (betaTensor) {
          const betaF32 = toFloat32Array(betaTensor);
          for (let oc = 0; oc < f32.length; oc += 1) f32[oc] *= betaF32[oc];
        }
      }

      tensors.push({
        name: init.name,
        shape: init.dims.map(Number),
        dtype: targetDtype,
        data: f32,
      });
    }

    return packTensorsToBtrife({
      arch: options.arch || rifeSpec?.arch || 'rife-hdv3',
      variant: options.variant || rifeSpec?.variant || 'v4.25-lite',
      dtype: targetDtype,
      foldedBeta: shouldFoldBeta && consumedBeta.size > 0,
      inputs,
      outputs: graph.outputs,
      config: options.config || { opsets: model.opsets, rife: rifeSpec },
      tensors,
    });
  }

  function parseBtrife(arrayBuffer) {
    const bytes = arrayBuffer instanceof Uint8Array ? arrayBuffer : new Uint8Array(arrayBuffer);
    if (bytes.byteLength < 12) throw new Error('Invalid .btrife file: too short');
    let magic = '';
    for (let i = 0; i < 8; i += 1) magic += String.fromCharCode(bytes[i]);
    if (magic !== MAGIC) throw new Error(`Invalid .btrife magic: ${magic}`);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const headerLen = view.getUint32(8, true);
    if (12 + headerLen > bytes.byteLength) throw new Error('Invalid .btrife header length');
    const header = JSON.parse(textDecoder.decode(bytes.subarray(12, 12 + headerLen)));
    const dataStart = (12 + headerLen + 3) & ~3;
    const tensorMap = new Map();

    for (const entry of header.tensors || []) {
      const start = dataStart + entry.offset;
      const end = start + entry.byteLength;
      if (end > bytes.byteLength) throw new Error(`Tensor ${entry.name} out of bounds`);
      // Copy via fresh Uint8Array so Node Buffer.prototype.slice (which aliases subarray)
      // or offset Uint8Array views never expose the outer backing ArrayBuffer.
      const slice = new Uint8Array(end - start);
      slice.set(bytes.subarray(start, end));
      let typed;
      if (entry.dtype === 'f16') typed = new Uint16Array(slice.buffer);
      else if (entry.dtype === 'f32') typed = new Float32Array(slice.buffer);
      else typed = slice;
      tensorMap.set(entry.name, {
        name: entry.name,
        shape: entry.shape,
        dtype: entry.dtype,
        data: typed,
      });
    }

    return {
      formatVersion: header.formatVersion,
      arch: header.arch,
      variant: header.variant,
      dtype: header.dtype,
      foldedBeta: Boolean(header.foldedBeta),
      inputs: header.inputs || [],
      outputs: header.outputs || [],
      config: header.config || {},
      tensors: tensorMap,
    };
  }

  return {
    MAGIC,
    FORMAT_VERSION,
    ONNX_DTYPE,
    RIFE_V425_LITE_SPEC,
    f32ToF16,
    f16ToF32,
    float32ArrayToFloat16Array,
    float16ArrayToFloat32Array,
    parseOnnx,
    inspectOnnx,
    decodeTensorValues,
    foldResConvBeta,
    packTensorsToBtrife,
    packOnnxToBtrife,
    parseBtrife,
  };
});
