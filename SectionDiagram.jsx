import React, { useEffect, useId, useRef, useState } from "react";
import { sectionGeometry, sectionKind } from "./measure.js";

// One shared slice drives the solid, the side lengths and the plan view.
// The inset has a different *constant* scale so changes remain perceptible.
const X = 135,
  Y = 153,
  R = 114,
  top = 45,
  base = 258,
  tilt = 0.235;
const outline = "var(--edge)",
  cut = "var(--measure)",
  height = "var(--offset)",
  outer = "var(--original)";
function model(kind, profile) {
  const sphere = kind === "sphere",
    round = sectionGeometry(kind, 0).shape === "disk";
  const apex = ["cone", "pyramid", "tetrahedron"].includes(kind);
  const origin = sphere ? Y : base;
  const unit = sphere
    ? R * (profile ? 1 : Math.sqrt(1 - tilt ** 2))
    : base - top;
  const width = sphere ? R : round ? 102 : 112;
  const at = (u) => {
    const q = sectionGeometry(kind, u);
    return { ...q, y: origin - q.position * unit, span: q.size * width };
  };
  return { kind, sphere, round, apex, unit, origin, width, profile, at };
}
function vertices(shape, x, y, size, projected) {
  if (!projected) {
    if (shape === "triangle")
      return [
        [x, y - size],
        [x + 0.8660254 * size, y + size / 2],
        [x - 0.8660254 * size, y + size / 2],
      ];
    const w = size * 0.79;
    return [
      [x - w, y + w],
      [x + w, y + w],
      [x + w, y - w],
      [x - w, y - w],
    ];
  }
  if (shape === "triangle")
    return [
      [x - size, y + size * 0.13],
      [x + size, y + size * 0.13],
      [x, y - size * 0.26],
    ];
  return [
    [x - size, y + size * 0.12],
    [x + size * 0.53, y + size * 0.12],
    [x + size, y - size * 0.12],
    [x - size * 0.53, y - size * 0.12],
  ];
}
function Shell({ m, shade, part }) {
  const { sphere, apex, width: w, round, profile } = m;
  const style = {
    fill: shade,
    stroke: outline,
    fillOpacity: part === "volume" ? 0.97 : 0.62,
    strokeWidth: part === "surface" ? 4 : 2.3,
  };
  if (sphere)
    return (
      <g>
        <circle data-part="surface" cx={X} cy={Y} r={R} {...style} />
        {!profile && (
          <>
            <ellipse
              cx={X}
              cy={Y}
              rx={R * 0.38}
              ry={R}
              fill="none"
              stroke={outline}
              strokeDasharray="4 6"
              opacity=".42"
              strokeWidth="1.6"
            />
            <ellipse
              cx={X}
              cy={Y}
              rx={R}
              ry={R * tilt}
              fill="none"
              stroke={outline}
              strokeDasharray="6 5"
              opacity=".48"
              strokeWidth="1.6"
            />
          </>
        )}
      </g>
    );
  if (profile || round) {
    const path = apex
      ? "M" +
        (X - w) +
        " " +
        base +
        " L" +
        X +
        " " +
        top +
        " L" +
        (X + w) +
        " " +
        base
      : "M" + (X - w) + " " + base + "V" + top + "h" + 2 * w + "V" + base;
    return (
      <>
        <path
          data-part="surface"
          d={
            path +
            (profile
              ? "Z"
              : "A" +
                w +
                " " +
                w * tilt +
                " 0 0 1 " +
                (X - w) +
                " " +
                base +
                "Z")
          }
          {...style}
        />
        {!profile && (
          <ellipse
            data-part="base"
            cx={X}
            cy={base}
            rx={w}
            ry={w * tilt}
            fill="none"
            stroke={outline}
            strokeDasharray="5 5"
            strokeWidth="1.9"
          />
        )}
        {!profile && !apex && (
          <ellipse cx={X} cy={top} rx={w} ry={w * tilt} {...style} />
        )}
      </>
    );
  }
  const ends = [m.at(0), m.at(1)].map((q) =>
    vertices(q.shape, X, q.y, q.span, true),
  );
  const [lower, upper] = ends;
  return (
    <>
      <polygon
        data-part="base"
        points={lower.join(" ")}
        {...style}
        strokeDasharray="5 4"
      />
      {lower.map((a, i) => {
        const j = (i + 1) % lower.length;
        return (
          <polygon
            key={i}
            data-part="face"
            points={[a, lower[j], upper[j], upper[i]].join(" ")}
            {...style}
            fillOpacity={i === 0 ? 0.55 : 0.09}
          />
        );
      })}
      {!apex && <polygon points={upper.join(" ")} {...style} />}
    </>
  );
}
function Face({ m, q, ghost = false, active }) {
  const { span, y, shape } = q;
  const style = {
    stroke: ghost ? outline : cut,
    strokeWidth: ghost ? 1.8 : active ? 3 : 2.2,
    opacity: ghost ? 0.48 : 1,
    fill: ghost ? outline : cut,
    fillOpacity: ghost ? 0.05 : 0.22,
  };
  if (m.profile)
    return (
      <line
        data-part="section"
        x1={X - span}
        x2={X + span}
        y1={y}
        y2={y}
        {...style}
        stroke={outline}
        opacity=".6"
        strokeDasharray={m.round ? "5 4" : undefined}
        strokeWidth="2"
      />
    );
  if (m.round)
    return (
      <ellipse
        data-part={ghost ? undefined : "section"}
        cx={X}
        cy={y}
        rx={span}
        ry={span * tilt}
        {...style}
      />
    );
  return (
    <polygon
      data-part={ghost ? undefined : "section"}
      points={vertices(shape, X, y, span, true).join(" ")}
      {...style}
    />
  );
}
function Rule({ a, b, color, part, focus }) {
  return (
    <line
      data-part={part}
      x1={a[0]}
      y1={a[1]}
      x2={b[0]}
      y2={b[1]}
      stroke={color}
      strokeWidth={part && focus === part ? 6 : 4.2}
      strokeLinecap="round"
    />
  );
}
function Legend({ m, y, focus }) {
  const entries = [
    [
      cut,
      m.round ? "Raio da fatia" : "Lado da fatia",
      m.round ? "sliceRadius" : "sliceEdge",
    ],
    [height, m.sphere ? "Até o centro" : "Altura do corte", "offset"],
    [
      outer,
      m.sphere ? "Raio da esfera" : m.round ? "Raio da base" : "Lado da base",
      m.round ? "radius" : "edge",
    ],
  ];
  return entries.map(([color, label, part], i) => {
    const yy = y + 34 * i;
    return (
      <g key={part}>
        <Rule a={[276, yy]} b={[299, yy]} color={color} />
        <text
          x="310"
          y={yy + 6}
          style={{ fill: focus === part ? color : "var(--ink)" }}
        >
          {label}
        </text>
      </g>
    );
  });
}
function Plan({ q, focus }) {
  const x = 371,
    y = 118,
    r = 64,
    size = q.size * r;
  const outlineStyle = {
    stroke: outline,
    fill: "none",
    strokeDasharray: "4 5",
    strokeWidth: 1.8,
    opacity: 0.54,
  };
  const areaStyle = {
    stroke: cut,
    fill: cut,
    fillOpacity: 0.18,
    strokeWidth: focus === "section" ? 3 : 2.1,
  };
  const shape = (scale) => vertices(q.shape, x, y, scale, false);
  const [a, b] = q.shape === "triangle" ? shape(size).slice(1) : shape(size);
  return (
    <g data-view="plan">
      <text textAnchor="middle" x={x} y={26}>
        Vista de cima
      </text>
      {q.shape === "disk" ? (
        <>
          <circle cx={x} cy={y} r={r} {...outlineStyle} />
          <circle data-inset="disk" cx={x} cy={y} r={size} {...areaStyle} />
          <Rule
            a={[x, y]}
            b={[x + size, y]}
            color={cut}
            part="insetRadius"
            focus={focus === "sliceRadius" ? "insetRadius" : ""}
          />
          <circle cx={x} cy={y} r={4} fill={cut} />
        </>
      ) : (
        <>
          <polygon points={shape(r).join(" ")} {...outlineStyle} />
          <polygon
            data-inset={q.shape}
            points={shape(size).join(" ")}
            {...areaStyle}
          />
          <Rule
            a={a}
            b={b}
            color={cut}
            part="insetEdge"
            focus={focus === "sliceEdge" ? "insetEdge" : ""}
          />
        </>
      )}
    </g>
  );
}
function Dimensions({ m, q, part }) {
  const { sphere, origin, width: w, profile, round } = m;
  const y = q.y,
    ref = [X, origin],
    at = [X, y],
    end = [X + q.span, y];
  const side = Math.min(12, Math.abs(origin - y) * 0.42, q.span * 0.42);
  const first = vertices(q.shape, X, origin, w, true);
  const next = vertices(q.shape, X, y, q.span, true);
  const original = sphere ? (profile ? end : [X - w, origin]) : [X + w, origin];
  const variable = round || profile ? [at, end] : next;
  const axis = round ? "radius" : "edge";
  return (
    <>
      <path
        d={
          "M" +
          X +
          " " +
          (sphere ? Y - R : top) +
          " V" +
          (sphere ? Y + R : base)
        }
        stroke={outline}
        strokeDasharray="5 5"
        strokeWidth={1.7}
        fill="none"
      />
      {profile && sphere && (
        <path
          d={
            "M" +
            ref.join(" ") +
            " L" +
            at.join(" ") +
            " L" +
            end.join(" ") +
            " Z"
          }
          fill={height}
          opacity=".13"
        />
      )}
      {round || profile ? (
        <Rule
          a={round ? ref : [X - w, origin]}
          b={original}
          color={outer}
          part={axis}
          focus={part}
        />
      ) : (
        <Rule
          a={first[0]}
          b={first[1]}
          color={outer}
          part={axis}
          focus={part}
        />
      )}
      <Rule
        a={ref}
        b={at}
        color={height}
        part="offset"
        focus={part === "altitude" ? "offset" : part}
      />
      <Rule
        a={!round && profile ? [X - q.span, y] : variable[0]}
        b={variable[1]}
        color={cut}
        part={round ? "sliceRadius" : "sliceEdge"}
        focus={part}
      />
      {profile && side > 2 && (
        <path
          d={
            "M" +
            X +
            " " +
            (y + Math.sign(origin - y) * side) +
            " h" +
            side +
            " V" +
            y
          }
          stroke="var(--ink)"
          fill="none"
          strokeWidth={1.8}
        />
      )}
      <circle
        data-part="center"
        cx={X}
        cy={origin}
        r={part === "center" ? 7 : 4.6}
        fill={outer}
        stroke="var(--paper)"
        strokeWidth="2"
      />
      <circle
        cx={X}
        cy={y}
        r={4.3}
        fill={cut}
        stroke="var(--paper)"
        strokeWidth="1.8"
      />
    </>
  );
}

