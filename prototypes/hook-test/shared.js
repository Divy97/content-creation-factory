// shared beats for both hook versions (seeded, deterministic)
let seed = 2051;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
function addPuff(tl, cx, cy, t) {
  const host = document.getElementById("puffs");
  for (let i = 0; i < 60; i++) {
    const p = document.createElement("div");
    p.className = "puff";
    const s = 4 + rnd() * 16;
    p.style.width = p.style.height = s + "px";
    p.style.left = cx + (rnd() - 0.5) * 500 + "px";
    p.style.top = cy + (rnd() - 0.5) * 60 + "px";
    host.appendChild(p);
    gsap.set(p, { opacity: 0 });
    tl.fromTo(p, { opacity: 0.0, y: 0, x: 0, scale: 0.4 },
      { opacity: 0.85, y: -60 - rnd() * 200, x: (rnd() - 0.5) * 160, scale: 1, duration: 0.35, ease: "power2.out" }, t + rnd() * 0.08);
    tl.to(p, { opacity: 0, y: "+=40", duration: 1.6, ease: "sine.in" }, t + 0.45);
  }
}
function addShake(tl, t) {
  [10, -9, 7, -5, 3, 0].forEach((x, i) => tl.to("#world", { x, y: -x * 0.4, duration: 0.035, ease: "none" }, t + i * 0.035));
}
function addCaption(tl) {
  gsap.set(["#caption .l1", "#caption .l2"], { opacity: 0 });
  tl.fromTo("#caption .l1", { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.3, ease: "power3.out" }, 0.75);
  tl.fromTo("#caption .l2", { opacity: 0, y: 20 }, { opacity: 1, y: 0, duration: 0.3, ease: "power3.out" }, 2.45);
}
