import React, { useEffect, useRef, useState } from "react";
import { cropped } from "./crop.js";
import { labelOf, taskOf } from "./task.js";

// The piece of the photo that has the question.
function Piece({ page, task }) {
  const [src, set] = useState("");
  useEffect(() => {
    let live = true;
    const show = (x) => live && set(x);
    if (task.recortes?.length) cropped(page.image, task.recortes).then(show, () => show(page.image));
    else show(page.image);
    return () => {
      live = false;
    };
  }, [page, task.id]);
  return src ? <img className="task-piece" src={src} alt={"Enunciado: " + task.enunciado} /> : null;
}
const where = (t) => "Foto " + t.foto + (t.pagina ? ", pág. " + t.pagina : "");

// Always in sight: which question the teacher is in, and the way to another.
export function TaskBar({ book: b, rows, running }) {
  const [open, setOpen] = useState(""),
    root = useRef(null);
  const all = b.questions?.() || [];
  const task = b.task;
  useEffect(() => setOpen(""), [task?.id]);
  useEffect(() => {
    if (!open) return;
    const away = (e) => !root.current?.contains(e.target) && setOpen("");
    const key = (e) => e.key === "Escape" && (e.stopPropagation(), setOpen(""));
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key, true);
    };
  }, [open]);
  if (!task && !all.length) return null;
  const at = task ? all.findIndex((q) => q.foto === task.foto && q.index === task.index) : -1;
  const go = (q) => {
    setOpen("");
    b.choose(q.foto, q.index);
  };
  // A letter is done when its result is on the board.
  const done = new Set(rows.filter((r) => r.tarefa?.id === task?.id && r.role === "result").map((r) => r.tarefa.parte || ""));
  return (
    <div className="task-bar" ref={root} aria-label="Questão atual">
      {task ? (
        <>
          <button className="task-name" aria-expanded={open === "text"} title="Ver o enunciado" onClick={() => setOpen(open === "text" ? "" : "text")}>
            <b>{task.rotulo}</b>
            <span>{where(task)}</span>
          </button>
          {task.partes.map((p) => (
            <button
              key={p}
              className={"task-part" + (p === task.parte ? " now" : done.has(p) ? " done" : "")}
              aria-current={p === task.parte || undefined}
              aria-label={"Letra " + p + (done.has(p) ? ", resolvida" : "")}
              onClick={() => b.choose(task.foto, task.index, p)}
            >
              {p}
            </button>
          ))}
          {all.length > 1 && (
            <>
              <button aria-label="Questão anterior" disabled={at < 1} onClick={() => go(all[at - 1])}>
                ‹
              </button>
              <button aria-label="Próxima questão" disabled={at < 0 || at >= all.length - 1} onClick={() => go(all[at + 1])}>
                ›
              </button>
            </>
          )}
        </>
      ) : null}
      {(all.length > 1 || !task) && (
        <button aria-expanded={open === "list"} onClick={() => setOpen(open === "list" ? "" : "list")}>
          {task ? "Trocar" : "Escolher questão"}
        </button>
      )}
      {open === "text" && task && (
        <div className="task-sheet">
          <Piece page={b.pages[task.foto - 1]} task={task} />
        </div>
      )}
      {open === "list" && (
        <div className="task-sheet task-list" role="listbox" aria-label="Questões do material">
          {all.map((q) => (
            <button key={q.foto + "." + q.index} role="option" aria-selected={q === all[at]} onClick={() => go(q)}>
              <b>{q.numero ? "Questão " + q.numero : "Exercício"}</b>
              <span>
                {b.pages.length > 1 ? "Foto " + q.foto + " · " : ""}
                {q.texto}
              </span>
            </button>
          ))}
        </div>
      )}
      {!running && task && <small>Ligue o professor para começar.</small>}
    </div>
  );
}

// "Qual delas?" with the answers one touch away.
export function Choices({ book: b }) {
  if (!b.choices?.length) return null;
  return (
    <div className="task-choices" role="group" aria-label="Qual questão?">
      {b.choices.map((q) => (
        <button key={q.foto + "." + q.index} onClick={() => b.choose(q.foto, q.index)}>
          <b>{q.numero ? "Questão " + q.numero : "Exercício"}</b>
          <span>
            Foto {q.foto} · {q.texto.slice(0, 54)}
          </span>
        </button>
      ))}
    </div>
  );
}

// Written on the board where the work on a question begins, as in a notebook.
export function TaskHeading({ book: b, tag, first }) {
  // Photos may have been changed. Without its own page, only the name is shown.
  const page = b.pages.find((p) => p.id && tag.id.startsWith(p.id + ":"));
  const task = page && taskOf(page, tag.index);
  // Asked for once. Drawing again does not cut the photo again.
  return (
    <header className="task-heading">
      <h2>
        {tag.rotulo}
        {tag.parte ? <span> · letra {tag.parte}</span> : null}
      </h2>
      {first && task && <Piece page={page} task={task} />}
    </header>
  );
}
export { labelOf };
