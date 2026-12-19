// The scene engine. It reads one resolved plan and builds one paused GSAP timeline.
// Node imports this file too, for the math and the registry names, so nothing touches the DOM at load.
(function (root) {
  "use strict";

  const W = 1080;
  const H = 1920;
  const BASE = 1.035; // a little overscan at zoom 1, so shake and drift have room to move
  const BLEED = 260; // mirrored strip beyond an edge that a cut-out touches
  const BAND = { top: 1380, bottom: 1500 };
  const FOLLOW = 1.35; // rotation settles after position does

  const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  const mix = (a, b, p) => a + (b - a) * p;
  const smooth = (p) => ((p = clamp(p, 0, 1)), p * p * (3 - 2 * p));

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const noise = (seed, i) => rng(seed * 7919 + i * 104729)() * 2 - 1;

  // ---------------------------------------------------------------- camera

  const REST = { zoom: 1, fx: W / 2, fy: H / 2 };

  function reach(zoom, size) {
    const half = size / (2 * BASE * zoom);
    return [half, size - half];
  }

  function aim(key) {
    const zoom = Math.max(1, key.zoom ?? 1);
    return { zoom, fx: clamp(key.fx ?? W / 2, ...reach(zoom, W)), fy: clamp(key.fy ?? H / 2, ...reach(zoom, H)) };
  }

  const LEAD = 0.25; // a fade or a whip shows a shot this long before its start and after its end
  const SNAP = 0.8; // a shorter move is a hit on a word and keeps its own timing
  const ACCENT = 1.2; // how much faster a move runs inside the window the director gave it
  const PACE = 0.014; // the least a camera travels per second, as a share of the frame

  // Progress 0 to 1 over [from, to], never standing still, fastest in the middle of [at, at + dur].
  // Ends that meet another move of the same shot ramp, so one move melts into the next.
  function glide(from, to, at, dur, soft) {
    const n = Math.max(2, Math.ceil((to - from) * 60));
    const step = (to - from) / n;
    const sum = [0];
    for (let i = 0; i < n; i++) {
      const t = from + (i + 0.5) * step;
      const p = (t - at) / dur;
      let speed = 0.7 + (p > 0 && p < 1 ? ACCENT * Math.sin(Math.PI * p) ** 2 : 0);
      if (soft.start) speed *= smooth((t - from) / 0.6);
      if (soft.end) speed *= smooth((to - t) / 0.6);
      sum.push(sum[i] + speed);
    }
    return (t) => {
      const x = clamp((t - from) / step, 0, n);
      const i = Math.min(n - 1, Math.floor(x));
      return mix(sum[i], sum[i + 1], x - i) / sum[n];
    };
  }

  /**
   * The camera of one shot as a function of time. A camera that waits after a cut, or stops before the next one, reads
   * as a video that hangs, so the moves are spread over the whole shot: it is under way on the first frame and
   * still moving on the last, and swells on the word each move is tied to.
   */
  function cameraPath(keys, start, end, ease) {
    const from = start - LEAD;
    const to = end + LEAD;
    const opens = keys.length > 0 && keys[0].dur === 0;
    const vector = (key) => { const a = aim(key); return [Math.log(a.zoom), a.fx, a.fy]; };
    const open = vector(opens ? keys[0] : REST);
    const moves = keys.slice(opens ? 1 : 0);
    const slow = moves.filter((m) => m.dur >= SNAP);
    const middle = (m) => m.at + m.dur / 2;
    const parts = [];
    let was = open;
    const travel = [0, 0, 0];
    for (const m of moves) {
      const target = vector(m);
      const by = target.map((v, i) => v - was[i]);
      was = target;
      const i = slow.indexOf(m);
      if (i < 0) {
        const curve = ease(m.ease || "sine.inOut");
        parts.push({ by, at: (t) => (m.dur > 0 ? curve(clamp((t - m.at) / m.dur, 0, 1)) : t >= m.at ? 1 : 0) });
        continue;
      }
      by.forEach((v, k) => { travel[k] += v; });
      const a = i ? middle(slow[i - 1]) : from;
      const b = i + 1 < slow.length ? middle(slow[i + 1]) : to;
      parts.push({ by, at: glide(a, Math.max(b, a + 0.1), m.at, m.dur, { start: i > 0, end: i + 1 < slow.length }) });
    }
    // A shot whose moves cover too little ground gets a slow push, or a slower pull when it is pulling back.
    const pace = (Math.abs(travel[0]) + Math.hypot(travel[1] / W, travel[2] / H)) / (to - from);
    const extra = Math.max(0, PACE - pace);
    const back = travel[0] < -0.005;
    return (time) => {
      const t = clamp(time, from, to);
      const at = [...open];
      for (const part of parts) {
        const p = part.at(t);
        for (let k = 0; k < 3; k++) at[k] += part.by[k] * p;
      }
      return { zoom: Math.exp(at[0] + extra * (back ? to - t : t - from)), fx: at[1], fy: at[2] };
    };
  }

  function shakeAt(hits, t) {
    let x = 0;
    let y = 0;
    for (const hit of hits) {
      const age = t - hit.at;
      if (age < 0 || age > 0.6) continue;
      const amp = 15 * clamp(hit.strength ?? 1, 0, 2) * Math.exp(-age * 8.5);
      x += amp * Math.sin(age * 82);
      y -= amp * 0.6 * Math.sin(age * 67 + 0.9);
    }
    return { x, y };
  }

  // Where a full-frame sheet at this depth lands. Depth 0 is the plate and it always covers the canvas.
  function view(cam, depth, shake) {
    const zoom = Math.max(1, cam.zoom);
    const d = depth || 0;
    const s = BASE * zoom * (1 + (zoom - 1) * d * 0.4);
    const room = d > 0 ? 60 : 0;
    const axis = (focus, size, push) => {
      const [lo, hi] = reach(zoom, size);
      const centre = clamp(focus, lo, hi) - size / 2;
      const pos = size / 2 - (size / 2 + centre * (1 + d * 0.6)) * s + push * (1 + d * 0.5);
      return clamp(pos, size - size * s - room, room);
    };
    return { x: axis(cam.fx, W, shake ? shake.x : 0), y: axis(cam.fy, H, shake ? shake.y : 0), scale: s };
  }

  // ---------------------------------------------------------------- numbers

  const NUMBER = /\d[\d,]*(?:\.\d+)?/;

  function group(digits, sample) {
    if (!sample.includes(",")) return digits;
    const tail = digits.slice(-3);
    const head = digits.slice(0, -3);
    if (!head) return tail;
    const indian = /,\d{2},/.test(sample) || /^\d{1,2},\d{2},\d{3}/.test(sample);
    return head.replace(indian ? /\B(?=(\d{2})+$)/g : /\B(?=(\d{3})+$)/g, ",") + "," + tail;
  }

  function countText(text, from, p) {
    const found = NUMBER.exec(text);
    if (!found || p >= 1) return text;
    const raw = found[0];
    const places = (raw.split(".")[1] || "").length;
    const value = mix(Number(from) || 0, Number(raw.replace(/,/g, "")), clamp(p, 0, 1));
    const [whole, rest] = value.toFixed(places).split(".");
    return text.slice(0, found.index) + group(whole, raw) + (rest ? "." + rest : "") + text.slice(found.index + raw.length);
  }

  // ---------------------------------------------------------------- dom helpers

  function el(tag, cls, parent, css) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (css) Object.assign(node.style, css);
    if (parent) parent.appendChild(node);
    return node;
  }
  const px = (n) => n + "px";
  const put = (node, x, y, scale, rot) => {
    node.style.transform = `translate(${x.toFixed(3)}px, ${y.toFixed(3)}px) rotate(${(rot || 0).toFixed(4)}deg) scale(${(scale ?? 1).toFixed(5)})`;
  };
  function picture(src, parent) {
    const img = el("img", "full", parent);
    img.alt = "";
    img.src = src;
    return img;
  }
  function rgba(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${n >> 16}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }
  const towards = (hex, to, p) => {
    const a = parseInt(hex.slice(1), 16);
    const b = parseInt(to.slice(1), 16);
    const c = [16, 8, 0].map((s) => Math.round(mix((a >> s) & 255, (b >> s) & 255, p)));
    return "#" + c.map((v) => v.toString(16).padStart(2, "0")).join("");
  };

  // A hand-cut outline: long straight snips with small misses, never a perfect rectangle.
  function cutEdge(node, rand, miss) {
    const w = node.offsetWidth;
    const h = node.offsetHeight;
    const pts = [];
    const side = (len, place) => {
      let at = 0;
      while (at < len) {
        pts.push(place(at, rand() * miss));
        at += 70 + rand() * 130;
      }
    };
    side(w, (a, m) => [a, m]);
    side(h, (a, m) => [w - m, a]);
    side(w, (a, m) => [w - a, h - m]);
    side(h, (a, m) => [m, h - a]);
    node.style.clipPath = `polygon(${pts.map(([x, y]) => `${x.toFixed(1)}px ${y.toFixed(1)}px`).join(",")})`;
  }
  const blob = (rand, n, miss) =>
    `polygon(${Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      const r = 50 - rand() * miss;
      return `${(50 + Math.cos(a) * r).toFixed(1)}% ${(50 + Math.sin(a) * r).toFixed(1)}%`;
    }).join(",")})`;

  // ---------------------------------------------------------------- enters

  const tilt = (layer) => (layer.pivot.x < W / 2 ? -1 : 1);
  function slide(axis, sign) {
    return (tl, node, layer, at, dur) => {
      const { x, y, w, h } = layer.box;
      const far = axis === "y" ? (sign > 0 ? H - y + 60 : -(y + h + 60)) : sign > 0 ? W - x + 60 : -(x + w + 60);
      const lean = axis === "y" ? tilt(layer) * 5 : -sign * 6;
      tl.fromTo(node, { [axis]: far }, { [axis]: 0, duration: dur, ease: "back.out(1.15)" }, at);
      tl.fromTo(node, { rotation: lean }, { rotation: 0, duration: dur * FOLLOW, ease: "back.out(2.2)" }, at);
    };
  }
  const enters = {
    none: () => {},
    fade: (tl, node, layer, at, dur) => tl.fromTo(node, { opacity: 0 }, { opacity: 1, duration: dur, ease: "sine.out" }, at),
    rise: slide("y", 1),
    left: slide("x", -1),
    right: slide("x", 1),
    drop: (tl, node, layer, at, dur) => {
      const fall = dur * 0.6;
      tl.fromTo(node, { y: -(layer.box.y + layer.box.h + 80) }, { y: 0, duration: fall, ease: "power2.in" }, at);
      tl.fromTo(node, { scaleY: 1.04, scaleX: 0.98 }, { scaleY: 0.93, scaleX: 1.04, duration: 0.07, ease: "power1.out" }, at + fall);
      tl.fromTo(node, { scaleY: 0.93, scaleX: 1.04 }, { scaleY: 1, scaleX: 1, duration: Math.max(0.2, dur - fall), ease: "elastic.out(1, 0.5)", immediateRender: false }, at + fall + 0.07);
    },
    pop: (tl, node, layer, at, dur) => {
      tl.fromTo(node, { scale: 0.01, rotation: tilt(layer) * 10 }, { scale: 1, rotation: 0, duration: dur, ease: "back.out(1.8)" }, at);
    },
  };

  // ---------------------------------------------------------------- idles: pure functions of time

  const idles = {
    none: () => null,
    sway: (t, i) => ({ x: 0, y: 0, rot: 0.75 * Math.sin(t * 1.7 + i.phase) + 0.2 * Math.sin(t * 3.1 + i.phase * 2) }),
    float: (t, i) => ({ x: 4 * Math.sin(t * 0.9 + i.phase), y: 9 * Math.sin(t * 1.35 + i.phase), rot: 0.35 * Math.sin(t * 1.1 + i.phase) }),
    // Nerves show when nobody is talking, so a tremble swells in the pauses of the voice.
    tremble: (t, i) => {
      const a = 0.22 + 0.78 * hush(i.gaps, t);
      return { x: a * 1.4 * Math.sin(t * 47 + i.phase), y: a * 1.2 * Math.sin(t * 53), rot: a * 0.6 * Math.sin(t * 35 + i.phase) };
    },
  };
  function hush(gaps, t) {
    let level = 0;
    for (const [from, to] of gaps) level = Math.max(level, smooth((t - from) / 0.15) * smooth((to - t) / 0.15));
    return level;
  }

  // ---------------------------------------------------------------- lights

  const falloff = (hex, r, hot) => {
    const core = towards(hex, "#ffffff", hot);
    const stops = [[0, core, 1], [0.1, core, 0.92], [0.24, hex, 0.66], [0.42, hex, 0.36], [0.62, hex, 0.14], [0.82, hex, 0.035], [1, hex, 0]];
    return stops.map(([p, c, a]) => `${rgba(c, a)} ${(p * r).toFixed(0)}px`).join(", ");
  };
  const level = (tl, node, from, to, at, dur) =>
    dur > 0
      ? tl.fromTo(node, { opacity: from }, { opacity: to, duration: dur, ease: "power2.out", immediateRender: false }, at)
      : tl.set(node, { opacity: to }, at);
  const STUTTER = [[0, 0.7], [0.045, 0.12], [0.1, 0.9], [0.15, 0.25]];

  function glowNode(light, scene) {
    const layer = light.layer && scene.layers[light.layer];
    const node = el("div", "light add", layer ? layer.skin : scene.behind, { opacity: 0 });
    node.style.background = `radial-gradient(circle at ${light.x}px ${light.y}px, ${falloff(light.color, light.r, layer ? 0.75 : 0.45)})`;
    if (layer) mask(node, layer.src);
    return node;
  }
  function mask(node, src) {
    node.classList.add("masked");
    node.style.webkitMaskImage = node.style.maskImage = `url("${src}")`;
  }
  // Every dark light on the same target is one dimmer, so events on it read like keyframes.
  function dimmer(light, scene) {
    const key = light.layer || "room";
    if (!scene.dimmers[key]) {
      const layer = light.layer && scene.layers[light.layer];
      const node = el("div", "light", layer ? layer.skin : scene.front, { opacity: 0, background: "var(--night)" });
      if (layer) mask(node, layer.src);
      scene.dimmers[key] = { node, level: 0 };
    }
    return scene.dimmers[key];
  }
  function dim(tl, light, scene) {
    const d = dimmer(light, scene);
    if (light.at <= scene.shot.start + 0.001 && light.dur === 0) d.node.style.opacity = light.to;
    level(tl, d.node, d.level, light.to, light.at, light.dur);
    d.level = light.to;
  }
  const lights = {
    dark: dim,
    glow: (tl, light, scene) => level(tl, glowNode(light, scene), 0, light.to, light.at, light.dur),
    flicker: (tl, light, scene) => {
      const node = glowNode(light, scene);
      const room = scene.dimmers.room;
      for (const [after, on] of STUTTER) {
        tl.set(node, { opacity: on * light.to }, light.at + after);
        if (room) tl.set(room.node, { opacity: room.level * (1 - on * 0.8) }, light.at + after);
      }
      level(tl, node, 0.25 * light.to, light.to, light.at + 0.2, light.dur);
      if (room) {
        level(tl, room.node, room.level * 0.8, 0, light.at + 0.2, light.dur);
        room.level = 0;
      }
    },
    spot: (tl, light, scene) => {
      const node = el("div", "light", scene.front, { opacity: 0 });
      node.style.background = `radial-gradient(circle at ${light.x}px ${light.y}px, transparent ${light.r * 0.62}px, var(--night-half) ${light.r}px, var(--night) ${light.r * 1.7}px)`;
      level(tl, node, 0, light.to, light.at, light.dur);
    },
  };

  // ---------------------------------------------------------------- particles: pure functions of age

  const sprites = {};
  function sprite(color) {
    if (sprites[color]) return sprites[color];
    const c = el("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    const fill = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (const [p, a] of [[0, 1], [0.25, 0.72], [0.5, 0.32], [0.75, 0.09], [1, 0]]) fill.addColorStop(p, rgba(color, a));
    g.fillStyle = fill;
    g.fillRect(0, 0, 128, 128);
    return (sprites[color] = c);
  }
  const stamp = (g, img, x, y, r, a) => {
    if (a <= 0.004 || r <= 0) return;
    g.globalAlpha = Math.min(1, a);
    g.drawImage(img, x - r, y - r, r * 2, r * 2);
  };
  const thrown = (v, drag, age) => (v * (1 - Math.exp(-drag * age))) / drag;

  const particles = {
    dust: (spec, rand) => {
      const motes = Array.from({ length: spec.count }, () => ({
        x: spec.x + (rand() + rand() - 1) * 330, y: spec.y + (rand() + rand() - 1) * 380,
        r: 1.5 + rand() * rand() * 5.5, up: 9 + rand() * 20, wob: 10 + rand() * 22, f: 0.4 + rand() * 0.8, p: rand() * 6.3, a: 0.35 + rand() * 0.6,
      }));
      return (g, age) => {
        const env = smooth(age / 0.9) * smooth((spec.dur - age) / 0.8);
        const img = sprite(spec.color);
        for (const m of motes) stamp(g, img, m.x + Math.sin(age * m.f + m.p) * m.wob, m.y - m.up * age, m.r * 1.6, env * m.a * (0.6 + 0.4 * Math.sin(age * 2.3 * m.f + m.p * 3)));
      };
    },
    puff: (spec, rand) => {
      const clouds = Array.from({ length: 34 }, () => {
        const a = rand() * 6.283;
        const v = 380 + rand() * 1250;
        return { x: (rand() - 0.5) * 420, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.42 - 150, r: 26 + rand() * 60, grow: 70 + rand() * 150, a: 0.2 + rand() * 0.26, life: 0.5 + rand() * 0.5 };
      });
      const grit = Array.from({ length: spec.count * 2 }, () => {
        const a = -Math.PI * (0.02 + rand() * 0.96);
        const v = 500 + rand() * 2600;
        return { x: (rand() - 0.5) * 460, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6, r: 1.4 + rand() * rand() * 6.5, drag: 3 + rand() * 3, life: 0.5 + rand() * 0.5, turn: rand() * 6 };
      });
      return (g, age) => {
        const img = sprite(spec.color);
        for (const c of clouds) {
          const p = age / (spec.dur * c.life);
          if (p >= 1) continue;
          stamp(g, img, spec.x + c.x + thrown(c.vx, 4.2, age), spec.y + thrown(c.vy, 4.2, age) - 14 * age, c.r + c.grow * Math.sqrt(p), c.a * smooth(age / 0.05) * (1 - p) ** 1.5);
        }
        g.fillStyle = spec.color;
        for (const c of grit) {
          const p = age / (spec.dur * c.life);
          if (p >= 1) continue;
          g.globalAlpha = (1 - p * p) * 0.9;
          const x = spec.x + c.x + thrown(c.vx, c.drag, age);
          const y = spec.y + thrown(c.vy, c.drag, age) + 210 * age * age;
          g.beginPath();
          for (let k = 0; k < 5; k++) g.lineTo(x + Math.cos(c.turn + k * 1.257) * c.r * (k % 2 ? 0.7 : 1), y + Math.sin(c.turn + k * 1.257) * c.r);
          g.fill();
        }
      };
    },
    sparks: (spec, rand) => {
      const bits = Array.from({ length: spec.count }, () => {
        const a = -Math.PI / 2 + (rand() - 0.5) * 2.5;
        const v = 420 + rand() * 1250;
        return { vx: Math.cos(a) * v, vy: Math.sin(a) * v, w: 2 + rand() * 4, drag: 1.6 + rand() * 1.6, life: 0.4 + rand() * 0.6, late: rand() * 0.12 };
      });
      return (g, age) => {
        const at = (b, t) => [spec.x + thrown(b.vx, b.drag, t), spec.y + thrown(b.vy, b.drag, t) + 520 * t * t];
        g.globalCompositeOperation = "lighter";
        g.lineCap = "round";
        for (const b of bits) {
          const t = age - b.late;
          const p = t / (spec.dur * b.life);
          if (p <= 0 || p >= 1) continue;
          const [x, y] = at(b, t);
          const [tx, ty] = at(b, Math.max(0, t - 0.04));
          g.globalAlpha = 1 - p * p;
          g.strokeStyle = towards("#fff4d0", spec.color, smooth(p * 1.6));
          g.lineWidth = b.w * (1 - p * 0.5);
          g.beginPath();
          g.moveTo(tx, ty);
          g.lineTo(x, y);
          g.stroke();
          stamp(g, sprite(spec.color), x, y, b.w * 5, (1 - p) * 0.35);
        }
        g.globalCompositeOperation = "source-over";
      };
    },
  };

  // ---------------------------------------------------------------- labels

  const emphasis = (text) => text.split(/(\*[^*]+\*)/).filter(Boolean).map((s) => (s[0] === "*" ? { text: s.slice(1, -1), hot: true } : { text: s, hot: false }));

  // "22 lakh" is one object: the number is coloured, the unit is not, and they never part.
  function numberLine(node, text) {
    const fit = el("span", "fit", node);
    const found = NUMBER.exec(text);
    if (!found) fit.textContent = text;
    else {
      fit.append(text.slice(0, found.index));
      const hot = el("span", "hot", fit);
      hot.textContent = found[0];
      fit.append(text.slice(found.index + found[0].length));
      fit.hot = hot;
    }
    return fit;
  }
  function words(node, text) {
    const out = [];
    for (const part of emphasis(text))
      for (const w of part.text.split(/\s+/).filter(Boolean)) {
        const span = el("span", part.hot ? "word hot" : "word", node);
        span.textContent = w;
        out.push(span);
        node.append(" ");
      }
    return out;
  }
  function fitText(node, width, max, min) {
    let size = max;
    node.style.fontSize = px(size);
    while (size > min && node.offsetWidth > width) node.style.fontSize = px((size -= 2));
    return size;
  }
  // Fewest lines that still read big. Each extra line must earn a larger size.
  function wrapText(node, width, sizes) {
    const lineHeight = () => parseFloat(getComputedStyle(node).lineHeight);
    sizes.some(([max, min], i) => {
      let size = max;
      const over = () => node.scrollWidth > width + 1 || node.offsetHeight > lineHeight() * (i + 1.3);
      node.style.fontSize = px(size);
      while (size > min && over()) node.style.fontSize = px((size -= 2));
      return !over();
    });
  }
  function aside(cls, text, parent) {
    if (!text) return null;
    const node = el("span", cls, parent);
    node.textContent = text;
    return node;
  }
  function count(tl, fit, label, at, dur) {
    if (label.countFrom === undefined || label.countFrom === null || !fit.hot) return;
    const whole = fit.hot.textContent;
    tl.fromTo(dial((p) => (fit.hot.textContent = countText(whole, label.countFrom, p))), { p: 0 }, { p: 1, duration: dur, ease: "power2.out" }, at);
  }
  // GSAP drives a setter, so the visual is right after any seek, forward or back.
  function dial(draw) {
    let now = 0;
    return { get p() { return now; }, set p(v) { now = v; draw(v); } };
  }

  const labels = {
    tag: {
      make(label, node, rand) {
        const swing = el("div", "swing", node);
        const sheet = el("div", "sheet", swing);
        aside("kicker", label.kicker, sheet);
        const main = el("span", "main", sheet);
        const fit = numberLine(main, label.text);
        fitText(fit, label.w - 84, 128, 44);
        aside("sub", label.sub, sheet);
        cutEdge(sheet, rand, 5);
        el("span", "hole", swing);
        swing.insertAdjacentHTML("beforeend", `<svg class="thread" viewBox="0 0 90 136"><path d="M50 126 C 22 92, 30 40, 60 6 M50 126 C 66 96, 70 50, 60 6" fill="none" stroke="var(--accent)" stroke-width="5" stroke-linecap="round"/></svg>`);
        return { swing, fit };
      },
      enter(tl, n, label, at, rand) {
        const origin = `${label.w - 40}px 36px`;
        const rest = (rand() > 0.5 ? 1 : -1) * (1.2 + rand() * 1.4);
        tl.fromTo(n.swing, { opacity: 0 }, { opacity: 1, duration: 0.12, ease: "none" }, at);
        tl.fromTo(n.swing, { y: -90 }, { y: 0, duration: 0.42, ease: "back.out(1.6)" }, at);
        tl.fromTo(n.swing, { rotation: rest - 15, transformOrigin: origin }, { rotation: rest, duration: 1.5, ease: "elastic.out(1, 0.34)" }, at + 0.05);
        tl.fromTo(n.fit, { scale: 0.72 }, { scale: 1, duration: 0.5, ease: "back.out(2.2)" }, at + 0.1);
        count(tl, n.fit, label, at + 0.1, 0.7);
      },
      exit: { y: -70, rotation: -10, opacity: 0, ease: "power2.in" },
    },
    note: {
      make(label, node, rand) {
        const swing = el("div", "swing", node);
        const sheet = el("div", "sheet", swing);
        aside("kicker", label.kicker, sheet);
        words(el("span", "main", sheet), label.text);
        aside("sub", label.sub, sheet);
        cutEdge(sheet, rand, 9);
        return { swing };
      },
      enter(tl, n, label, at, rand) {
        const side = label.x + label.w / 2 < W / 2 ? -1 : 1;
        const rest = (rand() - 0.5) * 3;
        tl.fromTo(n.swing, { opacity: 0 }, { opacity: 1, duration: 0.1, ease: "none" }, at);
        tl.fromTo(n.swing, { x: side * 260 }, { x: 0, duration: 0.5, ease: "back.out(1.25)" }, at);
        tl.fromTo(n.swing, { rotation: rest + side * 7 }, { rotation: rest, duration: 0.8, ease: "back.out(2.4)" }, at);
      },
      exit: { y: 50, opacity: 0, ease: "power2.in" },
    },
    title: {
      make(label, node) {
        el("div", "scrim", node);
        const swing = el("div", "", node, { position: "relative" });
        aside("kicker", label.kicker, swing);
        const main = el("span", "main", swing);
        const spans = words(main, label.text);
        wrapText(main, label.w, [[138, 72], [94, 60], [64, 44]]);
        const sub = aside("sub", label.sub, swing);
        return { swing, spans, sub };
      },
      enter(tl, n, label, at) {
        tl.fromTo(n.swing.previousSibling, { opacity: 0 }, { opacity: 1, duration: 0.35, ease: "sine.out" }, at);
        tl.fromTo(n.spans, { opacity: 0, y: 46, rotation: 3 }, { opacity: 1, y: 0, rotation: 0, duration: 0.42, ease: "back.out(1.7)" }, at);
        if (n.sub) tl.fromTo(n.sub, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.4, ease: "power3.out" }, at + 0.12);
      },
      exit: { y: -26, opacity: 0, ease: "power2.in" },
    },
    number: {
      make(label, node) {
        el("div", "scrim", node);
        const swing = el("div", "", node, { position: "relative" });
        aside("kicker", label.kicker, swing);
        const fit = numberLine(el("span", "main", swing), label.text);
        fitText(fit, label.w, 330, 90);
        const sub = aside("sub", label.sub, swing);
        return { swing, fit, sub };
      },
      enter(tl, n, label, at) {
        tl.fromTo(n.swing.previousSibling, { opacity: 0 }, { opacity: 1, duration: 0.3, ease: "sine.out" }, at);
        tl.fromTo(n.swing, { opacity: 0 }, { opacity: 1, duration: 0.1, ease: "none" }, at);
        tl.fromTo(n.fit, { scale: 1.35 }, { scale: 1, duration: 0.45, ease: "back.out(1.6)" }, at);
        if (n.sub) tl.fromTo(n.sub, { opacity: 0, y: 24 }, { opacity: 1, y: 0, duration: 0.4, ease: "power3.out" }, at + 0.35);
        count(tl, n.fit, label, at, 0.9);
      },
      exit: { scale: 0.94, opacity: 0, ease: "power2.in" },
    },
  };

  function keepClear(node, y, h) {
    if (y + h > BAND.top - 16 && y < BAND.bottom) y = y >= BAND.top ? BAND.bottom + 16 : BAND.top - 16 - h;
    node.style.top = px(clamp(y, 70, H - 70 - h));
  }

  // ---------------------------------------------------------------- marks: data drawn by code

  function says(cls, text, parent, x, y) {
    const node = el("span", cls, parent, { left: px(x), top: px(y) });
    node.textContent = text;
    return node;
  }
  function counted(tl, node, text, at, dur, ease = "power2.out") {
    tl.fromTo(dial((p) => (node.textContent = countText(text, 0, p))), { p: 0 }, { p: 1, duration: dur, ease }, at);
    tl.fromTo(node, { opacity: 0 }, { opacity: 1, duration: 0.15, ease: "none" }, at);
  }
  const marks = {
    bars(tl, mark, node, rand) {
      const items = mark.items;
      const max = Math.max(...items.map((i) => i.value));
      const step = Math.min(240, mark.h / items.length);
      const thick = clamp(step - 112, 34, 96);
      const each = mark.dur / items.length;
      const texts = items.map((item) => says("value", item.text, node, 0, 0));
      const room = mark.w - Math.max(...texts.map((t) => t.offsetWidth)) - 28;
      items.forEach((item, i) => {
        const y = i * step;
        const at = mark.at + i * each;
        const long = Math.max(8, (item.value / max) * room);
        const name = says("name", item.name, node, 0, y);
        const bar = el("i", "piece " + (item.hero ? "hero" : "plain"), el("div", "cast", node), { left: 0, top: px(y + 62), width: px(long), height: px(thick), transformOrigin: "0 50%" });
        cutEdge(bar, rand, 5);
        Object.assign(texts[i].style, { left: px(long + 26), top: px(y + 62 + thick / 2 - 32) });
        tl.fromTo(name, { opacity: 0, x: -30 }, { opacity: 1, x: 0, duration: 0.3, ease: "power3.out" }, at);
        tl.fromTo(bar, { scaleX: 0 }, { scaleX: 1, duration: Math.max(0.5, each * 0.85), ease: "power3.out" }, at + 0.08);
        counted(tl, texts[i], item.text, at + 0.15, Math.max(0.4, each * 0.75));
      });
      el("i", "base", node, { left: "-3px", top: px(48), width: "5px", height: px((items.length - 1) * step + thick + 28) });
      return (items.length - 1) * step + 62 + thick;
    },
    units(tl, mark, node, rand) {
      const per = mark.per || 1;
      const head = 88;
      const gap = 46;
      const key = mark.unit ? 84 : 0;
      const tall = (cols) => mark.items.reduce((sum, i) => sum + head + Math.ceil(i.value / per / cols) * (mark.w / cols), 0) + gap * (mark.items.length - 1) + key;
      let cols = 4;
      while (cols < 24 && tall(cols) > mark.h) cols++;
      const pitch = mark.w / cols;
      const d = pitch * 0.84;
      const each = mark.dur / mark.items.length;
      const disc = (parent, x, y, size, hero) => el("i", "piece " + (hero ? "hero" : "plain"), parent, { left: px(x), top: px(y), width: px(size), height: px(size), clipPath: blob(rand, 22, 2.6) });
      let y = 0;
      mark.items.forEach((item, i) => {
        const at = mark.at + i * each;
        const n = item.value / per;
        const name = says("name", item.name, node, 0, y + 18);
        const value = says("value", item.text, node, 0, y);
        value.style.left = px(mark.w - value.offsetWidth);
        tl.fromTo(name, { opacity: 0, x: -30 }, { opacity: 1, x: 0, duration: 0.3, ease: "power3.out" }, at);
        counted(tl, value, item.text, at + 0.12, each * 0.75, "none");
        const cast = el("div", "cast", node);
        for (let k = 0; k < Math.ceil(n); k++) {
          const piece = disc(cast, (k % cols) * pitch + (rand() - 0.5) * 4, y + head + Math.floor(k / cols) * pitch + (rand() - 0.5) * 4, d, item.hero);
          const part = Math.min(1, n - k);
          if (part < 1) piece.style.clipPath = `inset(0 ${((1 - part) * 100).toFixed(1)}% 0 0)`;
          tl.fromTo(piece, { scale: 0, rotation: -50 + rand() * 100 }, { scale: 1, rotation: 0, duration: 0.34, ease: "back.out(2.2)" }, at + 0.12 + (k / Math.ceil(n)) * each * 0.75);
        }
        y += head + Math.ceil(n / cols) * pitch + gap;
      });
      if (!mark.unit) return y - gap;
      disc(node, 0, y + 2, 40, false);
      says("key", "= " + mark.unit, node, 56, y + 4);
      return y + 46;
    },
    line(tl, mark, node) {
      const items = mark.items;
      const max = Math.max(...items.map((i) => i.value));
      const top = 100;
      const floor = mark.h - 70;
      const at = (i) => [(i / (items.length - 1)) * mark.w, floor - (items[i].value / max) * (floor - top)];
      const pts = items.map((_, i) => at(i));
      const hero = items.findIndex((i) => i.hero);
      const star = hero < 0 ? items.length - 1 : hero;
      const color = mark.paper ? "var(--accent)" : "var(--accent-bright)";
      node.insertAdjacentHTML("beforeend", `<svg width="${Number(mark.w)}" height="${Number(mark.h)}"><path d="M${pts.map((p) => p.map((v) => v.toFixed(1)).join(" ")).join("L")}" fill="none" stroke="${color}" stroke-width="13" stroke-linecap="round" stroke-linejoin="round"/></svg>`);
      const path = node.querySelector("path");
      const length = path.getTotalLength();
      path.style.strokeDasharray = length;
      tl.fromTo(path, { strokeDashoffset: length }, { strokeDashoffset: 0, duration: mark.dur, ease: "power1.inOut" }, mark.at);
      el("i", "base", node, { left: 0, top: px(floor + 8), width: px(mark.w), height: "5px" });
      [...new Set([0, star, items.length - 1])].forEach((i) => {
        const [x, y] = pts[i];
        const when = mark.at + mark.dur * (i / (items.length - 1)) * 0.92;
        const place = (n, yy) => ((n.style.left = px(clamp(x - n.offsetWidth / 2, 0, mark.w - n.offsetWidth))), (n.style.top = px(yy)));
        const dot = el("i", "piece " + (i === star ? "hero" : "plain"), node, { left: px(x - 19), top: px(y - 19), width: "38px", height: "38px", borderRadius: "50%" });
        const value = says("value", items[i].text, node, 0, 0);
        const name = says("key", items[i].name, node, 0, 0);
        place(value, y - 98);
        place(name, floor + 26);
        tl.fromTo(dot, { scale: 0 }, { scale: 1, duration: 0.35, ease: "back.out(2.4)" }, when);
        tl.fromTo([value, name], { opacity: 0, y: 16 }, { opacity: 1, y: 0, duration: 0.3, ease: "power3.out" }, when);
      });
      return mark.h;
    },
  };

  function buildMark(tl, mark, shot, parent, rand) {
    const node = el("div", "mark" + (mark.paper ? " on-paper" : ""), parent, { left: px(mark.x), top: px(mark.y), width: px(mark.w) });
    const card = mark.paper && el("div", "card", node);
    const inner = el("div", "", node, { position: "absolute", left: 0, top: 0, width: px(mark.w) });
    const high = marks[mark.type](tl, mark, inner, rand);
    node.style.height = px(high);
    const pad = mark.paper ? 48 : 0;
    keepClear(node, mark.y - pad, high + pad * 2);
    node.style.top = px(parseFloat(node.style.top) + pad);
    if (card) {
      cutEdge(el("i", "", card), rand, 9);
      tl.fromTo(node, { opacity: 0 }, { opacity: 1, duration: 0.12, ease: "none" }, mark.at - 0.3);
      tl.fromTo(node, { y: 170, rotation: -3 }, { y: 0, rotation: 0, duration: 0.55, ease: "back.out(1.3)" }, mark.at - 0.3);
    }
  }

  // ---------------------------------------------------------------- techniques: what fills the frame

  const still = (shot, scene) => {
    const src = shot.images.plate || shot.images.keyframe;
    if (src) picture(src, scene.ground);
    else scene.ground.classList.add("board", "full");
  };
  // How strongly each pose shows at t. A pose dissolves in over its fade on top of the one before, which is
  // solid by then, so at most two are visible and only the newest is partly see-through.
  function poseMix(poses, t) {
    let now = 0;
    while (now + 1 < poses.length && t >= poses[now + 1].at) now++;
    const into = now && poses[now].fade > 0 ? smooth((t - poses[now].at) / poses[now].fade) : 1;
    return poses.map((_, i) => (i === now ? into : i === now - 1 && into < 1 ? 1 : 0));
  }
  const techniques = {
    layers: still,
    data: still,
    // Poses dissolve into each other on their beat, each sitting a hair off, like paper nudged by hand under a camera.
    // The offset is fixed per pose: a nudge that keeps changing while a pose is held reads as jitter.
    stopmotion(shot, scene) {
      const frames = shot.poses.map((pose, i) => {
        const box = el("div", "node", scene.ground, { visibility: "hidden", opacity: 0 });
        picture(pose.src, box);
        const seed = shot.seed + i * 31;
        const s = 1.018;
        put(box, noise(seed, 1) * 3.2 - (W * (s - 1)) / 2, noise(seed, 2) * 3.2 - (H * (s - 1)) / 2, s, 0);
        box.firstChild.style.transform = `rotate(${(noise(seed, 3) * 0.16).toFixed(3)}deg)`;
        return { at: pose.at, fade: pose.fade, box };
      });
      scene.onFrame((t) => {
        poseMix(frames, t).forEach((a, i) => {
          frames[i].box.style.visibility = a > 0 ? "inherit" : "hidden";
          frames[i].box.style.opacity = a.toFixed(3);
        });
      });
    },
  };

  // ---------------------------------------------------------------- transitions

  const transitions = {
    cut: { half: 0, play() {} },
    fade: { half: 0.22, play: (tl, out, into, at) => tl.fromTo(into, { opacity: 0 }, { opacity: 1, duration: 0.44, ease: "sine.inOut" }, at - 0.22) },
    whip: {
      half: 0.2,
      play(tl, out, into, at, i) {
        const way = i % 2 ? 1 : -1;
        const pan = { duration: 0.4, ease: "power3.inOut", immediateRender: false };
        tl.set(out.parentNode, { filter: "url(#whip)" }, at - 0.2);
        tl.fromTo(out, { x: 0 }, { x: way * W, ...pan }, at - 0.2);
        tl.fromTo(into, { x: -way * W }, { x: 0, ...pan }, at - 0.2);
        const blur = document.querySelector("#whip feGaussianBlur");
        tl.fromTo(dial((v) => blur.setAttribute("stdDeviation", `${(Math.sin(v * Math.PI) * 70).toFixed(1)} 0`)), { p: 0 }, { p: 1, duration: 0.4, ease: "power2.inOut" }, at - 0.2);
        tl.set(out.parentNode, { filter: "none" }, at + 0.2);
      },
    },
  };

  // ---------------------------------------------------------------- layers

  function buildLayer(tl, layer, scene) {
    const { shot } = scene;
    const nest = (parent) => el("div", "node", parent);
    const cam = el("div", "cam", scene.sheets);
    const enter = nest(cam);
    const move = nest(enter);
    const idle = nest(move);
    const skin = nest(idle);
    skin.style.filter = `drop-shadow(0 ${px(8 + layer.depth * 14)} ${px(9 + layer.depth * 16)} rgba(0,0,0,0.42))`;
    picture(layer.src, skin);
    for (const edge of layer.touch) bleed(edge, layer.src, skin);
    const pivot = `${layer.pivot.x}px ${layer.pivot.y}px`;
    for (const n of [enter, move]) n.style.transformOrigin = pivot;
    scene.layers[layer.id] = { skin, src: layer.src };

    const { type, at, dur } = layer.enter;
    if (type !== "none" || at > shot.start + 0.001) {
      gsap.set(cam, { autoAlpha: 0 });
      tl.set(cam, { autoAlpha: 1 }, at);
    }
    enters[type](tl, enter, layer, at, dur);

    let was = { x: 0, y: 0, scale: 1, rotation: 0, opacity: 1 };
    for (const m of layer.moves) {
      const next = { x: m.x ?? was.x, y: m.y ?? was.y, scale: m.scale ?? was.scale, rotation: m.rotate ?? was.rotation, opacity: m.opacity ?? was.opacity };
      tween(tl, move, was, next, m);
      was = next;
    }

    const ease = { phase: rng(layer.seed)() * 6.28, gaps: scene.gaps };
    const settled = type === "none" ? shot.start : at + dur;
    scene.onFrame((t, cameraState, shake) => {
      const v = view(cameraState, layer.depth, shake);
      put(cam, v.x, v.y, v.scale);
      const i = idles[layer.idle](t, ease);
      if (!i) return;
      const k = smooth((t - settled) / 0.7);
      idle.style.transformOrigin = pivot;
      put(idle, i.x * k, i.y * k, 1, i.rot * k);
    });
  }

  // A big move winds up the other way first and settles past its mark. A named ease opts out.
  function tween(tl, node, was, next, m) {
    const size = Math.hypot(next.x - was.x, next.y - was.y) + Math.abs(next.scale - was.scale) * 420 + Math.abs(next.rotation - was.rotation) * 7;
    if (m.ease || size < 55 || m.dur < 0.3) {
      tl.fromTo(node, was, { ...next, duration: m.dur, ease: m.ease || "sine.inOut", immediateRender: false }, m.at);
      return;
    }
    const wind = { ...was };
    for (const k of ["x", "y", "scale", "rotation"]) wind[k] = was[k] - (next[k] - was[k]) * 0.09;
    const first = Math.min(0.24, m.dur * 0.28);
    tl.fromTo(node, was, { ...wind, duration: first, ease: "sine.out", immediateRender: false }, m.at);
    tl.fromTo(node, wind, { ...next, duration: m.dur - first, ease: "back.out(1.25)", immediateRender: false }, m.at + first);
  }

  // A cut-out that runs off the frame is mirrored past the edge, so an overshoot never shows a sliced arm.
  function bleed(edge, src, skin) {
    const side = edge === "left" || edge === "right";
    const size = side ? W : H;
    const near = edge === "left" || edge === "top";
    const box = el("div", "bleed", skin, side
      ? { left: px(near ? -BLEED : W - 1), top: 0, width: px(BLEED), height: px(H) }
      : { left: 0, top: px(near ? -BLEED : H - 1), width: px(W), height: px(BLEED) });
    const img = el("img", "", box, { transform: side ? "scaleX(-1)" : "scaleY(-1)", [side ? "left" : "top"]: px(near ? BLEED - size : 0) });
    img.alt = "";
    img.src = src;
  }

  // ---------------------------------------------------------------- shots, captions, mount

  function buildShot(tl, shot, plan, stage) {
    const section = el("section", "shot", stage);
    section.id = "shot-" + shot.id;
    const world = el("div", "world", section);
    const ground = el("div", "cam", world);
    const behind = el("div", "cam", world);
    const sheets = el("div", "world", world);
    const front = el("div", "cam", world);
    const frames = [];
    const scene = { shot, gaps: plan.gaps, ground, behind, sheets, front, layers: {}, dimmers: {}, onFrame: (fn) => frames.push(fn) };
    const rand = rng(shot.seed);

    techniques[shot.technique](shot, scene);
    for (const layer of shot.layers) buildLayer(tl, layer, scene);
    for (const light of shot.lights) lights[light.type](tl, light, scene);

    if (shot.particles.length) {
      const canvas = el("canvas", "particles", front);
      canvas.width = W;
      canvas.height = H;
      const g = canvas.getContext("2d");
      const live = shot.particles.map((spec) => ({ spec, draw: particles[spec.type](spec, rand) }));
      scene.onFrame((t) => {
        g.clearRect(0, 0, W, H);
        for (const { spec, draw } of live) if (t >= spec.at && t <= spec.at + spec.dur) draw(g, t - spec.at);
        g.globalAlpha = 1;
      });
    }

    const overlay = el("div", "overlay", section);
    for (const mark of shot.marks) buildMark(tl, mark, shot, overlay, rand);
    for (const label of shot.labels) {
      const style = labels[label.style];
      const node = el("div", `label ${label.style}`, overlay, { left: px(label.x), width: px(label.w) });
      const parts = style.make(label, node, rand);
      keepClear(node, label.y, node.offsetHeight);
      gsap.set(node, { autoAlpha: 0 });
      tl.set(node, { autoAlpha: 1 }, label.at);
      style.enter(tl, parts, label, label.at, rand);
      const gone = label.at + label.dur;
      if (gone < shot.end - 0.3) {
        tl.to(parts.swing, { ...style.exit, duration: 0.24 }, gone - 0.24);
        if (node.firstChild !== parts.swing) tl.to(node.firstChild, { opacity: 0, duration: 0.24 }, gone - 0.24);
        tl.set(node, { autoAlpha: 0 }, gone);
      }
    }

    const camera = cameraPath(shot.camera, shot.start, shot.end, (name) => gsap.parseEase(name));
    return {
      section,
      draw(t) {
        const cam = camera(t);
        const shake = shakeAt(shot.shake, t);
        const v = view(cam, 0, shake);
        for (const n of [ground, behind, front]) put(n, v.x, v.y, v.scale);
        for (const fn of frames) fn(t, cam, shake);
      },
    };
  }

  function buildCaption(tl, group, host) {
    const node = el("div", "caption", host);
    const line = el("span", "line", node);
    const spans = group.words.map((w, i) => {
      if (i) line.append(" ");
      const span = el("span", "w", line);
      span.textContent = w.w;
      return span;
    });
    fitText(line, 940, 76, 40);
    gsap.set(node, { autoAlpha: 0 });
    tl.set(node, { autoAlpha: 1 }, group.start);
    tl.set(node, { autoAlpha: 0 }, group.end);
    group.words.forEach((w, i) => {
      tl.set(spans[i], { color: "var(--caption-hot)" }, w.s);
      tl.fromTo(spans[i], { scale: 1, y: 0 }, { scale: 1.07, y: -4, duration: 0.07, ease: "power2.out", immediateRender: false }, w.s);
      tl.set(spans[i], { color: "var(--caption)" }, w.e);
      tl.fromTo(spans[i], { scale: 1.07, y: -4 }, { scale: 1, y: 0, duration: 0.12, ease: "sine.out", immediateRender: false }, w.e);
    });
  }

  function build(plan) {
    const tl = gsap.timeline({ paused: true });
    const stage = document.getElementById("stage");
    stage.insertAdjacentHTML("beforebegin", `<svg width="0" height="0" style="position:absolute"><filter id="whip" x="0" y="0" width="1" height="1"><feGaussianBlur stdDeviation="0 0" edgeMode="duplicate"/></filter></svg>`);
    const shots = plan.shots.map((shot) => ({ ...buildShot(tl, shot, plan, stage), shot }));
    shots.forEach((s, i) => {
      const into = transitions[i ? s.shot.transition : "cut"];
      const next = shots[i + 1];
      s.from = i ? s.shot.start - into.half : 0;
      s.to = next ? next.shot.start + transitions[next.shot.transition].half : plan.seconds + 1;
      if (i) {
        gsap.set(s.section, { autoAlpha: 0 });
        tl.set(s.section, { autoAlpha: 1 }, s.from);
        into.play(tl, shots[i - 1].section, s.section, s.shot.start, i);
      }
      if (next) tl.set(s.section, { autoAlpha: 0 }, s.to);
    });
    for (const group of plan.captions) buildCaption(tl, group, document.getElementById("captions"));

    const clock = dial((t) => {
      for (const s of shots) if (t >= s.from - 0.05 && t <= s.to + 0.05) s.draw(t);
    });
    tl.fromTo(clock, { p: 0 }, { p: plan.seconds, duration: plan.seconds, ease: "none" }, 0);
    for (const s of shots) s.draw(s.from);
    return tl;
  }

  async function mount(plan) {
    await Promise.all(plan.fonts.flatMap((f) => ["400", "700"].map((w) => document.fonts.load(`${w} 40px "${f}"`, plan.sample))));
    const tl = build(plan);
    await Promise.all([...document.images].map((img) => img.decode()));
    window.__timelines = window.__timelines || {};
    window.__timelines.main = tl;
    if (window.__hfForceTimelineRebind) window.__hfForceTimelineRebind();
  }

  root.Factory = {
    W, H, BASE, BLEED, BAND, rng, view, aim, cameraPath, shakeAt, poseMix, countText, mount,
    enters, idles, lights, particles, labels, marks, techniques, transitions,
  };
})(globalThis);
