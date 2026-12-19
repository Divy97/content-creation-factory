// Generates every picture a cut needs: keyframe, plate and keyed layers, or poses, or a data backdrop.
// Files under assets/ are named by a hash of kind, prompt and references, so an unchanged shot
// costs nothing in a later cut and a killed run resumes from what is on disk.
import { mkdirSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { rename } from 'node:fs/promises';
import { checkDrift, checkPlate, checkRemoved } from '../gates/drift.mjs';
import { imageReasons, IMAGE_LIMITS } from '../gates/image.mjs';
import { checkKeyed, keyedReasons, LAYER_LIMITS } from '../gates/key.mjs';
import { runJobs, sha, fileSha } from '../images/jobs.mjs';
import { KEY_VERSION, maskLayerFile } from '../images/key.mjs';
import { makeImage } from '../images/make.mjs';
import { keyframePrompt, layerPrompt, platePrompt, posePrompt } from '../images/prompts.mjs';
import { pickProvider } from '../images/providers.mjs';

const GEN_VERSION = 1;
const short = (h) => h.slice(0, 16);

/**
 * The jobs of a cut, with their final file names. Pure: nothing is generated here.
 * @returns {{ id: string, key: string, kind: string, name: string, file: string, deps: string[], prompt: string, refs: string[], shot: string, label: string, gate?: 'plate'|'pose'|'layer', layer?: object, rawFile?: string }[]}
 */
export function planAssets(shots, style, styleRefSha) {
  const jobs = new Map();
  const add = (j) => { if (!jobs.has(j.id)) jobs.set(j.id, j); };

  for (const shot of shots) {
    const kfId = `${shot.id}.keyframe`;
    const kfPrompt = keyframePrompt(shot, style);
    const kfHash = short(sha('keyframe', kfPrompt, styleRefSha, GEN_VERSION));
    const keyframe = { id: kfHash, key: kfId, kind: 'keyframe', file: `assets/keyframe-${kfHash}.png`, deps: [], prompt: kfPrompt, refs: ['@style'], shot: shot.id, label: `${shot.id} keyframe` };
    add(keyframe);
    const child = (key, kind, prompt, extra = {}) => {
      const h = short(sha(kind, prompt, kfHash, GEN_VERSION, extra.salt ?? ''));
      add({ id: h, key: `${shot.id}.${key}`, kind, file: `assets/${kind}-${h}.png`, deps: [kfHash], prompt, refs: [keyframe.file], shot: shot.id, label: `${shot.id} ${key.replace('.', ' ')}`, ...extra });
    };

    if (shot.technique === 'layers') {
      const layers = [];
      for (const layer of shot.layers) {
        const prompt = layerPrompt(shot, layer, style);
        const rawHash = short(sha('layer-raw', prompt, kfHash, GEN_VERSION));
        const keyed = short(sha('layer', rawHash, shot.key, KEY_VERSION));
        const file = `assets/layer-${keyed}.png`;
        add({ id: keyed, key: `${shot.id}.layer.${layer.id}`, kind: 'layer', file, rawFile: `assets/raw/layer-${rawHash}.png`, deps: [kfHash], prompt, refs: [keyframe.file], shot: shot.id, label: `${shot.id} layer ${layer.id}`, gate: 'layer', keyColour: shot.key ?? 'green' });
        layers.push({ id: layer.id, file, isolate: layer.isolate, job: keyed });
      }
      // The plate is judged against the layers' silhouettes, so it waits for them.
      child('plate', 'plate', platePrompt(shot, style), { gate: 'plate', layers, deps: [kfHash, ...layers.map((l) => l.job)] });
    } else if (shot.technique === 'stopmotion') {
      for (const pose of shot.poses) child(`pose.${pose.id}`, 'pose', posePrompt(shot, pose, style), { gate: 'pose' });
    }
    // data shots keep only the keyframe, used as a backdrop
    jobs.get(kfHash).keys = [...(jobs.get(kfHash).keys ?? []), kfId];
  }
  return [...jobs.values()];
}

/** Every key a cut must have in assets.json, mapped to its file. */
export function planMap(shots, style, styleRefSha) {
  const map = {};
  for (const j of planAssets(shots, style, styleRefSha)) map[j.key] = j.file;
  // shots sharing one keyframe still each need their own key
  for (const shot of shots) {
    const kf = planAssets([shot], style, styleRefSha).find((j) => j.kind === 'keyframe');
    map[`${shot.id}.keyframe`] = kf.file;
  }
  return map;
}

export default function assets(cut) {
  const mapFile = `${cut.dir}/assets.json`;
  const styleOf = (run) => run.json('style.json');
  return {
    id: `assets:${cut.id}`,
    kind: 'script',
    version: 1,
    inputs: (run) => (run.exists('style.json') ? [cut.shots, 'style.json', styleOf(run).ref] : [cut.shots, 'style.json']),
    outputs: () => [mapFile],
    async run(run, ctl) {
      const style = styleOf(run);
      const shots = run.json(cut.shots).shots;
      const provider = await pickProvider();
      mkdirSync(run.path('assets/raw'), { recursive: true });
      for (const dir of ['assets', 'assets/raw']) for (const f of readdirSync(run.path(dir))) if (f.startsWith('.part-')) rmSync(run.path(dir, f), { force: true });

      const refSha = fileSha(run.path(style.ref));
      const plan = planAssets(shots, style, refSha);
      const jobs = plan.map((j) => toJob(run, j, provider, run.path(style.ref)));
      ctl.log(`assets ${cut.id}: ${jobs.filter((j) => !j.done).length} of ${jobs.length} images to make with ${provider}`);
      const opts = {
        concurrency: Number(process.env.FACTORY_IMAGE_CONCURRENCY) || 4,
        deadline: ctl.deadline,
        estimateMs: provider === 'fake' ? 0 : 70_000,
        log: ctl.log,
      };
      let { left } = await runJobs(jobs, opts);
      if (left) return { more: `${left} images left in ${cut.id}` };
      // A plate made before its layers existed (or by an older run) is judged now, and redone if it kept an element.
      const stale = await stalePlates(run, plan);
      if (stale.length) {
        for (const j of stale) rmSync(run.path(j.file), { force: true });
        ctl.log(`assets ${cut.id}: ${stale.length} plate(s) still show a moving element, making them again`);
        ({ left } = await runJobs(plan.map((j) => toJob(run, j, provider, run.path(style.ref))), opts));
        if (left) return { more: `${left} images left in ${cut.id}` };
      }
      run.write(mapFile, planMap(shots, style, refSha));
    },
    async gate(run) {
      if (!run.exists(mapFile)) return [`${mapFile} is missing`];
      const have = run.json(mapFile);
      const want = planMap(run.json(cut.shots).shots, styleOf(run), fileSha(run.path(styleOf(run).ref)));
      const out = [];
      for (const [k, f] of Object.entries(want)) {
        if (have[k] !== f) out.push(`${k} is not in ${mapFile}`);
        else if (!existsSync(run.path(f))) out.push(`${k}: ${f} does not exist`);
      }
      const keyOf = Object.fromEntries(run.json(cut.shots).shots.map((s) => [s.id, s.key ?? 'green']));
      for (const [k, f] of Object.entries(want)) {
        if (!existsSync(run.path(f))) continue;
        const layer = k.match(/^(.+)\.layer\./);
        // A keyed layer is mostly transparent, so it is judged by the key gate, not the blank-image gate.
        const reasons = layer ? await checkKeyed(run.path(f), keyOf[layer[1]], LAYER_LIMITS) : await imageReasons(run.path(f));
        for (const r of reasons) out.push(`${k} (${f}): ${r}`);
      }
      for (const j of planAssets(run.json(cut.shots).shots, styleOf(run), fileSha(run.path(styleOf(run).ref))).filter(hasLayers)) {
        const files = plateFiles(run, j);
        if (files) for (const r of await checkRemoved(files.kf, files.plate, files.layers)) out.push(`${j.key} (${j.file}): ${r}`);
      }
      return out;
    },
  };
}

function toJob(run, j, provider, styleRefAbs) {
  const abs = (rel) => run.path(rel);
  const refs = j.refs.map((r) => (r === '@style' ? styleRefAbs : abs(r)));
  const done = existsSync(abs(j.file));
  const common = { prompt: j.prompt, refs, label: j.label, provider, ocr: j.kind !== 'layer', logFile: abs('gen.jsonl') };

  const run1 = async () => {
    if (j.gate === 'layer') return makeLayer(run, j, common);
    const kf = abs(j.refs[0]);
    const check = j.gate === 'plate' ? (tmp) => checkPlate(kf, tmp, j.layers.map((l) => ({ ...l, file: abs(l.file) })))
      : j.gate === 'pose' ? (tmp) => checkDrift(kf, tmp)
      : undefined;
    await makeImage({ ...common, out: abs(j.file), check });
  };
  return { id: j.id, deps: j.deps, done, run: run1 };
}

const hasLayers = (j) => j.kind === 'plate' && j.layers?.length;

// Absolute files for judging one plate against its layers, or null while any is missing.
function plateFiles(run, plate) {
  const layers = plate.layers.map((l) => ({ ...l, file: run.path(l.file) }));
  const files = [run.path(plate.refs[0]), run.path(plate.file), ...layers.map((l) => l.file)];
  return files.every((f) => existsSync(f)) ? { kf: files[0], plate: files[1], layers } : null;
}

async function stalePlates(run, plan) {
  const stale = [];
  for (const j of plan.filter(hasLayers)) {
    const files = plateFiles(run, j);
    if (files && (await checkRemoved(files.kf, files.plate, files.layers)).length) stale.push(j);
  }
  return stale;
}

// The model redraws a layer, so only its silhouette is trusted: the layer's pixels are cut from the keyframe.
// The raw model output is kept, so a better mask can be built again without new images.
async function makeLayer(run, j, common) {
  const out = run.path(j.file);
  const raw = run.path(j.rawFile);
  const keyframe = run.path(j.refs[0]);
  const tmpKeyed = `${out}.part-keyed.png`.replace(/([^/]+)$/, '.part-$1');
  const keyAndCheck = async (src) => {
    const { keyed } = await maskLayerFile(src, keyframe, tmpKeyed, j.keyColour);
    return keyedReasons(keyed, j.keyColour);
  };
  try {
    if (existsSync(raw) && !(await keyAndCheck(raw)).length) {
      await rename(tmpKeyed, out);
      return;
    }
    await makeImage({
      ...common,
      out: raw,
      // A sparse subject (thin steam) on a flat key colour is legitimate; the key gate judges the layer.
      limits: { ...IMAGE_LIMITS, minStd: 0, minRange: 0 },
      check: keyAndCheck,
      commit: async (tmp) => { await rename(tmp, raw); await rename(tmpKeyed, out); },
    });
  } finally {
    rmSync(tmpKeyed, { force: true });
  }
}
