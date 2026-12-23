// "Corte o círculo em fatias e alterne as pontas", and the board had a circle.
// The figures that come apart and are put together in another way were the ones
// that the voice asked to see and nobody could draw. Each form here is the same
// pieces in two places, so that the area is seen not to change. Who plans the
// lesson says the form, what is written on its sides and when it moves. Where
// each piece goes is worked out here.
import { legs, length } from "./sides.js";

export const forms = {
  circulo_em_fatias: { texts: 2, marks: ["cortar", "pintar", "arrumar"] },
  paralelogramo: { texts: 2, marks: ["cortar", "arrumar"] },
  triangulo_dobrado: { texts: 2, marks: ["arrumar"] },
  trapezio_dobrado: { texts: 3, marks: ["arrumar"] },
  quatro_triangulos: { texts: 3, marks: ["arrumar"] },
  quadrados_nos_lados: { texts: 3, marks: ["mostrar"] },
};
const br = (n) => String(Number(n.toPrecision(6))).replace(".", ",");
export function pieces(form, texts) {
  const known = forms[form];
  if (!known || texts.length !== known.texts) return null;
  const labels = texts.map((t) => String(t || "").trim()),
    all = labels.map(length);
  if (new Set(all.filter(Boolean).map((q) => q.unit)).size > 1) return null;
  const n = all.map((q) => q?.value);
  let values = [];
  if (["quatro_triangulos", "quadrados_nos_lados"].includes(form)) {
    values = legs(labels);
    if (!values) return null;
  } else if (form === "trapezio_dobrado") {
    if (n[0] && n[1] && n[0] <= n[1]) return null;
    values = n.every(Boolean) ? n : [6, 3.6, 3];
  } else if (form !== "circulo_em_fatias") values = n.every(Boolean) ? n : [5, 3];
  return { kind: "pieces", variant: form, labels, values };
}
export function pieceMark(spec, type, n) {
  if (!forms[spec.variant]?.marks.includes(type)) return null;
  if (type === "arrumar" || (type === "cortar" && spec.variant !== "circulo_em_fatias")) return { type, a: 0, b: 0, n: 0 };
  const [lo, hi] = type === "mostrar" ? [1, 3] : type === "cortar" ? [2, 24] : [1, 24];
  return n >= lo && n <= hi ? { type, a: 0, b: 0, n } : null;
}
// What the square of a side is called: its value once the lesson said it, and
// before that only the side with the little two.
export function squared(text, sure) {
  const q = length(text);
  if (!q) return /^[a-zA-Z]$/.test(text) ? text + "²" : "";
  return sure(q.value ** 2) ? br(q.value ** 2) + (q.unit ? " " + q.unit + "²" : "") : br(q.value) + "²";
}
const what = {
  circulo_em_fatias: ([base, height]) => `círculo que se corta em fatias iguais e se arruma numa faixa${base ? `; escrito na base da faixa: “${base}”` : ""}${height ? `; escrito no raio e na altura da faixa: “${height}”` : ""}`,
  paralelogramo: ([base, height]) => `paralelogramo de base “${base}” e altura “${height}”`,
  triangulo_dobrado: ([base, height]) => `triângulo de base “${base}” e altura “${height}”`,
  trapezio_dobrado: ([big, small, height]) => `trapézio de base maior “${big}”, base menor “${small}” e altura “${height}”`,
  quatro_triangulos: ([a, b, c]) => `quadrado com quatro triângulos retângulos iguais, de catetos “${a}” e “${b}” e hipotenusa “${c}”; as sobras são o quadrado de “${a}” e o quadrado de “${b}”`,
  quadrados_nos_lados: ([a, b, c]) => `triângulo retângulo com um quadrado desenhado sobre cada lado: catetos “${a}” e “${b}”, hipotenusa “${c}”`,
};
const moved = {
  circulo_em_fatias: "as fatias foram postas lado a lado, pontas para cima e para baixo: a faixa tem de base metade do contorno e de altura o raio",
  paralelogramo: "o triângulo cortado de uma ponta foi para a outra: ficou um retângulo de mesma base e mesma altura",
  triangulo_dobrado: "uma cópia girada se juntou ao triângulo: os dois formam um paralelogramo de mesma base e mesma altura",
  trapezio_dobrado: "uma cópia girada se juntou ao trapézio: os dois formam um paralelogramo de base igual à soma das duas bases",
  quatro_triangulos: "os quatro triângulos foram para os cantos do mesmo quadrado: a sobra agora é só o quadrado da hipotenusa",
};
// An odd number of slices, or two of them, makes no strip, and the circle stays
// as it was cut. What is drawn and what is told of it come from the same place.
const cutIn = (marks) => marks?.findLast((m) => m.type === "cortar")?.n || 0;
const settles = (spec, marks) => {
  const n = cutIn(marks);
  return !!marks?.some((m) => m.type === "arrumar") && (spec.variant !== "circulo_em_fatias" || !n || (n >= 4 && n % 2 === 0));
};
export const describe = (spec) => what[spec.variant](spec.labels);
export const describeMark = (spec, m, marks = [m]) =>
  m.type === "arrumar" ? (settles(spec, marks) ? moved[spec.variant] + (spec.variant === "circulo_em_fatias" && !cutIn(marks) ? ", com 12 fatias" : "") : "as fatias continuam no círculo")
  : m.type === "pintar" ? `${m.n} fatias pintadas`
  : m.type === "mostrar" ? `aparecem os quadrados sobre ${["o primeiro cateto", "os dois catetos", "os três lados"][m.n - 1]}`
  : spec.variant === "circulo_em_fatias" ? `cortado em ${m.n} fatias iguais`
  : "corte marcado pela altura";

