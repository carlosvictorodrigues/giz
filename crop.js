// The question cut out of the page, with its figure and what continues in
// another column, one under the other.
export function regions(boxes, margin = 22) {
  const list = boxes.map(([x, y, r, b]) => [
    Math.max(0, x - margin),
    Math.max(0, y - margin),
    Math.min(1000, r + margin),
    Math.min(1000, b + margin),
  ]);
  // Pieces that overlap are one piece.
  const out = [];
  for (const box of list.sort((a, b) => a[1] - b[1])) {
    const near = out.find((o) => box[0] < o[2] && box[2] > o[0] && box[1] < o[3] && box[3] > o[1]);
    if (near)
      near.splice(0, 4, Math.min(near[0], box[0]), Math.min(near[1], box[1]), Math.max(near[2], box[2]), Math.max(near[3], box[3]));
    else out.push([...box]);
  }
  return out;
}
export async function cropped(source, boxes) {
  const img = new Image();
  await new Promise((ok, no) => {
    img.onload = ok;
    img.onerror = no;
    img.src = source;
  });
  const parts = regions(boxes).map(([x, y, r, b]) => ({
    x: (x * img.width) / 1000,
    y: (y * img.height) / 1000,
    w: ((r - x) * img.width) / 1000,
    h: ((b - y) * img.height) / 1000,
  }));
  const gap = 14,
    width = Math.max(...parts.map((p) => p.w)),
    height = parts.reduce((s, p) => s + p.h + gap, -gap);
  // Small print grows, so that it can be read.
  const scale = Math.min(2, Math.max(1, 900 / width));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  let y = 0;
  for (const p of parts) {
    ctx.drawImage(img, p.x, p.y, p.w, p.h, 0, y * scale, p.w * scale, p.h * scale);
    y += p.h + gap;
  }
  const value = canvas.toDataURL("image/jpeg", 0.9);
  if (value.length > 3650000) throw Error("size");
  return value;
}
