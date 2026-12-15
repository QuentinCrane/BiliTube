import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const ModelFormat = require('../src/core/vfi-model-format.js');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PRIMARY_URL = 'https://huggingface.co/Gaurox/frameshift-models/resolve/main/rife/rife_v425_lite.onnx';
const MIRROR_URL = 'https://hf-mirror.com/Gaurox/frameshift-models/resolve/main/rife/rife_v425_lite.onnx';

function parseArgs(argv) {
  const args = {
    url: '',
    mirror: false,
    input: '',
    output: path.join(ROOT, 'output', 'models', 'rife_v425_lite.btrife'),
    inspect: false,
    dtype: 'f16',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--url') args.url = argv[++i] || '';
    else if (token === '--mirror') args.mirror = true;
    else if (token === '--input') args.input = argv[++i] || '';
    else if (token === '--output') args.output = argv[++i] || args.output;
    else if (token === '--inspect') args.inspect = true;
    else if (token === '--dtype') args.dtype = argv[++i] || 'f16';
  }
  return args;
}

async function fetchWithTimeout(url, timeoutMs = 45000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(new Error(`Timeout after ${timeoutMs}ms`)), timeoutMs);
  try {
    const response = await fetch(url, { redirect: 'follow', signal: controller.signal });
    if (!response.ok) throw new Error(`HTTP ${response.status} ${response.statusText}`);
    return new Uint8Array(await response.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

async function loadOnnxBytes(args) {
  if (args.input) {
    const resolved = path.isAbsolute(args.input) ? args.input : path.join(ROOT, args.input);
    console.log(`Reading ONNX from ${resolved}`);
    return new Uint8Array(fs.readFileSync(resolved));
  }
  const candidates = args.url
    ? [args.url]
    : args.mirror
      ? [MIRROR_URL, PRIMARY_URL]
      : [PRIMARY_URL, MIRROR_URL];

  let lastError = null;
  for (const url of candidates) {
    try {
      console.log(`Downloading ${url} ...`);
      const bytes = await fetchWithTimeout(url, 60000);
      const onnxPath = args.output.replace(/\.btrife$/i, '.onnx');
      fs.mkdirSync(path.dirname(onnxPath), { recursive: true });
      fs.writeFileSync(onnxPath, bytes);
      console.log(`Saved ONNX (${(bytes.byteLength / (1024 * 1024)).toFixed(2)} MiB) -> ${onnxPath}`);
      return bytes;
    } catch (error) {
      lastError = error;
      console.warn(`Failed ${url}: ${error.message}`);
    }
  }
  throw lastError || new Error('Failed to download ONNX model');
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const onnxBytes = await loadOnnxBytes(args);
  const summary = ModelFormat.inspectOnnx(onnxBytes);

  if (args.inspect) {
    console.log('=== ONNX Summary ===');
    console.log('IR:', summary.irVersion, 'Producer:', summary.producerName, 'Opsets:', JSON.stringify(summary.opsets));
    console.log('Inputs:', JSON.stringify(summary.inputs));
    console.log('Outputs:', JSON.stringify(summary.outputs));
    console.log('Node count:', summary.nodeCount, 'Initializer count:', summary.initializerCount);
    console.log('Op counts:', JSON.stringify(summary.opCounts));
    console.log('--- Initializers ---');
    for (const init of summary.initializers) {
      console.log(`  ${init.name}: [${init.dims.join(', ')}] dtype=${init.dataType}`);
    }
    console.log('--- Key Nodes (Conv / ConvTranspose / Resize / GridSample / DepthToSpace) ---');
    for (const node of summary.convNodes) {
      console.log(`  ${node.opType} (${node.name}) in=${JSON.stringify(node.inputs)} out=${JSON.stringify(node.outputs)} attrs=${JSON.stringify(node.attrs)}`);
    }
  }

  const btrifeBuffer = ModelFormat.packOnnxToBtrife(onnxBytes, { dtype: args.dtype });
  const outPath = path.isAbsolute(args.output) ? args.output : path.join(ROOT, args.output);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, Buffer.from(btrifeBuffer));
  console.log(`Packed .btrife (${(btrifeBuffer.byteLength / (1024 * 1024)).toFixed(2)} MiB) -> ${outPath}`);
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
