// usage: node tts.mjs "<text>" "<style>" out.wav   (reads GEMINI_API_KEY from instagram-post-creator/.env; never prints it)
import { readFileSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
const [text, style, out] = process.argv.slice(2);
const env = readFileSync("/Users/divy/Developer/personal/instagram-post-creator/.env", "utf8");
const key = env.match(/^GEMINI_API_KEY=(.*)$/m)?.[1]?.trim().replace(/^["']|["']$/g, "");
const res = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
  method: "POST", headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
  body: JSON.stringify({ model: "gemini-3.8-flash-tts",
    input: [{ type: "user_input", content: [{ type: "text", text, annotations: [{ type: "speech_metadata", style }] }] }],
    response_format: { type: "audio" }, generation_config: { speech_config: [{ voice: "Sadachbia" }] } }) });
const raw = await res.text();
if (!res.ok) { console.error("HTTP", res.status, raw.slice(0, 300)); process.exit(1); }
const audio = JSON.parse(raw).steps?.flatMap(s => s.type === "model_output" ? s.content ?? [] : []).find(p => p.type === "audio" && p.data);
const buf = Buffer.from(audio.data, "base64");
const isWav = buf.subarray(0, 4).toString() === "RIFF";
writeFileSync(out + ".raw", buf);
const args = isWav ? ["-i", out + ".raw"] : ["-f", "s16le", "-ar", "24000", "-ac", "1", "-i", out + ".raw"];
spawnSync("ffmpeg", ["-loglevel", "error", "-y", ...args, "-ar", "44100", out], { stdio: "inherit" });
console.log("ok", out, isWav ? "(wav)" : "(pcm)", audio.mime_type ?? "");
