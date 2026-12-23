import { scene, tall, wide } from "./pieces.js";
import React, { useId } from "react";
import { begins, br, cells, curve, facts, frame, product, step, strips } from "./figures.js";

const range = (n) => Array.from({ length: n }, (_, i) => i);
export const markOf = (r, type) => r.marks?.findLast((m) => m.type === type);
const Label = ({ x, y, children, anchor = "middle", className = "" }) =>
  children ? (
    <text x={x} y={y} textAnchor={anchor} className={"figure-label " + className}>
      {children}
    </text>
  ) : null;

const W = 620, H = 430, L = 58, R = 22, T = 40, B = 58;
export function Plane({ r }) {
  // Shown small beside the next one, with larger letters.
  const small = !!r.earlier;
  const id = useId().replace(/[^a-z0-9_-]/gi, "");
  const axes = r.axes || ["x", "y"];
  const own = ["points", "segments"].includes(r.variant) ? [] : (r.labels || []).map((l) => ({ type: "ponto", a: Number(l.split(",")[0]), b: 0, n: 0, label: "(" + l.replace(",", "; ").replaceAll(".", ",") + ")" }));
  const marks = [...own, ...(r.marks || [])];
  const [x0, x1, y0, y1] = r.window || frame(r, marks);
  const X = (x) => L + ((x - x0) / (x1 - x0)) * (W - L - R),
    Y = (y) => H - B - ((y - y0) / (y1 - y0)) * (H - T - B);
  const f = curve(r);
  const sx = step(x0, x1, 7), sy = step(y0, y1, 6);
  const ticks = (lo, hi, s) => range(Math.floor(hi / s + 1e-9) - Math.ceil(lo / s - 1e-9) + 1).map((i) => Number(((Math.ceil(lo / s - 1e-9) + i) * s).toPrecision(8)));
  const start = begins(r, marks, x0);
  let pen = false;
  const path = f
    ? range(361)
        .map((i) => start + ((x1 - start) * i) / 360)
        .map((x) => {
          const y = f(x);
          if (!Number.isFinite(y) || Math.abs(Y(y)) > 6000) return (pen = false), "";
          const c = (pen ? "L" : "M") + X(x).toFixed(1) + " " + Y(y).toFixed(1);
          pen = true;
          return c;
        })
        .join("")
    : "";
  const ox = X(Math.min(x1, Math.max(x0, 0))), oy = Y(Math.min(y1, Math.max(y0, 0)));
  const region = (a, b) =>
    "M" + X(a) + " " + Y(0) + range(81).map((i) => a + ((b - a) * i) / 80).map((x) => "L" + X(x).toFixed(1) + " " + Y(f(x)).toFixed(1)).join("") + "L" + X(b) + " " + Y(0) + "Z";
  const through = (x, y, m) => [X(start), Y(y + m * (start - x)), X(x1), Y(y + m * (x1 - x))];
  const Line = ({ at: [a, b, c, d], className }) => <line x1={a} y1={b} x2={c} y2={d} pathLength="1" className={"trace " + className} />;
  // Where the name of a mark goes. Kept apart from the drawing, so that two names
  // on the same spot are known before they are written one over the other.
  const spots = {
    secante: (m) => {
      const [ya, yb] = [f(m.a), f(m.b)], up = facts(r, m).slope >= 0;
      return { x: X((m.a + m.b) / 2) + (up ? -14 : 14), y: Y((ya + yb) / 2) - 12, left: up };
    },
    tangente: (m) => {
      const { y, slope } = facts(r, m), up = slope >= 0, at = X(m.a);
      const wide = String(m.label || "").length * (small ? 17.5 : 11.6);
      // Below the line on the side where it opens, or above it on the other. Whole:
      // "inclinação 6" lost the 6 at the edge.
      const fits = up ? at + 16 + wide < W - 6 : at - 16 - wide > 6;
      return fits ? { x: at + (up ? 16 : -16), y: Y(y) + 28, left: !up } : { x: at + (up ? -16 : 16), y: Math.max(T - 14, Y(y) - 16), left: up };
    },
    ponto: (m) => {
      const y = f ? f(m.a) : 0;
      // Beside the curve, on the side it leaves free, and whole inside the board.
      const near = (x1 - x0) / 200, before = f ? f(m.a - near) : NaN, next = f ? f(m.a + near) : NaN;
      const falls = Number.isFinite(next) && Number.isFinite(before) ? next < before : Number.isFinite(before) && y < before;
      const wide = String(m.label || "").length * (small ? 17.5 : 11.6), at = X(m.a);
      const room = { left: at - 13 - wide > 6, right: at + 13 + wide < W - 6 };
      const left = falls ? !room.right && room.left : room.left || !room.right;
      const x = room[left ? "left" : "right"] ? at + (left ? -13 : 13) : left ? 6 + wide : W - 6 - wide;
      return { x, y: Math.max(T - 14, Y(y) - (room[left ? "left" : "right"] ? 13 : 30)), left };
    },
  };
  // The newest name stays. An older one that would touch it is not written.
  const quiet = new Set(), taken = [];
  // What the line is about, an inclination, comes before the name of a point.
  const slopes = (m) => !m.old && ["secante", "tangente"].includes(m.type);
  for (const m of [...marks].reverse().sort((a, b) => slopes(b) - slopes(a))) {
    if (!m.label || !spots[m.type] || (m.old && m.type !== "ponto")) continue;
    const { x, y, left } = spots[m.type](m), wide = String(m.label).length * (small ? 17.5 : 11.6), tall = small ? 30 : 21;
    const box = [left ? x - wide : x, y - tall, left ? x : x + wide, y + 5];
    if (taken.some((t) => box[0] < t[2] && t[0] < box[2] && box[1] < t[3] && t[1] < box[3])) quiet.add(m);
    else taken.push(box);
  }
  const Name = ({ m, className }) => {
    if (quiet.has(m) || !m.label || (m.old && m.type !== "ponto")) return null;
    const { x, y, left } = spots[m.type](m);
    return <Label x={x} y={y} anchor={left ? "end" : "start"} className={className}>{m.label}</Label>;
  };
  const draw = {
    area: (m) => (
      <>
        <path d={region(m.a, m.b)} className="figure-area" />
        <Label x={X((m.a + m.b) / 2 + (m.b - m.a) * 0.12)} y={Math.min(Y(0) - 12, (Y(0) + Y(f((m.a + m.b) / 2 + (m.b - m.a) * 0.12))) / 2 + 7)} className="hot">{m.label}</Label>
      </>
    ),
    retangulos: (m) => (
      <>
        {strips(f, m.a, m.b, m.n).map((s, i) => (
          <rect key={i} x={X(s.x)} width={X(s.x + s.w) - X(s.x)} y={Math.min(Y(0), Y(s.y))} height={Math.abs(Y(0) - Y(s.y))} className="figure-strip" style={{ animationDelay: Math.min(i * 60, 900) + "ms" }} />
        ))}
        <Label x={X((m.a + m.b) / 2)} y={T - 12} className="hot">{m.label}</Label>
      </>
    ),
    secante: (m) => {
      const { slope } = facts(r, m), [ya, yb] = [f(m.a), f(m.b)];
      return (
        <>
          <Line at={through(m.a, ya, slope)} className="figure-line" />
          {!m.old && <path d={`M${X(m.a)} ${Y(ya)}H${X(m.b)}V${Y(yb)}`} className="figure-leg" />}
          <circle cx={X(m.a)} cy={Y(ya)} r="6" className="figure-dot" />
          <circle cx={X(m.b)} cy={Y(yb)} r="6" className="figure-dot" />
          <Name m={m} className="hot" />
        </>
      );
    },
    tangente: (m) => {
      const { y, slope } = facts(r, m);
      return (
        <>
          <Line at={through(m.a, y, slope)} className="figure-line" />
          <circle cx={X(m.a)} cy={Y(y)} r="7" className="figure-dot" />
          <Name m={m} className="hot" />
        </>
      );
    },
    ponto: (m) => {
      const y = f ? f(m.a) : 0;
      return (
        <>
          <path d={`M${X(m.a)} ${oy}V${Y(y)}H${ox}`} className="figure-guide" />
          <circle cx={X(m.a)} cy={Y(y)} r="7" className="figure-dot" />
          <Name m={m} />
        </>
      );
    },
    vertical: (m) => (
      <>
        <path d={`M${X(m.a)} ${H - B}V${T}`} className="figure-guide strong" />
        <Label x={X(m.a) + 8} y={T + 14} anchor="start">{m.label}</Label>
      </>
    ),
    horizontal: (m) => (
      <>
        <path d={`M${L} ${Y(m.a)}H${W - R}`} className="figure-guide strong" />
        <Label x={W - R - 4} y={Y(m.a) - 9} anchor="end">{m.label}</Label>
      </>
    ),
    reta: (m) => (
      <>
        <Line at={through(0, m.b, m.a)} className="figure-other" />
        <Label x={X(x0 + (x1 - x0) * 0.8)} y={Math.max(T + 16, Y(m.a * (x0 + (x1 - x0) * 0.8) + m.b) - 12)} anchor="end">{m.label}</Label>
      </>
    ),
  };
  const order = ["area", "retangulos", "vertical", "horizontal", "reta", "secante", "tangente", "ponto"];
  return (
    <svg role="img" aria-label={r.caption || r.ink} viewBox={`0 0 ${W} ${H}`} className="measures figure">
      <defs>
        <clipPath id={id}><rect x={L} y={T - 6} width={W - L - R} height={H - T - B + 6} /></clipPath>
      </defs>
      {ticks(x0, x1, sx).map((x) => (
        <g key={"x" + x}>
          <path d={`M${X(x)} ${T}V${H - B}`} className="figure-grid" />
          {(x !== 0 || y0 >= 0) && <text x={X(x)} y={Math.min(H - B + 20, oy + 20)} textAnchor="middle" className="figure-tick">{br(x)}</text>}
        </g>
      ))}
      {ticks(y0, y1, sy).map((y) => (
        <g key={"y" + y}>
          <path d={`M${L} ${Y(y)}H${W - R}`} className="figure-grid" />
          {y !== 0 && <text x={Math.max(L - 8, ox - 8)} y={Y(y) + 5} textAnchor="end" className="figure-tick">{br(y)}</text>}
        </g>
      ))}
      <path data-anchor="eixo x" d={`M${L} ${oy}H${W - R + 6}l-8 -5m8 5l-8 5`} className="figure-axis" />
      <path data-anchor="eixo y" d={`M${ox} ${H - B}V${T - 10}l-5 8m5 -8l5 8`} className="figure-axis" />
      <text x={W - R} y={H - 10} textAnchor="end" className="figure-axis-name">{axes[0]}</text>
      <text x={Math.min(ox, W / 2)} y={T - 20} textAnchor={ox < 130 ? "start" : "middle"} dx={ox < 130 ? -38 : 0} className="figure-axis-name">{axes[1]}</text>
      <g clipPath={`url(#${id})`}>
        {marks.filter((m) => ["area", "retangulos"].includes(m.type)).map((m) => <g key={[m.type, m.a, m.b, m.n].join()} className={"figure-mark" + (m.old ? " old" : "")}>{f && draw[m.type](m)}</g>)}
        {path && <path d={path} pathLength="1" className="trace figure-curve" />}
      </g>
      {["points", "segments"].includes(r.variant) && r.labels.map((l) => l.split(",").map(Number)).map(([x, y]) => <circle key={x + "," + y} cx={X(x)} cy={Y(y)} r="5.5" className="figure-base-dot" />)}
      {marks.filter((m) => !["area", "retangulos"].includes(m.type)).sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type)).map((m) => (
        <g key={[m.type, m.a, m.b, m.n].join()} clipPath={["secante", "tangente", "reta"].includes(m.type) ? `url(#${id})` : undefined} className={"figure-mark" + (m.old ? " old" : "")}>
          {(f || ["vertical", "horizontal", "reta"].includes(m.type)) && draw[m.type](m)}
        </g>
      ))}
    </svg>
  );
}

