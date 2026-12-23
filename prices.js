// What OpenAI charges, in US$, at the standard rate. Read on the date below at
// https://developers.openai.com/api/docs/pricing. The API tells how much was
// used and never how much it costs, so the sum is made here.
export const checked = "2026-12-22";
// A million tokens: read, read from the cache, written to the cache, answered.
const text = {
  "gpt-6.3-astra": [8, 0.4, 10, 40],
  "gpt-6.2-astra": [8, 0.4, 10, 40],
  "gpt-6-astra": [10, 1, 12.5, 50],
  "gpt-6.2-sol": [2, 0.1, 2.5, 10],
  "gpt-6.1-sol": [2, 0.1, 2.5, 10],
  "gpt-6-sol": [2, 0.2, 2.5, 10],
  "gpt-6.1-terra": [1, 0.05, 1.25, 5],
  "gpt-6-luna": [0.1, 0.01, 0.125, 0.5],
  "gpt-5.6-sol": [5, 0.5, 6.25, 30],
  "gpt-5.6-terra": [2, 0.2, 2.5, 12],
  "gpt-5.6-luna": [0.2, 0.02, 0.25, 1.2],
  "gpt-5.5": [5, 0.5, 5, 30],
  "gpt-5.4": [2.5, 0.25, 2.5, 15],
  "gpt-5.4-mini": [0.75, 0.075, 0.75, 4.5],
  "gpt-5.4-nano": [0.2, 0.02, 0.2, 1.25],
  "gpt-5.2": [1.75, 0.175, 1.75, 14],
  "gpt-5.1": [1.25, 0.125, 1.25, 10],
};
// The same for all of these: words read, a picture read, a picture made.
const pictures = ["gpt-image-2.6-sunburst", "gpt-image-2.6-flare", "gpt-image-2.5-sunburst", "gpt-image-2.5-flare", "gpt-image-2"],
  picture = { words: 5, image: 8, made: 30 };
// A minute of conversation, and what the camera adds while it is on.
const voices = { "gpt-live-1.2": [0.05, 0.02], "gpt-live-1.1": [0.05, 0], "gpt-live-1": [0.05, 0] };
const search = 10 / 1000;
const million = 1e6;
// "gpt-6-luna-2026-10-02" costs what "gpt-6-luna" does.
const named = (table, model) => Object.keys(table).find((k) => model === k || (model?.startsWith(k + "-") && /^\d{4}/.test(model.slice(k.length + 1))));

export function voiceRate(model) {
  const [minute, video] = voices[named(voices, model)] || [];
  return minute === undefined ? null : { minuto: minute, video };
}
// { usd, kind } of one answer, or null when nobody here knows the price.
export function costOf(endpoint, model, usage, output = []) {
  if (endpoint === "moderations") return { usd: 0, kind: "texto" };
  const read = usage?.input_tokens || 0,
    made = usage?.output_tokens || 0,
    parts = usage?.input_tokens_details || {};
  if (endpoint === "images/generations") {
    if (!pictures.some((k) => named({ [k]: 1 }, model))) return null;
    const image = parts.image_tokens || 0;
    return { usd: ((read - image) * picture.words + image * picture.image + made * picture.made) / million, kind: "imagens" };
  }
  const price = text[named(text, model)];
  if (!price) return null;
  const [entry, cached, write, answer] = price,
    old = Math.min(read, parts.cached_tokens || 0),
    kept = Math.min(read - old, parts.cache_write_tokens || 0);
  // A decision is paid by what it reads. Its answer is not charged.
  const spoken = endpoint === "decisions" ? 0 : made * answer;
  const looked = Array.isArray(output) ? output.filter((x) => x?.type === "web_search_call").length : 0;
  return { usd: ((read - old - kept) * entry + old * cached + kept * write + spoken) / million + looked * search, kind: "texto" };
}
// A request that was given up is paid for what it had read and written, and
// nobody says how much. About four letters make a token. A photo goes as a long
// run of letters and is not paid by them, and an image that was being drawn
// counts as one of the size that the lessons ask for.
const photo = /"data:image\/[^"]*"/g, seen = 1200, drawn = 363;
export function guessed(endpoint, model, sent, received = 0) {
  const text = String(sent), photos = text.match(photo) || [];
  const read = Math.round((text.length - photos.reduce((n, p) => n + p.length, 0)) / 4) + photos.length * seen;
  return costOf(endpoint, model, { input_tokens: read, output_tokens: endpoint === "images/generations" ? drawn : Math.round(received / 4) });
}
