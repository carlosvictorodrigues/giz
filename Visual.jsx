import { sectionView } from "./measure.js";
import { Measures, PolygonMeasure } from "./Measures.jsx";
import { corner, plotFunction, tickRange, trajectory } from "./geometry.js";
import { NumberLine, Parts, Pieces, Plane, PolygonMarks, markOf } from "./Figures.jsx";
import { br } from "./figures.js";
import React, { useEffect, useRef, useState, useId } from "react";
import * as T from "three";
import { SVGRenderer } from "three/examples/jsm/renderers/SVGRenderer.js";
const colors = [
  "#1b65ce",
  "#078774",
  "#da6528",
  "#8150bc",
  "#cf4066",
  "#42789e",
  "#b58409",
  "#575eb6",
];
const color = (i) => colors[i % colors.length];
const range = (n) => Array.from({ length: n }, (_, i) => i);
const short = (n) => Number(n.toPrecision(3));
function Stage({ children, h = 320, title, view }) {
  return (
    <svg role="img" aria-label={title} viewBox={view || "0 0 600 " + h}>
      {children}
    </svg>
  );
}
function Text({
  x,
  y,
  children,
  fill = "#203353",
  size = 16,
  anchor = "middle",
}) {
  return (
    <text x={x} y={y} fontSize={size} fill={fill} textAnchor={anchor}>
      {children}
    </text>
  );
}
function Plot({ r }) {
  const [a, b, c] = r.values,
    points = r.labels.map((l) => l.split(",").map(Number)),
    kind = r.variant;
  const f = plotFunction(r);
  const tick = (n) =>
    short(n).toLocaleString("pt-BR", { maximumSignificantDigits: 3 });
  const w = tickRange(
    Math.max(
      4,
      ...points.map(([x]) => Math.abs(x) * 1.15),
      kind === "poly" && r.values.length === 3 && a
        ? Math.min(100, Math.abs(b / (2 * a)) + 2)
        : 0,
    ),
  );
  const series = range(401)
    .map((i) => [w * (i / 200 - 1), f(w * (i / 200 - 1))])
    .filter((p) => Number.isFinite(p[1]));
  // A distant end of a parabola can compress the vertex to a few pixels.
  // Frame the vertex and all supplied points, including the y-intercept.
  // This intersection is connected because the vertex stays in view.
  const quadratic = kind === "poly" && r.values.length === 3 && a !== 0;
  const vertex = quadratic ? -b / (2 * a) : null;
  const view =
    quadratic && Math.abs(vertex) <= w
      ? [Math.abs(c), Math.abs(f(vertex)), (Math.abs(a) * w * w) / 4]
      : series.map((p) => Math.abs(p[1]));
  const max = tickRange(
    Math.max(2, ...points.map((p) => Math.abs(p[1])), ...view) * 1.04,
  );
  const visible = series.filter(([, y]) => Math.abs(y) <= max);
  const X = (x) => 300 + (248 * x) / w,
    Y = (y) => 165 - (125 * y) / max;
  return (
    <Stage title={r.ink} h={336}>
      {range(9).map((i) => (
        <g key={i}>
          <path
            d={"M" + (52 + 62 * i) + " 40v250 M52 " + (40 + 31.25 * i) + "h496"}
            stroke="#dce7f3"
          />
          {i !== 4 && i % 4 === 0 && (
            <>
              <Text x={52 + 62 * i} y={194} size={14}>
                {tick(((i - 4) * w) / 4)}
              </Text>
              <Text x={282} y={47 + i * 31.25} anchor="end" size={14}>
                {tick(((4 - i) * max) / 4)}
              </Text>
            </>
          )}
        </g>
      ))}
      <path
        data-anchor="eixo x"
        d="M36 165H565l-8 -5m8 5l-8 5"
        stroke="#6c8197"
        strokeWidth="1.6"
        fill="none"
      />
      <path
        data-anchor="eixo y"
        d="M300 305V20l-5 8m5 -8l5 8"
        stroke="#6c8197"
        strokeWidth="1.6"
        fill="none"
      />
      <Text x={578} y={170}>
        x
      </Text>
      <Text x={317} y={24}>
        y
      </Text>
      {!points.length && (
        <Text x={283} y={192}>
          0
        </Text>
      )}
      {kind !== "points" && (
        <polyline
          className="trace"
          pathLength="1"
          fill="none"
          stroke={color(0)}
          strokeWidth="4"
          points={visible.map(([x, y]) => [X(x), Y(y)].join(",")).join(" ")}
        />
      )}
      {points.map(([x, y], i) => (
        <g key={i} data-anchor={r.labels[i]}>
          <circle cx={X(x)} cy={Y(y)} r="6" fill={color(2)} />
          <Text
            x={Math.max(62, Math.min(538, X(x) + (x === 0 ? 45 : 0)))}
            y={Y(y) + (y < 0 ? 31 : -17)}
            fill={color(2)}
          >
            {"(" +
              x.toLocaleString("pt-BR") +
              (Number.isInteger(x) && Number.isInteger(y) ? ", " : "; ") +
              y.toLocaleString("pt-BR") +
              ")"}
          </Text>
        </g>
      ))}
    </Stage>
  );
}
function Chart({ r }) {
  const { values: v, labels: l, kind, ink } = r;
  const named = l.every((x) => x.length * l.length < 38);
  const hi = Math.max(0, ...v),
    lo = Math.min(0, ...v),
    y = (n) => 252 - (208 * (n - lo)) / (hi - lo || 1),
    x = (i) => 48 + (504 * (i + 0.5)) / l.length;
  const total = v.reduce((s, n) => s + n, 0);
  let offset = 0;
  const focus = markOf(r, "destaque")?.n,
    gap = markOf(r, "diferenca");
  const dim = (i) => (focus && focus !== i + 1 ? 0.35 : undefined);
  return (
    <>
      <Stage title={ink} h={314}>
        {kind === "pie" ? (
          <g transform="rotate(-90 300 148)">
            {v.map((n, i) => {
              const start = offset;
              offset += n / total;
              return (
                <circle
                  key={i}
                  opacity={dim(i)}
                  data-anchor={l[i]}
                  r="66"
                  cx="300"
                  cy="148"
                  pathLength="100"
                  fill="none"
                  stroke={color(i)}
                  strokeWidth="132"
                  strokeDasharray={(100 * n) / total + " 100"}
                  strokeDashoffset={-100 * start}
                />
              );
            })}
          </g>
        ) : (
          <>
            <path stroke="#a6bbd0" d={"M36 " + y(0) + "H564"} />
            {kind === "line" && (
              <polyline
                className="trace"
                pathLength="1"
                strokeWidth="4"
                stroke={color(0)}
                fill="none"
                points={v.map((n, i) => x(i) + "," + y(n)).join(" ")}
              />
            )}
            {v.map((n, i) => (
              <g key={i} data-anchor={l[i]} opacity={dim(i)}>
                {kind === "bars" ? (
                  <rect
                    x={x(i) - 143 / v.length}
                    y={Math.min(y(n), y(0))}
                    width={286 / v.length}
                    height={Math.abs(y(n) - y(0))}
                    fill={r.later?.includes(i) ? "none" : color(i)}
                    stroke={r.later?.includes(i) ? color(i) : "none"}
                    strokeWidth="2.5"
                    strokeDasharray="8 7"
                  />
                ) : (
                  <circle
                    cx={x(i)}
                    cy={y(n)}
                    r="6"
                    stroke="white"
                    strokeWidth="2"
                    fill={color(0)}
                  />
                )}
                <Text x={x(i)} y={y(n) + (n < 0 ? 25 : -15)}>
                  {r.later?.includes(i) ? "?" : br(n)}
                </Text>
                <Text x={x(i)} y={305} size={15}>
                  {named ? l[i] : i + 1}
                </Text>
              </g>
            ))}
            {gap && (
              <g className="figure-mark" stroke={color(2)} strokeWidth="3">
                {[gap.a, gap.b].map((k) => (
                  <path key={k} d={"M" + x(k - 1) + " " + y(v[k - 1]) + "H" + (x(gap.b - 1) + 26)} strokeDasharray="6 6" />
                ))}
                <path d={"M" + (x(gap.b - 1) + 26) + " " + y(v[gap.a - 1]) + "V" + y(v[gap.b - 1])} />
                {gap.label && (
                  <text x={x(gap.b - 1) + 36} y={(y(v[gap.a - 1]) + y(v[gap.b - 1])) / 2 + 6} fontSize="18" fill={color(2)} stroke="none">
                    {gap.label}
                  </text>
                )}
              </g>
            )}
          </>
        )}
      </Stage>
      {(kind === "pie" || !named) && (
        <div className="legend">
          {v.map((n, i) => (
            <span data-anchor={l[i]} key={i} style={{ color: color(i) }}>
              {kind === "pie"
                ? l[i] +
                  " · " +
                  (r.later?.includes(i) ? "?" : br(short((n * 100) / total)) + "%")
                : i + 1 + " · " + l[i]}
            </span>
          ))}
        </div>
      )}
    </>
  );
}
function Drawing({ r, pointer }) {
  const id = useId().replaceAll(":", ""),
    v = r.values,
    p = range(Math.floor(v.length / 2)).map((i) => [
      150 + v[2 * i] * 3,
      320 - v[2 * i + 1] * 3,
    ]);
  const vertex = corner(v);
  const triangle = r.variant === "polygon" && p.length === 3;
  const mid = p.reduce(
    (a, [x, y]) => [a[0] + x / p.length, a[1] + y / p.length],
    [0, 0],
  );
  function unit(a, b) {
    const len = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1;
    return [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
  }
  function square(i) {
    const v = p[i],
      a = unit(v, p[(i + 1) % 3]),
      b = unit(v, p[(i + 2) % 3]);
    return [a, [a[0] + b[0], a[1] + b[1]], b]
      .map(([x, y]) => [v[0] + x * 15, v[1] + y * 15].join(","))
      .join(" ");
  }
  const Tag = r.variant === "polygon" ? "polygon" : "polyline";
  return (
    <Stage
      h={350}
      title={r.ink}
      view={!r.sides && !r.marks?.length && r.labels.every((s) => s.length <= 3) ? "68 0 464 350" : undefined}
    >
      <defs>
        <marker
          id={id}
          markerWidth="8"
          markerHeight="8"
          refX="6"
          refY="3"
          orient="auto"
        >
          <path d="M0 0L6 3L0 6Z" fill={color(0)} />
        </marker>
      </defs>
      {r.variant === "circle" ? (
        <circle
          cx={p[0][0]}
          cy={p[0][1]}
          r={v[2] * 3}
          fill="#e4f4ff"
          stroke={color(0)}
          strokeWidth="3"
        />
      ) : r.variant === "arrows" ? (
        range(p.length / 2).map((i) => (
          <line
            className="trace"
            pathLength="1"
            markerEnd={"url(#" + id + ")"}
            key={i}
            x1={p[2 * i][0]}
            y1={p[2 * i][1]}
            x2={p[2 * i + 1][0]}
            y2={p[2 * i + 1][1]}
            stroke={color(0)}
            strokeWidth="4"
          />
        ))
      ) : (
        <Tag
          className="trace"
          pathLength="1"
          points={p.map((q) => q.join(",")).join(" ")}
          stroke={color(0)}
          fill={r.variant === "polygon" ? "#e2efff" : "none"}
          strokeLinejoin="round"
          strokeWidth="4"
        />
      )}
      {r.variant === "polygon" && <PolygonMeasure p={p} pointer={pointer} />}
      {r.variant === "polygon" && <PolygonMarks p={p} marks={r.marks} sides={r.sides} />}
      {triangle && vertex >= 0 && (
        <polyline
          points={square(vertex)}
          stroke={color(1)}
          strokeWidth="3"
          fill="none"
        />
      )}
      {r.variant === "polygon" &&
        p.map(([x, y], i) => {
          const [u, v] = p[(i + 1) % p.length],
            active = pointer?.code === "e" + i;
          const [dx, dy] = unit([x, y], [u, v]);
          const sign = -dy * (mid[0] - x) + dx * (mid[1] - y) > 0 ? -1 : 1;
          const label = triangle ? r.labels[(i + 2) % 3]?.toLowerCase() : "";
          return (
            <g key={i} data-edge={i} data-active={active || undefined}>
              {active && (
                <line
                  key={pointer.serial}
                  className="side-trace"
                  x1={x}
                  y1={y}
                  x2={u}
                  y2={v}
                  strokeLinecap="round"
                  stroke="#eb5b18"
                  strokeWidth="8"
                  pathLength="1"
                />
              )}
              {label && /^[a-z]$/.test(label) && !r.sides && !r.marks?.some((m) => m.n === i + 1 && m.type !== "altura" && m.label) && (
                <text
                  textAnchor="middle"
                  x={(u + x) / 2 - dy * sign * 22}
                  y={(v + y) / 2 + dx * sign * 22 + 6}
                  fontSize="22"
                  style={{ fontWeight: active ? 850 : 680 }}
                  fill={active ? "#c6410b" : "#204775"}
                >
                  {label}
                </text>
              )}
            </g>
          );
        })}
      {p.map(([x, y], i) => (
        <g key={i}>
          {pointer?.code === "v" + i && (
            <circle
              cx={x}
              cy={y}
              r={12}
              stroke="#eb5b18"
              strokeWidth="4"
              fill="none"
            />
          )}
          <circle cx={x} cy={y} r={5} fill={color(1)} />
          <Text
            x={x + (x >= 300 ? 15 : -15)}
            y={y + 6}
            anchor={x >= 300 ? "start" : "end"}
            size={18}
          >
            {r.labels[i]}
          </Text>
        </g>
      ))}
    </Stage>
  );
}
function Concept({ r }) {
  const { kind, labels: l, variant } = r;
  // Items come in as the teacher reaches them. Their place is already there, so
  // nothing on the board moves.
  const shown = markOf(r, "mostrar")?.n ?? Infinity,
    focus = markOf(r, "destaque")?.n;
  const state = (i) => (i >= shown ? "waiting" : focus === i + 1 ? "focus-item" : undefined);
  if (kind === "timeline")
    return (
      <ol className="timeline">
        {l.map((s, i) => {
          const [date, ...rest] = s.split("|");
          return (
            <li key={i} className={state(i)}>
              <b>{date}</b>
              {rest.join(" ")}
            </li>
          );
        })}
      </ol>
    );
  if (kind === "flow")
    return (
      <div className="flow">
        {l.map((s, i) => (
          <React.Fragment key={i}>
            {i > 0 && variant !== "group" && <b className={i >= shown ? "waiting" : undefined}>→</b>}
            <span className={state(i)}>{s}</span>
          </React.Fragment>
        ))}
      </div>
    );
  return (
    <div className="mind">
      <b>{l[0]}</b>
      <div>
        {l.slice(1).map((s, i) => (
          <div key={i} className={state(i + 1)} style={{ color: color(i) }}>
            {s}
          </div>
        ))}
      </div>
    </div>
  );
}
function useMotion(ref, draw, paused) {
  const time = useRef(0);
  useEffect(() => {
    let handle,
      last = performance.now();
    function frame(now) {
      time.current += Math.min(0.05, (now - last) / 1000);
      last = now;
      draw(time.current);
      if (!paused) handle = requestAnimationFrame(frame);
    }
    frame(last);
    return () => cancelAnimationFrame(handle);
  }, [paused, draw, ref]);
}
function Experiment({ r, paused }) {
  const ref = useRef(null),
    [u, angle] = r.values,
    g = 9.81;
  const amplitude = angle ?? 12;
  const speed =
    Math.sqrt(g / u) / (1 + ((amplitude * Math.PI) / 180) ** 2 / 16);
  const length = (218 * u) / Math.max(1.5, u);
  const { flight, reach, point } = trajectory(u, angle ?? 45);
  const wave = (t) =>
    range(301)
      .map((i) =>
        [
          i * 1.8 + 30,
          150 +
            Math.min(104, (angle ?? 1) * 78) *
              Math.sin(
                2 * Math.PI * (((r.values[2] ?? 2.5) * i) / 300 - u * t),
              ),
        ].join(","),
      )
      .join(" ");
  useMotion(
    ref,
    (t) => {
      if (!ref.current) return;
      if (r.variant === "wave") ref.current.setAttribute("points", wave(t));
      if (r.variant === "pendulum")
        ref.current.setAttribute(
          "transform",
          "rotate(" + amplitude * Math.cos(t * speed) + " 300 30)",
        );
      if (r.variant === "projectile")
        ref.current.setAttribute(
          "transform",
          "translate(" + point((t % flight) / flight).join(" ") + ")",
        );
    },
    paused,
  );
  return (
    <Stage title={r.ink}>
      {r.variant === "wave" ? (
        <>
          <path d="M30 150H570" stroke="#abc" />
          <polyline
            ref={ref}
            points={wave(0)}
            fill="none"
            stroke={color(0)}
            strokeWidth="4"
          />
          <Text x={300} y={285}>
            {br(u)} Hz
          </Text>
        </>
      ) : r.variant === "pendulum" ? (
        <>
          <path stroke="#adc0d6" strokeDasharray="5 6" d="M300 30V254" />
          <path d="M215 30H385" stroke="#345" strokeWidth="6" />
          <g ref={ref} transform={"rotate(" + amplitude + " 300 30)"}>
            <path
              d={"M300 30V" + (30 + length)}
              stroke="#315378"
              strokeWidth="3"
            />
            <circle
              cx={300}
              cy={30 + length}
              r={Math.min(18, Math.max(5, length * 0.13))}
              fill={color(0)}
            />
          </g>
          <Text x={300} y={309}>
            L = {br(u)} m · T ≈ {br(short((2 * Math.PI) / speed))} s
          </Text>
        </>
      ) : (
        <>
          <path d="M52 264H550" stroke="#9bb" />
          <polyline
            points={range(101)
              .map((i) => point(i / 100).join(","))
              .join(" ")}
            stroke="#769ac0"
            strokeWidth="2"
            strokeDasharray="5 5"
            fill="none"
          />
          <circle
            ref={ref}
            transform={"translate(" + point(0).join(" ") + ")"}
            r={11}
            fill={color(2)}
          />
          <Text x={300} y={304}>
            {br(u)} m/s · {br(angle)}° · alcance ≈ {br(short(reach))} m
          </Text>
        </>
      )}
    </Stage>
  );
}
function Solid({ r, paused }) {
  const root = useRef(null),
    view = useRef(null);
  useEffect(() => {
    const scene = new T.Scene(),
      cam = new T.PerspectiveCamera(32, 1.65, 0.1, 50),
      renderer = new SVGRenderer();
    renderer.setSize(530, 320);
    cam.position.set(2, 2, 5.7);
    cam.lookAt(0, 0, 0);
    const geometry = {
      cube: () => new T.BoxGeometry(1.7, 1.7, 1.7),
      sphere: () => new T.SphereGeometry(1.24, 20, 12),
      cone: () => new T.ConeGeometry(1.15, 2.25, 28),
      cylinder: () => new T.CylinderGeometry(1, 1, 2, 26),
      pyramid: () => new T.ConeGeometry(1.38, 2, 4),
      tetrahedron: () => new T.TetrahedronGeometry(1.45),
      prism: () => new T.CylinderGeometry(1.15, 1.15, 2, 3),
    }[r.variant]();
    const mesh = new T.Mesh(
      geometry,
      new T.MeshLambertMaterial({ color: 0x4698ec, flatShading: true }),
    );
    const edge = new T.LineSegments(
      new T.EdgesGeometry(geometry, 25),
      new T.LineBasicMaterial({ color: 0x123765, linewidth: 2 }),
    );
    mesh.add(edge);
    const light = new T.DirectionalLight(0xffffff, 2);
    light.position.set(-2, 4, 3);
    scene.add(mesh, light, new T.AmbientLight(0xffffff, 1.1));
    root.current.replaceChildren(renderer.domElement);
    view.current = (t) => {
      mesh.rotation.y = 0.38 * t;
      renderer.render(scene, cam);
      renderer.domElement.style.backgroundColor = "transparent";
    };
    return () => {
      view.current = null;
      geometry.dispose();
      mesh.material.dispose();
      edge.geometry.dispose();
      edge.material.dispose();
      renderer.domElement.remove();
    };
  }, [r.variant]);
  useMotion(root, (t) => view.current?.(t), paused);
  return <div className="solid" ref={root} />;
}
function Media({ r }) {
  const [bad, set] = useState(false),
    m = r.media;
  if (!m || bad)
    return r.labels.length > 1 ? (
      <div className="flow">
        {r.labels.slice(1).map((l, i) => (
          <span key={i}>{l}</span>
        ))}
      </div>
    ) : (
      <small>{r.speech}</small>
    );
  return (
    <figure>
      <img
        src={m.src}
        alt={r.ink}
        referrerPolicy="no-referrer"
        onError={() => {
          window.dispatchEvent(new Event("aula-media-error"));
          set(true);
        }}
      />
      <figcaption>
        {m.author}
        {m.url && (
          <>
            {" "}
            ·{" "}
            <a target="_blank" rel="noopener noreferrer" href={m.url}>
              Wikimedia Commons · {m.license}
            </a>
          </>
        )}
      </figcaption>
    </figure>
  );
}
export function Visual({ row: r, paused, pointer }) {
  switch (r.kind) {
    case "table":
      return (
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {r.labels.map((s, i) => (
                  <th key={i}>{s}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {/* What is still to be told leaves no empty lines waiting for it. */}
              {r.variant.split(";").slice(0, markOf(r, "mostrar")?.n || undefined).map((s, i) => (
                <tr key={i}>
                  {s.split("|").map((x, j) => {
                    const m = markOf(r, "destaque");
                    return (
                      <td key={j} className={m && m.a === i + 1 && (!m.b || m.b === j + 1) ? "focus-item" : undefined}>
                        {x}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    case "graph":
      return r.framed ? <Plane r={r} /> : <Plot r={r} />;
    case "parts":
      return <Parts r={r} />;
    case "pieces":
      return <Pieces r={r} />;
    case "axis":
      return <NumberLine r={r} />;
    case "bars":
    case "line":
    case "pie":
      return <Chart r={r} />;
    case "geometry":
    case "vector":
      if (r.variant === "circle") return <Measures r={r} pointer={pointer} />;
      return <Drawing r={r} pointer={pointer} />;
    case "flow":
    case "mind":
    case "timeline":
      return <Concept r={r} />;
    case "simulation":
      return <Experiment r={r} paused={paused} />;
    case "solid":
      if (sectionView(r))
        return <Measures r={r} pointer={pointer} paused={paused} />;
      if (
        ["sphere", "cone", "cylinder"].includes(r.variant) ||
        (pointer?.code?.startsWith("measure:") &&
          pointer.code !== "measure:volume")
      )
        return <Measures r={r} pointer={pointer} />;
      return <Solid r={r} paused={paused} />;
    case "illustration":
    case "photo":
      return <Media r={r} />;
  }
}