// A product seen as the area of a rectangle cut in pieces.
export function Parts({ r }) {
  const [top, left] = r.labels.map((l) => l.split("|"));
  const lengths = (list) => {
    const n = list.map((s) => Math.abs(Number(s.replace(",", "."))) || 0), big = Math.max(...n, 0);
    const v = n.map((x) => (x ? Math.max(x / big, 0.3) : 0.45)), sum = v.reduce((a, b) => a + b, 0);
    return v.map((x) => x / sum);
  };
  const w = lengths(top), h = lengths(left), X0 = 92, Y0 = 62, WW = 470, HH = 320;
  const at = (v, i) => v.slice(0, i).reduce((a, b) => a + b, 0);
  const shown = markOf(r, "mostrar")?.n ?? Infinity, focus = markOf(r, "destaque");
  return (
    <svg role="img" aria-label={r.caption || r.ink} viewBox="0 0 600 400" className="measures figure">
      {top.map((s, j) => <text key={j} x={X0 + (at(w, j) + w[j] / 2) * WW} y={Y0 - 18} textAnchor="middle" className="figure-label">{s}</text>)}
      {left.map((s, i) => <text key={i} x={X0 - 18} y={Y0 + (at(h, i) + h[i] / 2) * HH + 7} textAnchor="end" className="figure-label">{s}</text>)}
      {cells(r).map(({ i, j, a, b }, k) => {
        const on = k < shown, hot = focus && focus.a === i + 1 && (!focus.b || focus.b === j + 1);
        return (
          <g key={k} className={"figure-piece" + (on ? "" : " waiting") + (hot ? " hot" : "")}>
            <rect x={X0 + at(w, j) * WW} y={Y0 + at(h, i) * HH} width={w[j] * WW} height={h[i] * HH} data-tone={(i * top.length + j) % 4} />
            {on && <text x={X0 + (at(w, j) + w[j] / 2) * WW} y={Y0 + (at(h, i) + h[i] / 2) * HH + 9} textAnchor="middle" className="figure-label big">{r.values?.[k] === 0 ? "?" : product(a, b)}</text>}
          </g>
        );
      })}
    </svg>
  );
}