export function SectionDiagram({ r, pointer, paused = false, view }) {
  const kind = sectionKind(r);
  const profile = view === "section";
  const m = model(kind, profile);
  const [manual, hold] = useState(null);
  const [position, setPosition] = useState(m.sphere ? 0.58 : 0.46);
  const phase = useRef(
    m.sphere ? Math.asin(0.58 / 0.89) : Math.asin((0.46 - 0.5) / 0.42),
  );
  const tag = useId().replace(/[^a-z0-9_-]/gi, "");
  const part = pointer?.code?.split(":")[1];
  const q = m.at(manual ?? position);
  // The teacher is talking about one slice: go there and stay.
  const mark = (type) => r.marks?.findLast((k) => k.type === type);
  const target = mark("fatia")?.a / 100;
  const chosen = Number.isFinite(target);
  const here = useRef(position);
  here.current = position;
  useEffect(() => {
    if (!chosen) return;
    let frame, start;
    const from = here.current;
    const go = (now) => {
      start ??= now;
      const k = Math.min(1, (now - start) / 900);
      setPosition(from + (target - from) * k * k * (3 - 2 * k));
      if (k < 1) frame = requestAnimationFrame(go);
    };
    frame = requestAnimationFrame(go);
    return () => cancelAnimationFrame(frame);
  }, [target, chosen]);
  const stop = paused || profile || manual !== null || chosen;
  useEffect(() => {
    if (stop) return;
    const media = matchMedia("(prefers-reduced-motion: reduce)");
    let frame, last;
    const animate = (now) => {
      if (last === undefined) last = now;
      if (now - last >= 40) {
        phase.current += (Math.min(85, now - last) * Math.PI) / 5200;
        setPosition(
          m.sphere
            ? 0.89 * Math.sin(phase.current)
            : 0.5 + 0.42 * Math.sin(phase.current),
        );
        last = now;
      }
      frame = requestAnimationFrame(animate);
    };
    const toggle = () => {
      cancelAnimationFrame(frame);
      last = undefined;
      if (!media.matches) frame = requestAnimationFrame(animate);
    };
    toggle();
    media.addEventListener("change", toggle);
    return () => {
      cancelAnimationFrame(frame);
      media.removeEventListener("change", toggle);
    };
  }, [m.sphere, stop]);
  const set = (u) => hold(m.at(u).position);
  function drag(e) {
    e.stopPropagation();
    const el = e.currentTarget;
    if (!el.hasPointerCapture(e.pointerId)) return;
    const matrix = el.ownerSVGElement.getScreenCTM();
    if (!matrix) return;
    const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(
      matrix.inverse(),
    );
    set((m.origin - point.y) / m.unit);
  }
  function key(e) {
    const mapping = {
      ArrowUp: q.position + 0.05,
      ArrowDown: q.position - 0.05,
      Home: m.sphere ? -1 : 0,
      End: 1,
    };
    if (e.key === "Enter") hold(null);
    else if (Object.hasOwn(mapping, e.key)) set(mapping[e.key]);
    else return;
    e.preventDefault();
    e.stopPropagation();
  }
  const layers =
    view === "stack"
      ? Array.from({ length: mark("camadas")?.n ?? 11 }, (_, i, n = mark("camadas")?.n ?? 11) =>
          m.at(m.sphere ? (2 * (i + 0.5)) / n - 1 : (i + 0.5) / n),
        )
      : [];
  const low = m.sphere ? -100 : 0;
  const title = r.ink || "Seção do sólido";
  return (
    <svg
      role="img"
      className="measures section-diagram"
      data-shape={kind}
      data-section={view}
      data-position={q.position}
      data-active={part}
      viewBox="0 0 480 334"
      aria-label={title}
    >
      <defs>
        <radialGradient id={tag} cx="30%" cy="20%" r="90%">
          <stop stopColor="var(--light)" />
          <stop offset="1" stopColor="var(--shade)" />
        </radialGradient>
      </defs>
      <Shell m={m} shade={"url(#" + tag + ")"} part={part} />
      {layers.map((layer, i) => (
        <Face m={m} q={layer} ghost key={i} />
      ))}
      <Face m={m} q={q} active={part === "section"} />
      <Dimensions m={m} q={q} part={part} />
      <Plan q={q} focus={part} />
      <Legend m={m} y={221} focus={part} />
      <text x={X} y="318" textAnchor="middle">
        {profile
          ? "Corte lateral"
          : view === "stack"
            ? "Camadas"
            : "Fatia em destaque"}
      </text>
      <line
        role="slider"
        className="handle"
        aria-label="Posição da fatia"
        aria-valuemin={low}
        aria-valuemax="100"
        aria-valuenow={Math.round(q.position * 100)}
        tabIndex={0}
        x1={X - Math.max(40, q.span)}
        x2={X + Math.max(40, q.span)}
        y1={q.y}
        y2={q.y}
        strokeWidth="38"
        stroke="transparent"
        strokeLinecap="round"
        onPointerDown={(e) => {
          e.stopPropagation();
          e.currentTarget.setPointerCapture(e.pointerId);
          hold(q.position);
        }}
        onPointerMove={drag}
        onPointerUp={(e) => e.stopPropagation()}
        onDoubleClick={(e) => {
          e.stopPropagation();
          hold(null);
        }}
        onKeyDown={key}
      />
    </svg>
  );
}
