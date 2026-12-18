const QUIET = 0.9; // seconds of true silence a hush gives

/** What the mixer plays and when. A hush is not a sound: it stops the room. */
export function audioPlan(plan) {
  const cues = [];
  const hushes = [];
  for (const shot of plan.shots) {
    for (const s of shot.sfx) {
      if (s.name === "hush") hushes.push({ at: s.at, dur: s.dur || QUIET });
      else cues.push({ name: s.name, at: s.at, gain: s.gain ?? 1, shot: shot.id });
    }
    if (shot.transition === "whip" && !cues.some((c) => c.name === "whoosh" && Math.abs(c.at - shot.start) < 0.4))
      cues.push({ name: "whoosh", at: Math.max(0, shot.start - 0.22), gain: 0.8, shot: shot.id });
  }
  cues.sort((a, b) => a.at - b.at);
  return { seconds: plan.seconds, cues, hushes };
}