// The same pieces in one place and then in the other.
export function Pieces({ r }) {
  const { cut, outline, pieces, lines, texts } = scene(r);
  return (
    <svg role="img" aria-label={r.caption || r.ink} viewBox={`0 0 ${wide} ${tall}`} className={"measures figure pieces" + (cut ? " cut" : "")}>
      {outline && <path d={outline} className="piece-outline" />}
      {pieces.map((p) => (
        <g key={p.id} className={"piece" + (p.away ? " away" : "") + (p.hot ? " hot" : "")} style={{ transform: `translate(${p.x.toFixed(2)}px, ${p.y.toFixed(2)}px) rotate(${p.turn.toFixed(2)}deg)`, transitionDelay: (p.wait || 0) + "ms" }}>
          <path d={p.d} data-tone={p.tone} />
          {p.grid && <path d={p.grid} className="piece-grid" />}
        </g>
      ))}
      {lines.map((l, i) => <line key={i + l.kind} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} className={"piece-" + l.kind} />)}
      {texts.map((t, i) => t.t && <SideText key={i + t.t} x={t.x} y={t.y} anchor={t.anchor} className={t.kind}>{t.t}</SideText>)}
    </svg>
  );
}

export function NumberLine({ r }) {
  const [lo, hi] = r.window || [Math.min(...r.values) - 1, Math.max(...r.values) + 1];
  const X = (n) => 28 + ((n - lo) / (hi - lo)) * 544, y = 150;
  const arrow = useId().replace(/[^a-z0-9_-]/gi, "");
  return (
    <svg role="img" aria-label={r.caption || r.ink} viewBox="0 0 600 220" className="measures figure">
      <defs><marker id={arrow} markerWidth="9" markerHeight="9" refX="7" refY="4" orient="auto"><path d="M0 0L8 4L0 8Z" className="figure-arrow" /></marker></defs>
      <path d={`M14 ${y}H588l-9 -5m9 5l-9 5`} className="figure-axis" />
      {r.values.map((n) => (
        <g key={n}>
          <path d={`M${X(n)} ${y - 8}v16`} className="figure-axis" />
          <text x={X(n)} y={y + 34} textAnchor="middle" className="figure-tick large">{br(n)}</text>
        </g>
      ))}
      {(r.marks || []).map((m) => (
        <g key={[m.type, m.a, m.b].join()} className={"figure-mark" + (m.old ? " old" : "")}>
          {m.type === "intervalo" && <><line x1={X(m.a)} x2={X(m.b)} y1={y} y2={y} pathLength="1" className="trace figure-interval" /><Label x={X((m.a + m.b) / 2)} y={y - 20} className="hot">{m.label}</Label></>}
          {m.type === "salto" && <><path d={`M${X(m.a)} ${y - 10}Q${X((m.a + m.b) / 2)} ${y - 40 - Math.min(80, Math.abs(X(m.b) - X(m.a)) * 0.45)} ${X(m.b)} ${y - 10}`} pathLength="1" markerEnd={`url(#${arrow})`} className="trace figure-jump" /><Label x={X((m.a + m.b) / 2)} y={y - 34 - Math.min(80, Math.abs(X(m.b) - X(m.a)) * 0.45) * 0.55} className="hot">{m.label}</Label></>}
          {m.type === "ponto" && <><circle cx={X(m.a)} cy={y} r="8" className="figure-dot" /><Label x={X(m.a)} y={y - 20}>{m.label}</Label></>}
        </g>
      ))}
    </svg>
  );
}

