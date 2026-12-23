import { typeset } from "./notation.js";
import { guides, obstaclesFor } from "./ink-layout.js";
import { projectGeometry } from "./construction.js";
import { compose, pageBreak, fitWorld, trimArrow } from "./composition.js";
import { Kinetic } from "./Kinetic.jsx";
import React, { useRef, useId, useLayoutEffect, useState } from "react";
import katex from "katex";
import { frameAt, packLabels } from "./drawing.js";
import layouts from "./assets/layouts.json";
import { Studio3D, Clip } from "./Studio3D.jsx";
import "./drawing.css";
const xy = (p, i = 0) => [10 * p[i], 6.4 * p[i + 1]];
const paint = (c) => "var(--art-" + c + ")";
const pair = (p) =>
  Array.from({ length: p.length / 2 }, (_, i) => xy(p, 2 * i));
const mean = (ps) =>
  ps.reduce(
    (v, p) => [v[0] + p[0] / ps.length, v[1] + p[1] / ps.length],
    [0, 0],
  );
const cssPos = (x, y, w, h) => ({
  left: (x - w / 2) / 10 + "%",
  top: (y - h / 2) / 6.4 + "%",
  width: w / 10 + "%",
  height: h / 6.4 + "%",
});
// Uniform arc-length samples make unrelated path commands interpolable in the browser.
function outline(path) {
  const len = path.getTotalLength(),
    points = [];
  if (!len || !Number.isFinite(len)) return null;
  for (let i = 0; i <= 80; i++) {
    const { x, y } = path.getPointAtLength((len * i) / 80);
    points.push(x.toFixed(2) + " " + y.toFixed(2));
  }
  return 'path("M' + points.join(" L") + '")';
}
const dot = (x, y, r, c) => <circle cx={x} cy={y} r={r} fill={paint(c)} />;
function Stroke({ d, c, fill = "none", arrow = false, trace = false }) {
  const path = useRef(),
    before = useRef();
  useLayoutEffect(() => {
    const e = path.current;
    if (!e || !CSS.supports("d", 'path("M0 0L1 1")')) return;
    const prior = before.current;
    const after = outline(e);
    if (
      after &&
      prior &&
      prior !== after &&
      !matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      e.animate([{ d: prior }, { d: after }], {
        duration: 640,
        easing: "ease-in-out",
      });
    }
    before.current = after;
  }, [d]);
  const tip = useId().replaceAll(":", "");
  return (
    <g>
      <defs>
        {arrow && (
          <marker
            id={tip}
            markerWidth="5"
            markerHeight="5"
            refX="4.8"
            refY="2.5"
            orient="auto"
          >
            <path d="M0 0L5 2.5L0 5L1.2 2.5Z" fill={paint(c)} />
          </marker>
        )}
      </defs>
      <path
        ref={path}
        className="art-stroke"
        d={d}
        pathLength="1"
        stroke={paint(c)}
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
        fill={fill}
        fillOpacity=".16"
        markerEnd={arrow ? "url(#" + tip + ")" : undefined}
      />
      <circle
        r={trace ? 11 : 6}
        className={trace ? "traveller" : "pen-tip"}
        style={{ offsetPath: 'path("' + d + '")', fill: paint(c) }}
      />
    </g>
  );
}
function ellipse(x, y, w, h) {
  return (
    "M" +
    (x - w) +
    " " +
    y +
    "a" +
    w +
    " " +
    h +
    " 0 1 0 " +
    w * 2 +
    " 0a" +
    w +
    " " +
    h +
    " 0 1 0 " +
    -2 * w +
    " 0"
  );
}
function Sets({ o, tag, add }) {
  const [a, b, total] = o.p,
    [left, both, right] = o.counts;
  const [A, B, label] = o.text.split("|");
  const center =
    label && !label.includes(String(total)) && measure(label, 38) < 136
      ? label
      : "";
  const separate = both === 0,
    contained = left === 0 || right === 0;
  const [l, r] = separate ? layouts.apart : layouts.pair;
  const show = o.show;
  const all = show === "all";
  if (contained) {
    const same = !left && !right;
    const outer = left ? A : B,
      inner = left ? B : A;
    add(500, 60, same ? A + " = " + B : outer + " · " + total, "blue", 37);
    add(500, 270, same ? "Coincidem" : inner, "teal", 34);
    add(500, 342, show ? both : "?", "gold", 52);
    if (all && !same)
      add(500, 477, "Só no maior · " + Math.max(left, right), "blue", 31);
    return (
      <>
        <Stroke c="blue" d={ellipse(500, 318, 346, 216)} fill={paint("blue")} />
        <Stroke c="teal" d={ellipse(500, 300, 206, 115)} fill={paint("gold")} />
      </>
    );
  }
  if (o.first) {
    add(258, 33, A, "blue", 35);
    add(258, 86, a, "blue", 34);
    return (
      <>
        <Stroke d={ellipse(...l, 210, 210)} c="blue" fill={paint("blue")} />
      </>
    );
  }
  add(258, 33, A, "blue", 35);
  add(742, 33, B, "teal", 35);
  add(258, 86, a, "blue", 34);
  add(742, 86, b, "teal", 34);
  if (o.totalVisible) add(500, 593, "Total · " + total, "ink", 36);
  if (!separate) {
    add(
      500,
      center ? 313 : 332,
      show && show !== "groups" ? both : "?",
      "gold",
      54,
    );
    if (center) add(500, 374, center, "gold", 29);
  }
  if (all || show === "left") add(separate ? 268 : 263, 325, left, "blue", 49);
  if (all || show === "right")
    add(separate ? 733 : 737, 325, right, "teal", 49);
  const rad = 210;
  return (
    <>
      <defs>
        <clipPath id={tag}>
          <circle cx={r[0]} cy={r[1]} r={rad} />
        </clipPath>
      </defs>
      <Stroke d={ellipse(...l, rad, rad)} c="blue" fill={paint("blue")} />
      <Stroke d={ellipse(...r, rad, rad)} c="teal" fill={paint("teal")} />
      {!separate && (
        <circle
          key={show || "init"}
          className="art-lens"
          cx={l[0]}
          cy={l[1]}
          r={rad}
          fill={paint("gold")}
          fillOpacity={show ? ".36" : ".19"}
          clipPath={"url(#" + tag + ")"}
        />
      )}
    </>
  );
}
function connector(p, c) {
  // Resolve after all labels have been packed, even for arrows drawn first.
  return (boxes) => {
    const line = trimArrow(p, boxes);
    if (!line) return null;
    const [x, y, u, v] = line;
    return <Stroke d={"M" + x + " " + y + "L" + u + " " + v} c={c} arrow />;
  };
}
function sceneElement(o, objects, tag, add) {
  const { op, p, color: c, text } = o;
  const [x, y] = xy(p);
  const label = (x, y, s = text) => s && add(x, y, s, c, 32);
  if (op === "sets")
    return Sets({
      o: {
        ...o,
        totalVisible: !objects.some((z) => z.op === "math" || z.op === "text"),
      },
      tag,
      add,
    });
  if (op === "text" || op === "math") {
    add(x, y, text, c, op === "math" ? 40 : 34, op === "math");
    return null;
  }
  if (op === "model" || op === "clip") return null;
  if (op === "link") {
    const [a, b] = o.refs.map((id) => objects.find((z) => z.id === id));
    if (!a || !b) return null;
    // Boxes and text can move apart during label packing. Recompute the
    // connector using their rendered extents, including the arrowhead gap.
    if (
      !text.split("|")[2] &&
      [a, b].every(
        (v) => ["box", "grid", "text", "math"].includes(v.op) && !v.rotate,
      ) &&
      [a, b].some((v) => v.op === "text" || v.op === "math")
    ) {
      return (boxes) => {
        const bounds = (v) => {
          if (v.op === "text" || v.op === "math")
            return boxes.find((label) => label.id === v.id);
          const [x, y] = xy(v.p),
            scale = v.scale || 1;
          return { x, y, w: v.p[2] * 10 * scale, h: v.p[3] * 6.4 * scale };
        };
        const from = bounds(a),
          to = bounds(b);
        if (!from || !to) return null;
        return connector([from.x, from.y, to.x, to.y], c)([from, to, ...boxes]);
      };
    }
    const end = (v, other) => {
      const [cx, cy] = xy(v.p),
        [toX, toY] = xy(other.p),
        dx = toX - cx,
        dy = toY - cy;
      let w = 15,
        h = 15;
      if (["box", "grid"].includes(v.op)) {
        w = v.p[2] * 5;
        h = v.p[3] * 3.2;
      }
      if (v.op === "text" || v.op === "math") {
        w = Math.min(460, measure(v.text, 36) / 2);
        h = 24;
      }
      const scale = v.scale || 1;
      const len = Math.max(1, Math.hypot(dx, dy));
      const t =
        v.op === "circle"
          ? (v.p[2] * 10) / len
          : v.op === "model"
            ? (v.p[2] * 5) / len
            : v.op === "ellipse"
              ? 1 / Math.hypot(dx / (10 * v.p[2]), dy / (10 * v.p[3]))
              : Math.min(
                  w / Math.max(0.01, Math.abs(dx)),
                  h / Math.max(0.01, Math.abs(dy)),
                );
      const f = Math.min(0.42, t * scale + 10 / len);
      return [cx + dx * f, cy + dy * f];
    };
    const [sx, sy] = end(a, b),
      [ex, ey] = end(b, a);
    const s = text.split("|")[2];
    if (s) label((sx + ex) / 2, (sy + ey) / 2 - 33, s);
    return connector([sx, sy, ex, ey], c);
  }
  if (op === "overlap") {
    const [a, b] = o.refs.map((id) => objects.find((k) => k.id === id));
    if (a?.op !== "circle" || b?.op !== "circle") return null;
    const [u, v] = xy(a.p),
      [w, z] = xy(b.p);
    return (
      <>
        <defs>
          <clipPath id={tag}>
            <circle cx={u} cy={v} r={a.p[2] * 10} />
          </clipPath>
        </defs>
        <circle
          className="art-lens"
          cx={w}
          cy={z}
          r={b.p[2] * 10}
          fill={paint(c)}
          fillOpacity=".48"
          clipPath={"url(#" + tag + ")"}
        />
      </>
    );
  }
  if (op === "ring") {
    const names = text.split("|"),
      points = layouts["ring" + names.length];
    return points.map(([a, b], i) => {
      const [u, v] = points[(i + 1) % points.length];
      label(a, b, names[i]);
      const dx = u - a,
        dy = v - b;
      return (
        <g key={i}>
          <Stroke
            arrow
            d={
              "M" +
              (a + dx * 0.28) +
              " " +
              (b + dy * 0.28) +
              "L" +
              (u - dx * 0.28) +
              " " +
              (v - dy * 0.28)
            }
            c={c}
          />
        </g>
      );
    });
  }
  if (op === "bars") {
    const names = text.split("|");
    return p.map((v, i) => {
      const width = (550 * v) / Math.max(...p),
        h = 470 / p.length,
        y = 94 + i * h;
      add(150, y, names[i], "ink", 30);
      add(346 + width, y, v, c, 34);
      return (
        <rect
          key={i}
          x="290"
          y={y - h * 0.28}
          width={width}
          height={h * 0.56}
          fill={paint(c)}
          fillOpacity=".77"
        />
      );
    });
  }
  if (op === "dot") {
    label(x, y - 36);
    return dot(x, y, 10, c);
  }
  if (op === "box" || op === "grid") {
    const w = p[2] * 10,
      h = p[3] * 6.4;
    label(x, y);
    return (
      <>
        <rect
          className="art-stroke"
          x={x - w / 2}
          y={y - h / 2}
          pathLength={1}
          rx={0}
          width={w}
          height={h}
          fill={paint(c)}
          fillOpacity=".14"
          strokeWidth={4}
          stroke={paint(c)}
        />
        {op === "grid" &&
          Array.from({ length: 9 }, (_, i) => (
            <path
              key={i}
              d={
                "M" +
                (x - w / 2) +
                " " +
                (y - h / 2 + (h * (i + 1)) / 10) +
                "h" +
                w +
                " M" +
                (x - w / 2 + (w * (i + 1)) / 10) +
                " " +
                (y - h / 2) +
                "v" +
                h
              }
              stroke={paint(c)}
              opacity=".35"
              strokeWidth={2}
            />
          ))}
      </>
    );
  }
  if (op === "circle" || op === "ellipse") {
    const w = p[2] * 10,
      h = (p[3] || p[2]) * 10;
    if (text) label(x, y - h > 45 ? y - h - 28 : y);
    return <Stroke d={ellipse(x, y, w, h)} c={c} fill={paint(c)} />;
  }
  const pts = pair(p),
    [mx, my] = mean(pts);
  if (text) {
    const [u, v] = pts.at(-1),
      dx = u - x,
      dy = v - y;
    if (op === "arrow" || op === "line") {
      const vertical = Math.abs(dy) > Math.abs(dx) * 1.8;
      const offset = vertical ? Math.min(210, measure(text, 34) / 2 + 26) : 0;
      const ax = vertical ? mx + (mx > 580 ? -offset : offset) : mx;
      const ay = vertical ? my : my + (dx < 0 ? 42 : -42);
      const circle =
        o.refs?.length === 1 &&
        objects.find((q) => q.id === o.refs[0] && q.op === "circle");
      if (circle) {
        const [cx, cy] = xy(circle.p);
        const k = 1 + (measure(text, 34) * 0.5 + 44) / (circle.p[2] * 10);
        label(cx + (mx - cx) * k, cy + (my - cy) * k);
      } else label(ax, ay);
    } else label(mx, op === "polygon" ? my : my - 32);
  }
  if (o.legs) {
    const [a, b] = o.legs;
    label((pts[0][0] + pts[1][0]) / 2, y + 42, String(a).replace(".", ","));
    label(x - 43, (pts[0][1] + pts[2][1]) / 2, String(b).replace(".", ","));
  }
  if (op === "arrow") return connector(pts.flat(), c);
  const d =
    "M" +
    pts[0].join(" ") +
    (op === "curve" ? "C" : "L") +
    pts.slice(1).flat().join(" ") +
    (op === "polygon" ? "Z" : "");
  const stroke = (
    <Stroke
      d={d}
      c={c}
      trace={op === "trace"}
      fill={op === "polygon" ? paint(c) : "none"}
    />
  );
  if (!o.legs) return stroke;
  const side = Math.min(26, (pts[1][0] - x) / 6, (y - pts[2][1]) / 6);
  return (
    <>
      {stroke}
      <path
        d={"M " + x + " " + (y - side) + " h " + side + " v " + side}
        stroke="currentColor"
        strokeWidth={3.5}
        fill="none"
      />
    </>
  );
}
function measure(s, size) {
  const context = (measure.ctx ??= document
    .createElement("canvas")
    .getContext("2d"));
  context.font = "700 " + size + "px 'Manrope Variable',sans-serif";
  return context.measureText(s).width;
}
function caption(s, math) {
  if (!math || (!/[\\^_{}]/.test(s) && /[a-zA-ZÀ-ž]{2}/.test(s))) return s;
  try {
    return (
      <span
        dangerouslySetInnerHTML={{
          __html: katex.renderToString(typeset(s), {
            trust: false,
            throwOnError: true,
            strict: false,
            maxSize: 4,
            maxExpand: 60,
            output: "html",
          }),
        }}
      />
    );
  } catch {
    return s;
  }
}
// Let the browser typeset first. Only shrink when an indivisible span
// still exceeds the available width after natural KaTeX line breaks.
const Note = React.memo(function Note({ item, active = false }) {
  const inner = useRef(null);
  useLayoutEffect(() => {
    const e = inner.current,
      box = e.parentElement;
    function fit() {
      if (!box.isConnected || !box.clientWidth) return;
      e.style.fontSize = "";
      const ratio =
        e.scrollWidth > e.clientWidth ? (e.clientWidth - 2) / e.scrollWidth : 1;
      if (ratio < 0.998) e.style.fontSize = ratio + "em";
    }
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(box);
    document.fonts.ready.then(fit);
    return () => watch.disconnect();
  }, [item.text, item.math]);
  return (
    <div
      data-note={item.id}
      className={
        "art-note" +
        (active ? " art-current-note" : "") +
        (item.math ? " art-equation" : "")
      }
    >
      <div ref={inner}>{caption(item.text, item.math)}</div>
    </div>
  );
});
function History({ items }) {
  if (!items.length) return null;
  return (
    <div className="art-history" role="group" aria-label="Passos anteriores">
      {items.map((item, i) => (
        <React.Fragment key={item.id}>
          {item.title && item.turn !== items[i - 1]?.turn && (
            <strong>{item.title}</strong>
          )}
          <Note item={item} />
        </React.Fragment>
      ))}
    </div>
  );
}
export function Drawing({ row, paused, pointer, heading }) {
  const root = useRef(null),
    tag = useId().replace(/[^a-zA-Z0-9]/g, "");
  const [revision, refresh] = useState(0),
    [width, setWidth] = useState(800),
    [viewport, setViewport] = useState([
      window.innerWidth,
      window.innerHeight,
      0,
    ]),
    [measurements, setMeasurements] = useState(null);
  const plotBox = useRef(null);
  const { frame, motion } = row;
  useLayoutEffect(() => {
    if (!motion) return;
    motion.notify = () => refresh((n) => n + 1);
    return () => {
      delete motion.notify;
    };
  }, [motion]);
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) =>
      setWidth(entry.contentRect.width || 800),
    );
    observer.observe(plotBox.current);
    const resize = () =>
      setViewport(([, , epoch]) => [
        window.innerWidth,
        window.innerHeight,
        epoch + 1,
      ]);
    window.addEventListener("resize", resize);
    document.fonts.ready.then(() => {
      if (root.current) resize();
    });
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", resize);
    };
  }, []);
  const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const playing = !paused && !!motion?.playing && !reduced;
  const n = motion?.count ?? frame.actions.length;
  const objects = projectGeometry(frameAt(frame, n));
  if (
    frame.actions[0]?.op === "sets" &&
    n === 1 &&
    (motion?.fraction ?? 1) < 0.37
  ) {
    const k = objects.findIndex((o) => o.id === frame.actions[0].id);
    if (k >= 0) objects[k] = { ...objects[k], first: true };
  }
  const action = frame.actions[n - 1],
    focus = pointer?.code?.startsWith("art:")
      ? pointer.code.slice(4)
      : action?.id;
  const { plot, past, work, result } = compose(row, objects, n, focus);
  const hasPlot = plot.some((o) => o.shape !== "param");
  const labels = [],
    obstacles = [],
    assets = [];
  const groups = plot.map((o) => {
    if (o.op === "motion") return () => null;
    const hot = focus === o.id;
    const add = (x, y, text, c, size, math = false) => {
      const s = String(text);
      const px = Math.max(Math.min(38, 13000 / width), size);
      const w = measure(s, px);
      const h = math ? px * 1.65 : px * 1.24;
      labels.push({
        x,
        y,
        s,
        c,
        size: px,
        w: Math.min(955, w + 18),
        h,
        math,
        id: o.id,
        hot,
      });
    };
    const [x, y] = xy(o.p);
    const scale = (o.scale || 1) * (hot && action?.op === "focus" ? 1.18 : 1);
    const style = {
      transform: "scale(" + scale + ") rotate(" + (o.rotate || 0) + "deg)",
    };
    if (["model", "clip"].includes(o.op)) {
      const w = o.p[2] * 10,
        h = o.op === "clip" ? (w * 9) / 16 : w;
      const size = Math.hypot(w, h);
      obstacles.push({
        x,
        y,
        w: (o.rotate ? size : w) * scale,
        h: (o.rotate ? size : h) * scale,
      });
      assets.push(
        <div
          className="art-asset"
          style={{ ...cssPos(x, y, w, h), ...style }}
          key={o.id + o.text}
        >
          {o.op === "model" ? (
            <Studio3D item={o} playing={playing} />
          ) : (
            <Clip
              item={o}
              playing={playing}
              settled={motion?.done || n === 0}
            />
          )}
        </div>,
      );
    }
    const graphic = sceneElement(o, objects, tag + "_" + o.id, add);
    return (boxes) => (
      <g
        key={o.id}
        data-item={o.id}
        style={style}
        className={hot ? "art-hot" : ""}
      >
        {typeof graphic === "function" ? graphic(boxes) : graphic}
      </g>
    );
  });
  const legend = [];
  const links = plot.filter((o) => o.op === "link");
  for (const shape of plot) {
    if (!["box", "grid"].includes(shape.op) || shape.rotate) continue;
    const [x, y] = xy(shape.p),
      scale = shape.scale || 1;
    const avoids = links
      .filter((o) => o.refs.includes(shape.id))
      .flatMap((o) => o.refs)
      .filter((id) => id !== shape.id);
    if (avoids.length)
      obstacles.push({
        x,
        y,
        w: shape.p[2] * 10 * scale + 88,
        h: shape.p[3] * 6.4 * scale + 88,
        avoids,
      });
  }
  const placed = packLabels(labels, obstacles, legend, obstaclesFor(plot));
  const world = fitWorld(plot, placed, obstacles);
  const signature = [
    row.turn,
    n,
    viewport.join(","),
    width,
    work.map((o) => o.id).join("/"),
  ].join(":");
  const split = measurements?.key === signature ? measurements.split : 0;
  const visible = work.slice(split);
  const history = [...past, ...work.slice(0, split)];
  const current =
    visible.find((o) => o.hot) || (!result.length && visible.at(-1));
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || !work.length || measurements?.key === signature) return;
    const column = el.querySelector(".art-notes");
    const gap = parseFloat(getComputedStyle(column).rowGap) || 0;
    const heights = Array.from(
      column.children,
      (child) => child.offsetHeight + gap,
    );
    const stacked =
      hasPlot && (el.clientWidth < 760 || (world?.flat && work.length === 1));
    const fixed =
      el.parentElement.querySelector(".art-heading").offsetHeight +
      (el.querySelector(".art-conclusion")?.offsetHeight || 0) +
      (stacked ? plotBox.current.offsetHeight : 0) +
      170;
    const budget = Math.max(
      65,
      Math.min(viewport[1] - fixed, viewport[1] * 0.46),
    );
    const cut = pageBreak(work, heights, budget);
    setMeasurements({ key: signature, split: cut });
  }, [signature, measurements]);
  const refs = useRef([]),
    positions = useRef(new Map());
  useLayoutEffect(() => {
    const el = root.current;
    const next = new Map();
    for (const g of el.querySelectorAll("[data-item]")) {
      const k = g.dataset.item,
        bounds = g.getBBox(),
        prev = positions.current.get(k);
      next.set(k, bounds);
      if (
        prev &&
        !g.querySelector("path.art-stroke,rect") &&
        action?.op === "move" &&
        prev.width &&
        playing
      ) {
        const dx = prev.x - bounds.x,
          dy = prev.y - bounds.y;
        if (dx || dy)
          g.animate(
            [{ translate: dx + "px " + dy + "px" }, { translate: "0 0" }],
            { duration: 650, easing: "ease-in-out" },
          );
      }
    }
    positions.current = next;
    for (const a of el.getAnimations({ subtree: true })) {
      if (!playing && !motion?.done && a.playState === "running") a.pause();
      if (playing && a.playState === "paused") a.play();
    }
  }, [playing, n, row]);
  useLayoutEffect(() => {
    let changes = 0;
    refs.current.slice(0, placed.length).forEach((e, i) => {
      if (!e) return;
      e.style.transform = "none";
      const f = Math.min(
        1,
        (e.parentElement.clientWidth - 2) / Math.max(1, e.scrollWidth),
        (e.parentElement.clientHeight - 1) / Math.max(1, e.scrollHeight),
      );
      if (f < 0.998) {
        e.style.transform = "scale(" + f + ")";
        changes++;
      }
    });
    if (root.current) root.current.dataset.adjusted = String(changes);
  }, [width, revision, row, n]);
  return (
    <div className="art-board">
      <History items={history} />
      <div className="art-current">
        <div className="art-heading">
          {!n && row.priorNotes?.title ? row.priorNotes.title : heading}
        </div>
        <div
          className={
            "art-stage" +
            (motion?.done ? " art-finished" : !playing ? " art-hold" : "")
          }
          ref={root}
          data-drawn={n}
          data-overflow={legend.length ? "legend" : "no"}
          data-legend={legend.length}
          aria-label={row.ink}
        >
          <div
            className="art-content"
            data-split={
              hasPlot &&
              !!visible.length &&
              !(world?.flat && visible.length === 1)
            }
          >
            <div
              className="art-plot"
              data-flat={!!world?.flat}
              ref={plotBox}
              hidden={!hasPlot}
            >
              <div
                className="art-world"
                style={{ transform: world?.transform }}
              >
                {plot.some((o) => o.op === "motion") && (
                  <Kinetic
                    items={plot}
                    playing={playing}
                    clock={motion}
                    focus={focus}
                    reduced={reduced}
                    token={row.turn}
                  />
                )}
                {assets}
                <svg
                  className="teaching-art"
                  viewBox="0 0 1000 640"
                  role="img"
                  aria-label={row.ink}
                >
                  {groups.map((render) => render(placed))}
                  {guides(placed).map((p, i) => (
                    <line
                      key={i}
                      {...p}
                      stroke="currentColor"
                      opacity=".54"
                      strokeWidth={2}
                      strokeDasharray="4 4"
                    />
                  ))}
                </svg>
                {placed.map(({ s, c, x, y, w, h, size, hot, math, id }, i) => (
                  <div
                    key={id + "." + i + "." + s}
                    data-label={id}
                    className={"art-label" + (hot ? " art-reading" : "")}
                    style={{
                      ...cssPos(x, y, w, h),
                      color: paint(c),
                      fontSize: size / 10 + "cqw",
                    }}
                  >
                    <div ref={(e) => (refs.current[i] = e)}>
                      {caption(s, math)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
            <div className="art-notes" hidden={!visible.length}>
              {visible.map((item) => (
                <Note key={item.id} item={item} active={item === current} />
              ))}
            </div>
          </div>
          {!!legend.length && (
            <div className="art-legend">
              {legend.map((l, i) => (
                <span key={i} style={{ color: paint(l.c) }}>
                  {caption(l.s, l.math)}
                </span>
              ))}
            </div>
          )}
          {result.map((item) => (
            <div key={item.id} className="art-conclusion">
              <Note item={item} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
