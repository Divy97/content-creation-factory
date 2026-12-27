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
import { ImageFailed, makeImage } from '../images/make.mjs';
import { keyframePrompt, layerPrompt, platePrompt, posePrompt } from '../images/prompts.mjs';
import { pickProvider } from '../images/providers.mjs';

const GEN_VERSION = 1;
const short = (h) => h.slice(0, 16);

// Layers the image model could not cut out, or could not paint out of the plate, after every try.
// They stay in the background and do not move. Shared by every cut of a run, by layer hash, so a later
// cut does not spend three more tries on the same element.
const BAKED = 'assets/baked.json';
const readBaked = (run) => new Set(run.exists(BAKED) ? run.json(BAKED) : []);
const STILL_IN_PLATE = /\(layer ([^)]+)\) is still in the plate/;

/**
 * The jobs of a cut, with their final file names. Pure: nothing is generated here.
 * @returns {{ id: string, key: string, kind: string, name: string, file: string, deps: string[], prompt: string, refs: string[], shot: string, label: string, gate?: 'plate'|'pose'|'layer', layer?: object, rawFile?: string }[]}
 */
export function planAssets(shots, style, styleRefSha, baked = new Set()) {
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
      const kept = [];
      for (const layer of shot.layers) {
        const prompt = layerPrompt(shot, layer, style);
        const rawHash = short(sha('layer-raw', prompt, kfHash, GEN_VERSION));
        const keyed = short(sha('layer', rawHash, shot.key, KEY_VERSION));
        if (baked.has(keyed)) continue;
        kept.push(layer);
        const file = `assets/layer-${keyed}.png`;
        add({ id: keyed, key: `${shot.id}.layer.${layer.id}`, kind: 'layer', file, rawFile: `assets/raw/layer-${rawHash}.png`, deps: [kfHash], prompt, refs: [keyframe.file], shot: shot.id, label: `${shot.id} layer ${layer.id}`, gate: 'layer', keyColour: shot.key ?? 'green' });
        layers.push({ id: layer.id, file, isolate: layer.isolate, job: keyed });
      }
      // The plate is judged against the layers' silhouettes, so it waits for them.
      // With every layer baked in, the keyframe itself is the plate.
      if (kept.length) child('plate', 'plate', platePrompt({ ...shot, layers: kept }, style), { gate: 'plate', layers, deps: [kfHash, ...layers.map((l) => l.job)] });
      else jobs.get(kfHash).aliases = [...(jobs.get(kfHash).aliases ?? []), `${shot.id}.plate`];
    } else if (shot.technique === 'stopmotion') {
      for (const pose of shot.poses) child(`pose.${pose.id}`, 'pose', posePrompt(shot, pose, style), { gate: 'pose' });
    }
    // data shots keep only the keyframe, used as a backdrop
    jobs.get(kfHash).keys = [...(jobs.get(kfHash).keys ?? []), kfId];
  }
  return [...jobs.values()];
}

/** Every key a cut must have in assets.json, mapped to its file. */
export function planMap(shots, style, styleRefSha, baked = new Set()) {
  const map = {};
  for (const j of planAssets(shots, style, styleRefSha, baked)) map[j.key] = j.file;
  // shots sharing one keyframe still each need their own key
  for (const shot of shots) {
    const kf = planAssets([shot], style, styleRefSha, baked).find((j) => j.kind === 'keyframe');
    map[`${shot.id}.keyframe`] = kf.file;
    for (const a of kf.aliases ?? []) map[a] = kf.file;
  }
  return map;
}

/** The "<shot>.layer.<id>" keys of the cut's layers that are baked into their plate. */
export function bakedKeys(shots, style, styleRefSha, baked) {
  const all = planAssets(shots, style, styleRefSha).filter((j) => j.kind === 'layer');
  return all.filter((j) => baked.has(j.id)).map((j) => j.key);
}

