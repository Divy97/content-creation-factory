import { copyFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { hyperframes } from "../scene/hyperframes.mjs";
import { probe } from "../scene/media.mjs";
import { contactSheet } from "../scene/sheet.mjs";

const isFix = (cut) => cut.id === "final" || cut.id.startsWith("fix-");

/** Renders one cut. The final cut and each fix write out/final.mp4, a language cut writes out/final.<lang>.mp4. */
export default function render(cut) {
  const video = `${cut.dir}/video.mp4`;
  const sheet = `${cut.dir}/sheet.jpg`;
  const shipped = cut.id === "draft" ? [] : isFix(cut) ? ["out/final.mp4", "out/sheet.jpg"] : [`out/final.${cut.lang}.mp4`];
  return {
    id: `render:${cut.id}`,
    kind: "script",
    version: 1,
    inputs: () => [`${cut.dir}/build.json`],
    outputs: () => [video, sheet, `${cut.dir}/frames`, ...shipped],
    async run(run, { log }) {
      const t0 = Date.now();
      const out = run.path(video);
      mkdirSync(dirname(out), { recursive: true });
      const res = await hyperframes(["render", run.path(`${cut.dir}/project`), "--quality", "standard", "--fps", "30", "--output", out]);
      if (res.code !== 0) throw new Error(`hyperframes render failed: ${(res.stderr || res.stdout.toString()).trim().split("\n").slice(-6).join(" | ")}`);
      const info = await probe(out);
      const built = run.json(`${cut.dir}/build.json`);
      await contactSheet({ video: out, spans: built.shots, framesDir: run.path(`${cut.dir}/frames`), sheet: run.path(sheet) });
      run.write(`${cut.dir}/render.json`, { seconds: info.seconds, width: info.width, height: info.height, audio: info.audio, renderSeconds: Number(((Date.now() - t0) / 1000).toFixed(1)) });
      for (const rel of shipped) {
        mkdirSync(dirname(run.path(rel)), { recursive: true });
        copyFileSync(rel.endsWith(".jpg") ? run.path(sheet) : out, run.path(rel));
      }
      if (shipped.length) log(`done, ${info.seconds.toFixed(1)} s video`);
    },
    async gate(run) {
      const info = await probe(run.path(video));
      const want = run.json(`${cut.dir}/build.json`).seconds;
      const reasons = [];
      if (info.width !== 1080 || info.height !== 1920) reasons.push(`video is ${info.width} by ${info.height}, expected 1080 by 1920`);
      if (!info.audio) reasons.push("video has no audio track");
      if (Math.abs(info.seconds - want) > 0.6) reasons.push(`video lasts ${info.seconds.toFixed(1)} s, the plan says ${want} s`);
      return reasons;
    },
  };
}
