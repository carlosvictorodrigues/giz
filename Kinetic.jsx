import React, { useLayoutEffect, useMemo, useRef } from "react";
import { world, equations, evaluateWorld, limit } from "./kinetic.js";
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
function paint(g, rows, colors, width, focus, reduce) {
  const labels = [],
    nodes = [],
    stops = [];
  g.clearRect(0, 0, 1000, 640);
  g.lineJoin = g.lineCap = "round";
  function stroke(pts, c, line = 3, alpha = 1, fill = false) {
    if (!pts?.length) return;
    g.beginPath();
    g.moveTo(pts[0][0] * 10, pts[0][1] * 10);
    for (let i = 1; i < pts.length; i++)
      g.lineTo(pts[i][0] * 10, pts[i][1] * 10);
    g.lineWidth = line;
    g.strokeStyle = c;
    g.globalAlpha = alpha;
    if (fill) {
      g.closePath();
      g.fillStyle = c;
      g.globalAlpha = 0.19;
      g.fill();
      g.globalAlpha = alpha;
    }
    g.stroke();
    g.globalAlpha = 1;
  }
  function vector(p, c, w = 4, head = true) {
    const [x, y, x2, y2] = p;
    const a = Math.atan2(y2 - y, x2 - x),
      r = Math.min(2.1, Math.hypot(y2 - y, x2 - x) * 0.28);
    stroke(
      [
        [x, y],
        [x2, y2],
      ],
      c,
      w,
    );
    if (!head) return;
    stroke(
      [
        [x2 - r * Math.cos(a - 0.46), y2 - r * Math.sin(a - 0.46)],
        [x2, y2],
        [x2 - r * Math.cos(a + 0.46), y2 - r * Math.sin(a + 0.46)],
      ],
      c,
      w,
    );
  }
  for (const o of rows) {
    const { shape, pts, text, age, id } = o,
      c = colors[o.color],
      hot = focus === id,
      w = hot ? 5.4 : 3.8,
      p = pts[0];
    const label = (x, y, s = text) => {
      if (s) labels.push({ x: x * 10, y: y * 10, s, c, hot });
    };
    const phase = reduce ? 1 : limit(age / 0.58, 0.015, 1);
    if (shape === "bond") {
      const [a, b, s] = text.split("|"),
        [A, B] = [a, b].map((k) => rows.find((q) => q.id === k)?.pts[0]);
      if (A && B) {
        stroke([A, B], c, w);
        if (s) label((A[0] + B[0]) / 2, (A[1] + B[1]) / 2 - 3, s);
      }
      continue;
    }
    if (!p) continue;
    const [x, y, a, b] = p;
    if (shape === "label" || shape === "slide") {
      label(x, y);
      continue;
    }
    if (shape === "wave" || shape === "sum") {
      const mid = o.baseline;
      if (!Number.isFinite(mid)) continue;
      stroke(
        [
          [7, mid],
          [93, mid],
        ],
        c,
        1.6,
        0.4,
      );
      const count = Math.max(2, Math.ceil(pts.length * phase));
      stroke(pts.slice(0, count), c, shape === "sum" ? 5.5 : 4.25);
      const pos = pts[Math.min(130, count - 1)];
      if (pos) {
        stroke([[pos[0], mid], pos], c, 4, 0.68);
        nodes.push({ u: pos[0], v: pos[1], r: 0.65, c, hot: false, depth: 0 });
      }
      label(15, mid - 6.8);
      if (o.measures.every(Number.isFinite)) {
        const [a, b] = o.measures.map((x) => Math.round(x * 10));
        const f = (n) =>
          (n / 10).toFixed(1).replace(".", ",").replace("-", "−");
        label(
          79,
          mid - 6.5,
          b === undefined
            ? f(a)
            : f(a) +
                (b < 0 ? " − " : " + ") +
                f(Math.abs(b)) +
                " = " +
                f(a + b),
        );
      }
    } else if (["area", "path", "curve3"].includes(shape)) {
      const cut = pts.slice(0, Math.max(2, Math.ceil(phase * pts.length)));
      stroke(cut, c, w, 1, shape === "area");
      const last = pts.at(-1);
      if (last) label(last[0], last[1] - 3.4);
    } else if (shape === "field") {
      for (const q of pts) vector(q, c, 2.4);
    } else if (shape === "bar") {
      const r = Math.min(Math.abs(a), 100),
        h = Math.min(Math.abs(b), 64);
      g.fillStyle = g.strokeStyle = c;
      g.globalAlpha = 0.22;
      g.fillRect((x - r / 2) * 10, (y - h / 2) * 10, r * 10, h * 10);
      g.globalAlpha = 1;
      g.lineWidth = w;
      g.strokeRect((x - r / 2) * 10, (y - h / 2) * 10, r * 10, h * 10);
      label(x, y);
    } else if (shape === "line" || shape === "vector") {
      vector(
        [x, y, x + phase * (a - x), y + phase * (b - y)],
        c,
        w,
        shape === "vector",
      );
      label((x + a) / 2, (y + b) / 2 - 3.4);
    } else if (shape === "spring") {
      const d = dist([x, y], [a, b]) || 1;
      const line = Array.from({ length: 39 }, (_, j) => {
        const f = j / 38,
          s = j === 0 || j === 38 ? 0 : limit(p[4], 0, 6) * (j % 2 ? 1 : -1);
        return [
          x + (a - x) * f + (s * (b - y)) / d,
          y + (b - y) * f - (s * (a - x)) / d,
        ];
      });
      stroke(line, c, w);
      label((x + a) / 2, (y + b) / 2 - 4.5);
    } else {
      if (o.trail) stroke(o.trail, c, 2.6, 0.55);
      for (const [i, q] of pts.entries()) {
        const [u, v] = q,
          r = limit(q[2] ?? 1.1, 0.24, 25);
        nodes.push({
          u,
          v,
          r,
          c,
          hot,
          depth: q[3] || 0,
          solid: ["orb", "ball3", "body"].includes(shape),
          cloud: shape === "cloud" || shape === "walk",
        });
        if (i === 0)
          shape === "walk" || shape === "cloud"
            ? label(50, 4)
            : label(u, v - r - 3.2);
      }
    }
  }
  for (const { u, v, r, c, hot, solid, cloud } of nodes.sort(
    (a, b) => b.depth - a.depth,
  )) {
    const x = u * 10,
      y = v * 10,
      k = r * 10;
    if (x < -k || x > 1000 + k || y < -k || y > 640 + k) continue;
    if (hot && !cloud) {
      g.fillStyle = c;
      g.globalAlpha = 0.13;
      g.beginPath();
      g.arc(x, y, k + 9, 0, 2 * Math.PI);
      g.fill();
      g.globalAlpha = 1;
    }
    g.beginPath();
    g.arc(x, y, k, 0, 2 * Math.PI);
    if (solid) {
      const glow = g.createRadialGradient(
        x - k * 0.38,
        y - k * 0.49,
        0,
        x,
        y,
        k * 1.12,
      );
      glow.addColorStop(0, "#ebffff");
      glow.addColorStop(0.36, c);
      glow.addColorStop(1, "#142745");
      g.fillStyle = glow;
    } else g.fillStyle = c;
    g.fill();
    g.lineWidth = 2;
    g.strokeStyle = c;
    if (!cloud) g.stroke();
  }
  const size = limit(13500 / width, 27, 39);
  g.textAlign = "center";
  g.textBaseline = "middle";
  for (const l of labels) {
    const fs = l.hot ? size * 1.09 : size;
    g.font = "730 " + fs + "px 'Manrope Variable', sans-serif";
    const w = Math.min(g.measureText(l.s).width, 930) + 18,
      h = fs * 1.16;
    let best;
    for (const d of [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5]) {
      const x = limit(l.x, w / 2 + 8, 992 - w / 2),
        y = limit(l.y + d * h, h / 2 + 6, 634 - h / 2);
      if (
        stops.every(
          (p) =>
            Math.abs(x - p.x) > (w + p.w) / 2 ||
            Math.abs(y - p.y) >= (h + p.h) / 2 - 1,
        )
      ) {
        best = { x, y, w, h };
        break;
      }
    }
    if (!best) continue;
    stops.push(best);
    g.lineWidth = 6;
    g.strokeStyle = colors.paper;
    g.fillStyle = l.c;
    g.strokeText(l.s, best.x, best.y, 920);
    g.fillText(l.s, best.x, best.y, 920);
  }
  return (
    stops.length +
    nodes.length +
    rows.filter((o) => o.pts.length > 0 && o.shape !== "label").length
  );
}
export function Kinetic({ items, clock, playing, focus, reduced, token }) {
  const ref = useRef(null);
  const spec = JSON.stringify(items);
  const eq = useMemo(() => equations(items), [spec]);

  useLayoutEffect(() => {
    const e = ref.current,
      g = e.getContext("2d"),
      css = getComputedStyle(e),
      w = e.getBoundingClientRect().width || 800;
    const colors = Object.fromEntries(
      ["blue", "ink", "teal", "gold", "purple", "green", "pink", "paper"].map(
        (c) => [
          c,
          css.getPropertyValue(c === "paper" ? "--paper" : "--art-" + c).trim(),
        ],
      ),
    );
    const sim = (clock.sim ??= world());

    let anim,
      prev = performance.now(),
      ended = false;
    const render = (now) => {
      const dt =
        playing && !reduced
          ? Math.min(0.1, ((now - prev) / 1000) * (clock.rate ?? 1))
          : 0;
      prev = now;
      const rows = evaluateWorld(sim, eq, dt);
      const count = paint(
        g,
        rows,
        colors,
        w,
        focus,
        reduced || (!playing && clock.done),
      );
      e.dataset.seconds = sim.t.toFixed(3);
      e.dataset.figures = String(count);
      if (count && !clock.observed && e.isConnected) {
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            if (
              !e.isConnected ||
              e.closest("[data-object]")?.dataset.object !== token ||
              clock.observed
            )
              return;
            const box = e.getBoundingClientRect();
            if (box.bottom > 54 && box.top < innerHeight && !document.hidden) {
              clock.observed = true;
              e.dispatchEvent(
                new CustomEvent("aula-drawn", { bubbles: true, detail: token }),
              );
            }
          }),
        );
      }
      if (!ended && playing && !reduced) anim = requestAnimationFrame(render);
    };
    render(prev);
    return () => {
      ended = true;
      cancelAnimationFrame(anim);
    };
  }, [
    eq,
    playing,
    clock,
    focus,
    reduced,
    token,
    document.documentElement.dataset.theme,
  ]);
  return (
    <canvas
      className="kinetic"
      width="1000"
      height="640"
      ref={ref}
      role="img"
      aria-label={
        items
          .map((o) => o.text)
          .filter(Boolean)
          .join(", ") || "Animação da explicação"
      }
    />
  );
}
