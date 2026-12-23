import { arithmetic } from "./arithmetic.js";

// These trials disprove universal claims. They never prove a formula correct
// and are not a veto on a premise, a conditional equation or a student guess.
// Keep expressions small, free of named identifiers and free of model code.
function normalize(raw) {
  return raw
    .replace(/\\(?:cdot|times)|×|·/g, "*")
    .replace(/\\div|÷/g, "/")
    .replace(/−/g, "-")
    .replace(/\\(?:left|right|,|;|quad)\b/g, "")
    .replace(/\^\{(\d+)\}/g, "^$1")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(
      /\\(sin|cos)(\^\d)?\s*(?:\(([a-z])\)|([a-z]))/g,
      (_, fn, power, a, b) =>
        "(" + fn[0].toUpperCase() + (a || b) + (power || "") + ")",
    )
    .replace(/\\leq?|<=/g, "≤")
    .replace(/\\geq?|>=/g, "≥")
    .replace(/\s+/g, "");
}
function sample(expr, values) {
  const plugged = expr.replace(/([SC]?)([a-z])/g, (_, fn, k) => {
    const n = values[k];
    return (
      "(" + (fn === "S" ? Math.sin(n) : fn === "C" ? Math.cos(n) : n) + ")"
    );
  });
  const result = arithmetic(plugged);
  if (!result || result.domain || result.units || result.rounded) return null;
  if (
    !result.ok &&
    expr.includes("=") &&
    /[SC]/.test(expr) &&
    Math.abs(result.left - result.right) < 1e-12
  )
    return null;
  return result;
}
export function counterexample(raw) {
  if (typeof raw !== "string" || raw.length > 155) return null;
  const parts = raw
    .split(/\\(?:Rightarrow|Leftrightarrow|implies|iff)|[⇒⇔]/)
    .map(normalize);
  if (
    parts.length > 2 ||
    parts.some(
      (s) =>
        !/^[a-zSC\d,.^()+*/-]+[=<>≤≥][a-zSC\d,.^()+*/-]+$/.test(s) ||
        /[a-z]{2,}|\d[eE][-+]?\d/.test(s),
    )
  )
    return null;
  const names = [...new Set(parts.join("").match(/[a-z]/g))];
  if (!names.length || names.length > 3) return null;
  if (
    parts.length === 1 &&
    (!parts[0].includes("=") || !/[-+*/^]/.test(parts[0]))
  )
    return null;
  let reverse = null;
  for (const n of [1, 2, 3, 0, -1, -2]) {
    const values = Object.fromEntries(
      names.map((letter, i) => [letter, n + i]),
    );
    const [a, b] = parts.map((s) => sample(s, values));
    if (!a) continue;
    if (parts.length === 1) {
      if (!a.ok)
        return {
          claim: "identidade universal",
          values,
          left: a.left,
          right: a.right,
        };
    } else if (b) {
      if (a.ok && !b.ok) return { claim: "implicação direta", values };
      if (!a.ok && b.ok) reverse = { claim: "somente a recíproca", values };
    }
  }
  return reverse;
}
export function symbolicNotes(plan) {
  if (!plan) return [];
  const notes = [];
  for (const [i, step] of [plan, ...(plan.sequence || [])].entries()) {
    for (const row of step.rows) {
      if (row.role === "setup") continue;
      for (const s of [row.ink, ...(row.actions || []).map((a) => a.text)]) {
        const result = counterexample(s);
        if (result) notes.push({ step: i + 1, expression: s, ...result });
        if (notes.length >= 4) return notes;
      }
    }
  }
  return notes;
}