// Marks over a polygon: one side, its measure, a height.
// Outside the shape, beside the middle of the side, and never over its line.
function beside(a, b, mid) {
  const c = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  let [x, y] = [(b[1] - a[1]) / len, (a[0] - b[0]) / len];
  if (x * (c[0] - mid[0]) + y * (c[1] - mid[1]) < 0) [x, y] = [-x, -y];
  return { x: c[0] + x * 14, y: c[1] + y * 24 + 7, anchor: x > 0.3 ? "start" : x < -0.3 ? "end" : "middle", down: y };
}
// "altura do peitoril" beside a standing side takes two lines, and stays whole.
function SideText({ x, y, anchor, down, children, className = "" }) {
  const t = String(children || ""), half = t.length > 13 ? [...t.matchAll(/ /g)].map((m) => m.index).sort((a, b) => Math.abs(a - t.length / 2) - Math.abs(b - t.length / 2))[0] : 0;
  if (!t) return null;
  const parts = half && anchor !== "middle" ? [t.slice(0, half), t.slice(half + 1)] : [t];
  return parts.map((s, i) => <text key={i} x={x} y={y + (parts.length > 1 ? (i - (down < -0.3 ? 1 : 0.5)) * 23 : 0)} textAnchor={anchor} className={"figure-label " + className}>{s}</text>);
}
export function PolygonMarks({ p, marks = [], sides = [] }) {
  const side = (n) => [p[n - 1], p[n % p.length]];
  const mid = p.reduce((a, [x, y]) => [a[0] + x / p.length, a[1] + y / p.length], [0, 0]);
  // One text for each side: its own, and what the mark adds to it.
  const own = (n) => sides[n - 1] || "";
  const adds = (m) => /\p{L}{3}/u.test(m.label || "") && m.label.toLowerCase() !== own(m.n).toLowerCase();
  const both = (m) => (!own(m.n) || own(m.n) === "?" ? m.label || own(m.n) : adds(m) ? m.label + ": " + own(m.n) : own(m.n));
  const taken = new Set(marks.filter((m) => m.type !== "altura").map((m) => m.n));
  const names = sides.map((t, i) => t && !taken.has(i + 1) && <SideText key={"lado" + i} {...beside(...side(i + 1), mid)}>{t}</SideText>);
  // Highlighted and measured is still one side, written once.
  const once = marks.filter((m, i) => {
    if (m.type === "altura") return true;
    const mine = marks.filter((x) => x.type !== "altura" && x.n === m.n);
    return m === (mine.findLast(adds) || mine.at(-1));
  });
  return <g className="figure on-shape">{[...names, ...once.map((m) => {
    if (m.type === "altura") {
      const v = p[m.n - 1], [a, b] = [p[m.n % 3], p[(m.n + 1) % 3]];
      const dx = b[0] - a[0], dy = b[1] - a[1], t = ((v[0] - a[0]) * dx + (v[1] - a[1]) * dy) / (dx * dx + dy * dy || 1);
      const foot = [a[0] + t * dx, a[1] + t * dy], end = t < 0 ? a : t > 1 ? b : null;
      return (
        <g key={"altura" + m.n} className="figure-mark">
          {end && <path d={`M${end}L${foot}`} className="figure-guide" />}
          <line x1={v[0]} y1={v[1]} x2={foot[0]} y2={foot[1]} pathLength="1" className="trace figure-line" />
          <Label x={(v[0] + foot[0]) / 2 + 12} y={(v[1] + foot[1]) / 2} anchor="start" className="hot">{m.label || "h"}</Label>
        </g>
      );
    }
    const [a, b] = side(m.n);
    return (
      <g key={m.type + m.n} className={"figure-mark" + (m.old ? " old" : "")}>
        <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} pathLength="1" className="trace figure-line" />
        <SideText {...beside(a, b, mid)} className="hot">{both(m)}</SideText>
      </g>
    );
  })]}</g>;
}