export const wide = 680, tall = 400;
const path = (points) => "M" + points.map((p) => p.map((n) => Number(n.toFixed(2))).join(" ")).join("L") + "Z";
const fit = (w, h, W, H) => Math.min(W / w, H / h);
const line = (x1, y1, x2, y2, kind = "guide") => ({ x1, y1, x2, y2, kind });
const text = (t, x, y, anchor = "middle", kind = "") => ({ t, x, y, anchor, kind });
// Pieces, lines and texts of the figure as its marks have it now. Each piece is
// drawn around its own zero, and has a place and a turn.
export function scene(r) {
  const mark = (type) => r.marks?.findLast((m) => m.type === type),
    done = settles(r, r.marks),
    [A = "", B = "", C = ""] = r.labels;
  return {
    circulo_em_fatias() {
      const R = 122, y = tall / 2, x = wide / 2, asked = mark("cortar")?.n || 0;
      const n = asked || 12,
        half = Math.PI / n, [s, c] = [R * Math.sin(half), R * Math.cos(half)];
      const d = `M0 0L${(-s).toFixed(2)} ${c.toFixed(2)}A${R} ${R} 0 0 0 ${s.toFixed(2)} ${c.toFixed(2)}Z`;
      const lower = Math.ceil(n / 2), left = x - (n / 2 + 0.5) * s, painted = mark("pintar")?.n || 0;
      const list = Array.from({ length: n }, (_, i) => {
        const up = i >= lower, k = up ? i - lower : i,
          turn = up ? 90 + ((k + 0.5) * 360) / n + (n % 2 ? 180 / n : 0) : 90 + (n % 2 ? 180 / n : 0) - ((k + 0.5) * 360) / n;
        const place = done ? { x: left + s + (up ? s : 0) + k * 2 * s, y: up ? y + c / 2 : y - c / 2, turn: up ? 180 : 0 } : { x, y, turn };
        // From the top, as a clock is read.
        const hour = (((180 + turn) % 360) + 360) % 360;
        return { id: "f" + i, d, tone: up ? 1 : 0, ...place, hour, wait: k * 45 };
      });
      const first = [...list].sort((a, b) => a.hour - b.hour).slice(0, painted);
      for (const p of first) p.hot = true;
      const right = left + (n + 1) * s, low = y - c / 2 + R + 16;
      return {
        cut: done || asked > 0,
        pieces: list,
        lines: done ? [line(left, low, right - s, low, "size"), line(left - 16, y - c / 2, left - 16, y + c / 2, "size")] : B ? [line(x, y, x + R, y, "size")] : [],
        texts: done ? [text(A, (left + right - s) / 2, low + 28), text(B, left - 28, y + 7, "end")] : [text(B, x + R / 2, y - 10)],
      };
    },
    paralelogramo() {
      const [b0, h0] = r.values, s0 = Math.min(0.5 * h0, 0.42 * b0), k = fit(b0 + s0, h0, 430, 230),
        [b, h, s] = [b0 * k, h0 * k, s0 * k], x = (wide - b - s) / 2, y = (tall - h) / 2 - 10, from = done ? s : 0;
      return {
        cut: done || !!mark("cortar"),
        pieces: [
          { id: "resto", d: path([[s, h], [b, h], [b + s, 0], [s, 0]]), tone: 0, x, y, turn: 0 },
          { id: "ponta", d: path([[0, h], [s, h], [s, 0]]), tone: 1, x: x + (done ? b : 0), y, turn: 0 },
        ],
        lines: [line(x + s, y, x + s, y + h, "guide"), line(x + from, y + h + 16, x + from + b, y + h + 16, "size")],
        texts: [text(A, x + from + b / 2, y + h + 44), text(B, x + s + 12, y + h / 2 + 7, "start")],
      };
    },
    triangulo_dobrado() {
      const [b0, h0] = r.values, p0 = 0.36 * b0, k = fit(b0 + p0, h0, 430, 230),
        [b, h, p] = [b0 * k, h0 * k, p0 * k], x = (wide - (done ? b + p : b)) / 2, y = (tall - h) / 2 - 10,
        [mx, my] = [(b + p) / 2, h / 2], d = path([[-mx, h - my], [b - mx, h - my], [p - mx, -my]]);
      return {
        cut: true,
        pieces: [{ id: "copia", d, tone: 1, x: x + mx, y: y + my, turn: done ? 180 : 0, away: !done }, { id: "figura", d, tone: 0, x: x + mx, y: y + my, turn: 0 }],
        lines: [line(x + p, y, x + p, y + h), line(x, y + h + 16, x + b, y + h + 16, "size")],
        texts: [text(A, x + b / 2, y + h + 44), text(B, x + p + 12, y + h * 0.66, "start")],
      };
    },
    trapezio_dobrado() {
      const [g0, t0, h0] = r.values, o0 = (g0 - t0) / 2, k = fit(g0 + t0 + o0, h0, 520, 210),
        [g, t, h, o] = [g0, t0, h0, o0].map((n) => n * k), x = (wide - (done ? g + t + o : g)) / 2, y = (tall - h) / 2,
        [mx, my] = [(g + o + t) / 2, h / 2], d = path([[-mx, h - my], [g - mx, h - my], [o + t - mx, -my], [o - mx, -my]]);
      return {
        cut: true,
        pieces: [{ id: "copia", d, tone: 1, x: x + mx, y: y + my, turn: done ? 180 : 0, away: !done }, { id: "figura", d, tone: 0, x: x + mx, y: y + my, turn: 0 }],
        lines: [line(x + o, y, x + o, y + h)],
        texts: [text(A, x + g / 2, y + h + 32), text(B, x + o + t / 2, y - 14), text(C, x + o + 12, y + h / 2 + 7, "start"), ...(done ? [text(B, x + g + t / 2, y + h + 32), text(A, x + o + t + g / 2, y - 14)] : [])],
      };
    },
    quatro_triangulos() {
      const [a0, b0] = r.values, k = 300 / (a0 + b0), [a, b] = [a0 * k, b0 * k], S = a + b, x = (wide - S) / 2, y = (tall - S) / 2 + 8,
        d = path([[0, 0], [a, 0], [0, b]]), [sa, sb, sc] = r.areas || [];
      const at = done ? [[0, 0, 0], [S, 0, 90], [S, S, 180], [0, S, 270]] : [[0, a, 0], [S, 0, 90], [a, S, 180], [a, a, 270]];
      return {
        cut: true,
        outline: path([[x, y], [x + S, y], [x + S, y + S], [x, y + S]]),
        pieces: at.map(([px, py, turn], i) => ({ id: "t" + i, d, tone: i % 2, x: x + px, y: y + py, turn, wait: i * 160 })),
        lines: [],
        texts: done
          ? [text(sc, x + S / 2, y + S / 2 + 9, "middle", "big"), text(A, x + a / 2, y - 12), text(B, x + a + b / 2, y - 12), text(C, x + a / 2 + (14 * b) / Math.hypot(a, b), y + b / 2 + (14 * a) / Math.hypot(a, b) + 7, "start")]
          : [text(sa, x + a / 2, y + a / 2 + 9, "middle", "big"), text(sb, x + a + b / 2, y + a + b / 2 + 9, "middle", "big"), text(A, x + a / 2, y - 12), text(B, x + S + 12, y + a + b / 2 + 7, "start")],
      };
    },
    quadrados_nos_lados() {
      const [a0, b0] = r.values, k = fit(a0 + 2 * b0, 2 * a0 + b0, 470, 330), [a, b] = [a0 * k, b0 * k], c = Math.hypot(a, b),
        x = (wide - a - 2 * b) / 2 + b, y = (tall - 2 * a - b) / 2 + a + b, n = mark("mostrar")?.n || 0, [sa, sb, sc] = r.areas || [];
      const box = (side) => path([[0, 0], [side, 0], [side, -side], [0, -side]]);
      // Small whole numbers can be counted.
      const units = [A, B, C].map((t, i) => { const q = length(t), v = q?.value; return v && Number.isInteger(v) && v <= 12 && n > i ? v : 0; });
      const grid = (side, u) => (u ? Array.from({ length: u - 1 }, (_, i) => ((i + 1) * side) / u).map((v) => `M${v.toFixed(2)} 0V${(-side).toFixed(2)}M0 ${(-v).toFixed(2)}H${side.toFixed(2)}`).join("") : "");
      const tilt = (Math.atan2(b, a) * 180) / Math.PI;
      return {
        cut: true,
        pieces: [
          { id: "q1", d: box(a), grid: grid(a, units[0]), tone: 0, x: x + a, y, turn: 180, away: n < 1 },
          { id: "q2", d: box(b), grid: grid(b, units[1]), tone: 1, x, y, turn: -90, away: n < 2 },
          { id: "q3", d: box(c), grid: grid(c, units[2]), tone: 2, x, y: y - b, turn: tilt, away: n < 3 },
          { id: "triangulo", d: path([[0, 0], [a, 0], [0, -b]]), tone: 3, x, y, turn: 0 },
        ],
        lines: [],
        texts: [
          text(A, x + a / 2, n < 1 ? y + 26 : y + a + 26), text(B, n < 2 ? x - 12 : x - b - 12, y - b / 2 + 7, "end"),
          n < 3 ? text(C, x + a / 2 + 12, y - b / 2 - 10, "start") : text(C, x + a / 2 + b + 12, y - b / 2 - a, "start"),
          ...(n >= 1 ? [text(sa, x + a / 2, y + a / 2 + 9, "middle", "big")] : []), ...(n >= 2 ? [text(sb, x - b / 2, y - b / 2 + 9, "middle", "big")] : []),
          ...(n >= 3 ? [text(sc, x + (a + b) / 2, y - (a + b) / 2 + 9, "middle", "big")] : []),
        ],
      };
    },
  }[r.variant]();
}
