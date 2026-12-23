import { createStore, entries, set, del } from "idb-keyval";
const store = createStore("materiais-aula", "paginas");
async function crypt() {
  let name = sessionStorage.getItem("aula");
  if (!name) {
    name = crypto.randomUUID();
    sessionStorage.setItem("aula", name);
  }
  let raw = sessionStorage.getItem("chave");
  if (!raw) {
    raw = JSON.stringify(
      Array.from(crypto.getRandomValues(new Uint8Array(32))),
    );
    sessionStorage.setItem("chave", raw);
  }
  const key = await crypto.subtle.importKey(
    "raw",
    new Uint8Array(JSON.parse(raw)),
    "AES-GCM",
    false,
    ["encrypt", "decrypt"],
  );
  return { name, key };
}
export async function readLocal() {
  const { name, key } = await crypt();
  const pages = [];
  for (const [id, x] of await entries(store)) {
    if (x.until < Date.now()) {
      await del(id, store);
      continue;
    }
    if (!id.startsWith(name)) continue;
    const raw = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: x.iv },
      key,
      x.bytes,
    );
    pages.push(JSON.parse(new TextDecoder().decode(raw)));
  }
  return pages.sort((a, b) => a.order - b.order);
}
export async function saveLocal(page) {
  const { name, key } = await crypt(),
    iv = crypto.getRandomValues(new Uint8Array(12));
  const bytes = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    key,
    new TextEncoder().encode(JSON.stringify(page)),
  );
  await set(name + page.id, { iv, bytes, until: Date.now() + 7200000 }, store);
}
export async function dropLocal(page) {
  await del((await crypt()).name + page.id, store);
}
export async function clearLocal() {
  const name = sessionStorage.getItem("aula");
  sessionStorage.removeItem("aula");
  sessionStorage.removeItem("chave");
  if (name)
    for (const [id] of await entries(store))
      if (id.startsWith(name)) await del(id, store);
}
export async function jpeg(file) {
  if (file.size > 25000000) throw Error();
  const img = file instanceof Blob ? await createImageBitmap(file) : file;
  const w = img.videoWidth || img.width,
    h = img.videoHeight || img.height;
  if (!w || !h || w * h > 80000000) throw Error();
  const ratio = Math.min(1, 2100 / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = w * ratio;
  c.height = h * ratio;
  const ctx = c.getContext("2d");
  ctx.fillStyle = "white";
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  img.close?.();
  for (const quality of [0.89, 0.72, 0.56]) {
    const value = c.toDataURL("image/jpeg", quality);
    if (value.length < 3650000) return value;
  }
  throw Error("size");
}
