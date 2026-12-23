import React, { useId, useState, useEffect } from "react";
import "./measures.css";
import { sectionView, sectionKind } from "./measure.js";
import { SectionDiagram } from "./SectionDiagram.jsx";
const accent = "var(--measure)",
  edge = "var(--edge)";
function Segment({ part, a, b, active = true, serial = 0 }) {
  return (
    <line
      data-part={part}
      key={active ? serial : "still"}
      className={active ? "side-trace" : undefined}
      x1={a[0]}
      y1={a[1]}
      x2={b[0]}
      y2={b[1]}
      stroke={active ? accent : edge}
      strokeWidth={active ? 5 : 3}
      strokeLinecap="round"
      pathLength="1"
    />
  );
}
function Dot({ at, active, part }) {
  return (
    <circle
      data-part={part}
      cx={at[0]}
      cy={at[1]}
      r={active ? 8 : 5}
      fill={active ? accent : edge}
      stroke="var(--paper)"
      strokeWidth={2}
    />
  );
}
function Round({ kind, part, serial, paint }) {
  const [angle, rotate] = useState(-0.55),
    [last, setLast] = useState("radius");
  useEffect(() => {
    if (["radius", "diameter"].includes(part)) setLast(part);
  }, [part]);
  const diameter = last === "diameter",
    sphere = kind === "sphere";
  const x = 228,
    y = 169,
    R = 135,
    dx = R * Math.cos(angle),
    dy = R * Math.sin(angle);
  const end = [x + dx, y + dy],
    start = diameter ? [x - dx, y - dy] : [x, y];
  const label = diameter ? "Diâmetro" : "Raio",
    side = dx >= 0 ? 1 : -1;
  function move(e) {
    e.stopPropagation();
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const svg = e.currentTarget.ownerSVGElement,
      point = new DOMPoint(e.clientX, e.clientY).matrixTransform(
        svg.getScreenCTM().inverse(),
      );
    if (Math.hypot(point.y - y, point.x - x) > 8)
      rotate(Math.atan2(point.y - y, point.x - x));
  }
  return (
    <g>
      <circle
        cx={x}
        cy={y}
        r={R}
        fill={paint}
        fillOpacity={part === "volume" ? 1 : sphere ? 0.78 : 0.34}
        stroke={part === "surface" ? accent : edge}
        strokeWidth={part === "surface" ? 5 : 2.5}
        data-part="surface"
      />
      {sphere && (
        <g fill="none" stroke={edge} strokeWidth="1.8">
          <path
            d="M93 169a135 36 0 0 1 270 0"
            strokeDasharray="6 6"
            opacity=".68"
          />
          <path d="M93 169a135 36 0 0 0 270 0" opacity=".8" />
          <ellipse
            cx={x}
            cy={y}
            rx="54"
            ry={R}
            opacity=".35"
            strokeDasharray="5 5"
          />
          {part === "section" && (
            <ellipse
              data-part="section"
              cx={x}
              cy={y}
              rx={R}
              ry="36"
              fill={accent}
              fillOpacity=".18"
              stroke={accent}
              strokeWidth="4"
            />
          )}
        </g>
      )}
      <Segment
        a={start}
        b={end}
        part={last}
        serial={part === last ? serial : 0}
      />
      <Dot at={[x, y]} active={part === "center"} part="center" />
      <Dot at={end} active={true} part="endpoint" />
      {diameter && <Dot at={start} active={true} />}
      <text
        textAnchor="middle"
        x={x + dy * 0.25 * side}
        y={y + dx * 0.25 * side + 6}
      >
        Centro
      </text>
      <text
        textAnchor="middle"
        x={x + dx * 0.52 - dy * 0.17 * side}
        y={y + dy * 0.52 - dx * 0.17 * side + 5}
        className="measure-name"
      >
        {label}
      </text>
      <circle
        className="handle"
        cx={end[0]}
        cy={end[1]}
        r="20"
        fill="transparent"
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={move}
        onPointerUp={(e) => e.stopPropagation()}
      />
    </g>
  );
}
function Axial({ kind, part, serial, paint }) {
  const cone = kind === "cone",
    diameter = part === "diameter",
    slant = part === "slant";
  return (
    <g>
      <path
        d={
          cone
            ? "M105 261L228 47L351 261A123 41 0 0 1 105 261Z"
            : "M105 261V69H351V261A123 41 0 0 1 105 261Z"
        }
        fill={paint}
        fillOpacity=".65"
        stroke={edge}
        strokeWidth="2.5"
      />
      {!cone && (
        <ellipse
          cx={228}
          cy={69}
          rx="123"
          ry="41"
          fill={paint}
          stroke={edge}
          strokeWidth="2.5"
        />
      )}
      <ellipse
        data-part="base"
        cx={228}
        cy={261}
        rx="123"
        ry="41"
        fill={part === "base" ? accent : edge}
        opacity=".22"
      />
      <path
        d="M105 261a123 41 0 0 1 246 0"
        strokeDasharray="7 6"
        fill="none"
        stroke={edge}
        strokeWidth="2"
      />
      {part === "base" && (
        <ellipse
          cx={228}
          cy={261}
          rx="123"
          ry="41"
          fill="none"
          stroke={accent}
          strokeWidth="4"
        />
      )}
      <Segment
        a={[228, cone ? 47 : 69]}
        b={[228, 261]}
        part="altitude"
        active={part === "altitude"}
        serial={serial}
      />
      <path d="M228 246h15v15" fill="none" stroke={edge} strokeWidth="2" />
      <text x="212" y="185" textAnchor="end">
        Altura
      </text>
      <Segment
        a={[diameter ? 105 : 228, 261]}
        b={[351, 261]}
        active={!part || part === "radius" || diameter}
        part={diameter ? "diameter" : "radius"}
        serial={serial}
      />
      <text x={diameter ? 228 : 286} textAnchor="middle" y="289">
        {diameter ? "Diâmetro" : "Raio"}
      </text>
      <Dot at={[228, 261]} active={part === "center"} part="center" />
      <Dot
        at={[228, cone ? 47 : 69]}
        active={part === "vertex"}
        part={cone ? "vertex" : "top"}
      />
      {slant && (
        <>
          <Segment part="slant" a={[228, 47]} b={[351, 261]} serial={serial} />
          <text x="302" y="145">
            Geratriz
          </text>
        </>
      )}
    </g>
  );
}
function Polyhedron({ kind, part, serial }) {
  const apex = ["pyramid", "tetrahedron"].includes(kind),
    tri = ["prism", "tetrahedron"].includes(kind);
  const base = tri
    ? [
        [101, 288],
        [319, 288],
        [264, 204],
      ]
    : [
        [97, 288],
        [292, 288],
        [359, 218],
        [164, 218],
      ];
  const center = [0, 1].map(
    (i) => base.reduce((v, p) => v + p[i], 0) / base.length,
  );
  const top = base.map((p) => (apex ? [center[0], 38] : [p[0], p[1] - 181]));
  const points =
    part === "altitude"
      ? [center, apex ? top[0] : [center[0], center[1] - 181]]
      : part === "diagonal"
        ? [base[0], top[2]]
        : [base[0], base[1]];
  const names = {
    altitude: "Altura",
    edge: "Aresta",
    face: "Face",
    diagonal: "Diagonal",
    vertex: "Vértice",
    base: "Base",
  };
  return (
    <g stroke={edge} strokeWidth="2.5" strokeLinejoin="round">
      <polygon
        data-part="base"
        points={base.join(" ")}
        strokeDasharray="6 4"
        fill={part === "base" ? accent : edge}
        fillOpacity=".32"
      />
      {base.map((p, i) => {
        const j = (i + 1) % base.length;
        return (
          <polygon
            key={i}
            data-part="face"
            points={[p, base[j], top[j], top[i]].join(" ")}
            fill={i === 0 && part === "face" ? accent : edge}
            fillOpacity={i === 0 ? 0.28 : 0.09}
          />
        );
      })}
      {["edge", "diagonal", "altitude"].includes(part) && (
        <Segment part={part} a={points[0]} b={points[1]} serial={serial} />
      )}
      {part === "vertex" && <Dot at={top[0]} part="vertex" active />}
      <text x="228" y="325" textAnchor="middle">
        {names[part]}
      </text>
    </g>
  );
}
export function Measures({ r, pointer, paused }) {
  const requested = sectionView(r);
  const focus = /^measure:(?:section|sliceRadius|sliceEdge|offset)$/.test(
    pointer?.code,
  );
  const view = requested || (sectionKind(r) && focus ? "slice" : undefined);
  if (view)
    return (
      <SectionDiagram
        key={sectionKind(r) + view}
        r={r}
        view={view}
        pointer={pointer}
        paused={paused ?? !requested}
      />
    );
  return <StaticMeasures r={r} pointer={pointer} />;
}
function StaticMeasures({ r, pointer }) {
  const part = pointer?.code?.split(":")[1],
    id = useId().replaceAll(":", ""),
    kind = r.variant;
  const Scene = ["sphere", "circle"].includes(kind)
    ? Round
    : ["cone", "cylinder"].includes(kind)
      ? Axial
      : Polyhedron;
  return (
    <svg
      role="img"
      className="measures"
      data-shape={kind}
      data-active={part}
      aria-label={r.ink}
      viewBox="0 0 456 338"
    >
      <defs>
        <radialGradient id={id} cx="32%" cy="23%" r="80%">
          <stop stopColor="var(--light)" offset="0%" />
          <stop stopColor="var(--shade)" offset="100%" />
        </radialGradient>
      </defs>
      <Scene
        kind={kind}
        part={part}
        serial={pointer?.serial}
        paint={"url(#" + id + ")"}
      />
    </svg>
  );
}
export function PolygonMeasure({ p, pointer }) {
  const part = pointer?.code?.split(":")[1];
  if (!part || p.length < 3) return null;
  let [a, b] = p;
  if (part === "diagonal" && p.length >= 4) b = p[2];
  else if (part === "altitude") {
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      d = dx * dx + dy * dy;
    if (!d) return null;
    const distance = (q) => Math.abs((q[0] - a[0]) * dy - (q[1] - a[1]) * dx);
    const v = p.slice(2).reduce((u, q) => (distance(q) > distance(u) ? q : u));
    const t = ((v[0] - a[0]) * dx + (v[1] - a[1]) * dy) / d;
    b = [a[0] + t * dx, a[1] + t * dy];
    a = v;
  } else if (!["base", "edge"].includes(part)) return null;
  return (
    <g>
      <Segment a={a} b={b} part={part} serial={pointer.serial} />
      {part === "altitude" && (
        <text
          x={(a[0] + b[0]) / 2 + 10}
          y={(a[1] + b[1]) / 2}
          fill="#b4410e"
          fontSize="23"
        >
          h
        </text>
      )}
    </g>
  );
}
