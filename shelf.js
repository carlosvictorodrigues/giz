// The boards of the lessons that were given. They stay in this browser: opened
// again they can be read, printed, and gone on with from where they stopped.
import { createStore, del, entries, get, set } from "idb-keyval";
import { packed, unpacked } from "./packing.js";
const store = createStore("aulas-guardadas", "lousas");
const most = 40;
export async function keepLesson(board) {
  const data = packed(board);
  if (!data) return null;
  await set(data.id, data, store);
  return data.id;
}
export async function lessons() {
  // One that cannot be read does not hide the others.
  const all = (await entries(store)).filter(([, x]) => x?.rows?.length > 0 && x.em > 0).map(([id, x]) => ({ id, titulo: String(x.titulo || "Aula"), em: x.em })).sort((a, b) => b.em - a.em);
  // The oldest give their place.
  for (const x of all.slice(most)) await del(x.id, store);
  return all.slice(0, most);
}
export const openLesson = async (id) => unpacked(await get(id, store));
export const dropLesson = (id) => del(id, store);