export default function assets(cut) {
  const mapFile = `${cut.dir}/assets.json`;
  const bakedFile = `${cut.dir}/baked.json`;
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
      const opts = {
        concurrency: Number(process.env.FACTORY_IMAGE_CONCURRENCY) || 4,
        deadline: ctl.deadline,
        estimateMs: provider === 'fake' ? 0 : 70_000,
        log: ctl.log,
      };
      const baked = readBaked(run);
      // Each round bakes at least one more layer, so this ends.
      for (let first = true; ; first = false) {
        const plan = planAssets(shots, style, refSha, baked);
        const bake = [];
        const jobsOf = () => plan.map((j) => toJob(run, j, provider, run.path(style.ref), bake));
        const jobs = jobsOf();
        if (first) ctl.log(`assets ${cut.id}: ${jobs.filter((j) => !j.done).length} of ${jobs.length} images to make with ${provider}`);
        let { left } = await runJobs(jobs, opts);
        if (left && !bake.length) return { more: `${left} images left in ${cut.id}` };
        // A plate made before its layers existed (or by an older run) is judged now, and redone if it kept an element.
        const stale = bake.length ? [] : await stalePlates(run, plan);
        if (stale.length) {
          for (const j of stale) rmSync(run.path(j.file), { force: true });
          ctl.log(`assets ${cut.id}: ${stale.length} plate(s) still show a moving element, making them again`);
          ({ left } = await runJobs(jobsOf(), opts));
          if (left && !bake.length) return { more: `${left} images left in ${cut.id}` };
        }
        if (!bake.length) break;
        for (const b of bake) baked.add(b.hash);
        run.write(BAKED, [...baked].sort());
        ctl.log(`assets ${cut.id}: ${bake.map((b) => b.key).join(', ')} could not be separated from the picture, so it stays in the background and does not move`);
      }
      run.write(bakedFile, bakedKeys(shots, style, refSha, baked));
      run.write(mapFile, planMap(shots, style, refSha, baked));
    },
    async gate(run) {
      if (!run.exists(mapFile)) return [`${mapFile} is missing`];
      const have = run.json(mapFile);
      const baked = readBaked(run);
      const want = planMap(run.json(cut.shots).shots, styleOf(run), fileSha(run.path(styleOf(run).ref)), baked);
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
      for (const j of planAssets(run.json(cut.shots).shots, styleOf(run), fileSha(run.path(styleOf(run).ref)), baked).filter(hasLayers)) {
        const files = plateFiles(run, j);
        if (files) for (const r of await checkRemoved(files.kf, files.plate, files.layers)) out.push(`${j.key} (${j.file}): ${r}`);
      }
      return out;
    },
  };
}

/**
 * `bake` collects the layers this job gave up on. A layer the model cannot cut out, or a plate that keeps
 * showing a layer, is not an error: the element stays in the background and the next round replans without it.
 */
function toJob(run, j, provider, styleRefAbs, bake = []) {
  const abs = (rel) => run.path(rel);
  const refs = j.refs.map((r) => (r === '@style' ? styleRefAbs : abs(r)));
  const done = existsSync(abs(j.file));
  const common = { prompt: j.prompt, refs, label: j.label, provider, ocr: j.kind !== 'layer', logFile: abs('gen.jsonl') };

  const giveUp = (e, layers) => {
    if (!(e instanceof ImageFailed) || !layers.length) throw e;
    bake.push(...layers);
  };
  const run1 = async () => {
    if (j.gate === 'layer') {
      try {
        return await makeLayer(run, j, common);
      } catch (e) {
        return giveUp(e, [{ key: j.key, hash: j.id }]);
      }
    }
    // A layer of this plate was just given up, so the plate is planned again without it.
    if (j.gate === 'plate' && j.layers.some((l) => !existsSync(abs(l.file)))) return;
    const kf = abs(j.refs[0]);
    const check = j.gate === 'plate' ? (tmp) => checkPlate(kf, tmp, j.layers.map((l) => ({ ...l, file: abs(l.file) })))
      : j.gate === 'pose' ? (tmp) => checkDrift(kf, tmp)
      : undefined;
    try {
      await makeImage({ ...common, out: abs(j.file), check });
    } catch (e) {
      if (j.gate !== 'plate') throw e;
      // Only a plate that kept its elements is given up on; a camera that moved is a real failure.
      const ids = (e.reasons ?? []).map((r) => r.match(STILL_IN_PLATE)?.[1]);
      if (!ids.length || ids.some((id) => !id)) throw e;
      giveUp(e, j.layers.filter((l) => ids.includes(l.id)).map((l) => ({ key: `${j.shot}.layer.${l.id}`, hash: l.job })));
    }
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
