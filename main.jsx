import { proseCaption } from "./notation.js";
import { focusMatch } from "./attention.js";
import { listed, mixed, stacked, typeset } from "./notation.js";
import { KeyForm } from "./Settings.jsx";
import { Icon } from "./Icon.jsx";
import { nome } from "./name.js";
import { reais } from "./meter.js";
import { dropLesson, keepLesson, lessons, openLesson } from "./shelf.js";
import { dayOf, fileName, titleOf } from "./packing.js";
import { notebook } from "./notebook";
import { Choices, TaskBar, TaskHeading } from "./Task.jsx";
import { Materials, Pages, Photos } from "./Materials";
import React, { useLayoutEffect, useState, useRef, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { createPortal, flushSync } from "react-dom";
import katex from "katex";
import "katex/dist/katex.min.css";
import "./style.css";
import "./theme.css";
import "./setup.css";
import "./small.css";
import "./print.css";
import { createBoard } from "./director";
import { connect } from "./live";

import { earlierAids, lessonPages, pageAid, pictureFirst, yields, sceneAt } from "./composition.js";
import { Drawing } from "./Drawing.jsx";
import { figureKey } from "./figures.js";
import { Visual } from "./Visual.jsx";
import "@fontsource-variable/manrope/index.css";
// "4 m" does not end a line with the four and begin the next with the metre.
const measured = (t) => t.replace(/(\d) (?=(?:[mckdµ]?m|[mk]?g|t|[mµ]?s|min|h|m?[lL]|k?[JNWVA]|k?cal|mol|°C|K|Hz|Pa|km\/h|m\/s)[²³]?(?![\p{L}\d]))/gu, "$1\u00a0");
const Ink = React.memo(function Ink({ row, point, zoom, paused, pointer }) {
  const formula = useRef(null);
  const [offscreen, hide] = useState(false);
  useEffect(() => {
    if (!["solid", "simulation", "drawing"].includes(row.kind)) return;
    const observer = new IntersectionObserver(
      ([entry]) => hide(!entry.isIntersecting),
      { rootMargin: "120px" },
    );
    observer.observe(holder.current);
    return () => observer.disconnect();
  }, [row.kind]);
  const holder = useRef(null);
  useLayoutEffect(
    () => (row.frame ? undefined : focusMatch(holder.current, pointer?.code)),
    [pointer, row],
  );
  // Atraso progressivo por palavra ou átomo completo do KaTeX. Frações e expoentes ficam inteiros.
  const startTime = useRef(0);
  useLayoutEffect(() => {
    if (!row.turn || row.written) return;
    const root = holder.current;
    const now = performance.now();
    if (!startTime.current) startTime.current = now;
    const parts = row.frame
      ? root.querySelectorAll(".art-heading .written-word")
      : root.querySelectorAll(
          ".katex-html > :is(.katex-base,.base) > :not(.katex-strut,.strut,.mspace), .written-word",
        );
    let count = 0;
    for (const part of parts) {
      if (!part.matches(".mspace,.msupsub,.mpunct") && count < 24) count++;
      if (part.dataset.written) continue;
      part.dataset.written = "true";
      part.style.animationDelay =
        Math.min(
          5800,
          Math.max(0, count - 1) * (row.kind === "text" ? 265 : 235),
        ) -
        (now - startTime.current) +
        "ms";
    }
  }, [row]);

  useLayoutEffect(() => {
    const span = formula.current;
    if (!span) return;
    const fit = () => {
      span.style.fontSize = "";
      const html = span.querySelector(".katex-html");
      const natural = Math.max(
        html?.getBoundingClientRect().width || 0,
        html?.scrollWidth || 0,
        span.scrollWidth -
          (span.clientWidth - (html?.clientWidth || span.clientWidth)),
      );
      const available =
        span.parentNode.clientWidth -
        parseFloat(getComputedStyle(span).fontSize) * 0.7;
      if (natural > available && available > 0)
        span.style.fontSize = available / natural + "em";
    };
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(span.parentNode.parentNode);
    document.fonts.ready.then(() => {
      if (span.isConnected) fit();
    });
    return () => watch.disconnect();
  }, [row, zoom]);
  const math =
    (row.kind === "math" && !proseCaption(row.ink)) ||
    (row.kind === "graph" && /^[a-zA-Z]\s*=/.test(row.ink));
  const simple = ["text", "math"].includes(row.kind);
  const words = (s) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const duplicate =
    ["flow", "mind"].includes(row.kind) &&
    (words(row.ink) === words(row.labels.join(" ")) ||
      (row.kind === "mind" && words(row.ink) === words(row.labels[0])));
  const heading = duplicate ? null : math ? (
    <span
      ref={formula}
      className={"formula " + (row.highlight ? "focus" : "")}
      dangerouslySetInnerHTML={{
        __html: katex.renderToString(listed(stacked(typeset(row.ink))), {
          output: "html",
          displayMode: true,
          trust: false,
          maxExpand: 80,
          maxSize: 5,
          throwOnError: false,
        }),
      }}
    />
  ) : (
    <span className={row.highlight ? "focus" : ""}>
      {mixed(row.ink).map((piece, k) =>
        piece.math ? (
          // A calculation inside a sentence is drawn as a calculation.
          <span
            className="written-word inline-math"
            key={"math" + k}
            dangerouslySetInnerHTML={{
              __html: katex.renderToString("\\displaystyle " + piece.math, {
                output: "html",
                trust: false,
                maxExpand: 80,
                maxSize: 5,
                throwOnError: false,
              }),
            }}
          />
        ) : row.turn ? (
          measured(piece.text).split(/(\s+)/).map((word, i) =>
            !word || /^\s+$/.test(word) ? (
              word
            ) : (
              <span className="written-word" key={row.turn + "." + k + "." + i}>
                {word}
              </span>
            ),
          )
        ) : (
          piece.text
        ),
      )}
    </span>
  );
  return (
    <div
      ref={holder}
      data-kind={row.kind}
      data-role={row.role}
      data-object={row.turn}
      data-stream={row.turn && !row.written ? "on" : undefined}
      className={
        "row " +
        (simple ? "plain" : "diagram") +
        (point ? " pointing" : "") +
        (zoom ? " zoom" : "")
      }
    >
      {!row.frame && heading}
      {row.frame ? (
        <Drawing
          heading={heading}
          row={row}
          paused={paused || offscreen}
          pointer={pointer}
        />
      ) : (
        !simple && (
          <Visual row={row} paused={paused || offscreen} pointer={pointer} />
        )
      )}
      {!!row.sources?.length && (
        <div className="study-sources">
          {row.sources.map((link) => (
            <a
              key={link.url}
              target="_blank"
              rel="noopener noreferrer"
              href={link.url}
              onClick={(e) => e.stopPropagation()}
            >
              Fonte · {link.label}
            </a>
          ))}
        </div>
      )}
    </div>
  );
});
// A picture of what is being told. It comes in slowly, like something being
// shown, and says where it is from.
function Scene({ scene, small }) {
  const [bad, fail] = useState(false),
    [near, bring] = useState(false);
  useEffect(() => {
    if (!near) return;
    const leave = (e) => e.key === "Escape" && (e.stopPropagation(), bring(false));
    window.addEventListener("keydown", leave, true);
    return () => window.removeEventListener("keydown", leave, true);
  }, [near]);
  if (bad) return null;
  const { credit } = scene;
  return (
    <figure className={"scene" + (small ? " small" : "") + (scene.explains ? " explains" : "")}>
      <button type="button" className="scene-frame" aria-label="Ampliar a imagem" onClick={() => bring(true)}>
        <img src={scene.src} alt={scene.caption || ""} draggable="false" onError={() => fail(true)} />
      </button>
      {!small && scene.caption && <figcaption>{scene.caption}</figcaption>}
      <small>
        {credit ? (
          <a target="_blank" rel="noopener noreferrer" href={credit.url}>
            {credit.author} · Wikimedia Commons · {credit.license}
          </a>
        ) : (
          "Ilustração gerada por IA"
        )}
      </small>
      {near &&
        createPortal(
          <button type="button" className="scene-near" aria-label="Voltar à aula" autoFocus onClick={() => bring(false)}>
            <img src={scene.src} alt={scene.caption || ""} draggable="false" />
          </button>,
          document.body,
        )}
    </figure>
  );
}
// A single illustrated workspace per reading page. The only source for a
// figure is an already delivered row. Pause offscreen and historical models.
function IllustratedPage({ row = null, earlier = [], scene = null, sceneFirst = false, pointer, paused, children }) {
  const holder = useRef(null);
  const [offscreen, hide] = useState(true);
  const shown = !!(row || scene);
  useEffect(() => {
    if (!holder.current) return;
    const observer = new IntersectionObserver(([entry]) =>
      hide(!entry.isIntersecting),
    );
    observer.observe(holder.current);
    return () => observer.disconnect();
  }, [shown]);
  const aid = row && { labels: [], values: [], ...row.aid, framed: true, ink: row.ink, speech: row.speech };
  const picture = scene && <Scene key={scene.src.length + scene.src.slice(-24)} scene={scene} small={!sceneFirst} />;
  return (
    // The lines keep their place in the page whether or not there is something
    // beside them. When a picture arrived, all of them were written again.
    <div className={"lesson-page" + (shown ? " illustrated" : "") + (scene?.explains && sceneFirst ? " explained" : "")}>
      {shown && <div className={"diagram lesson-aid" + (scene ? (aid ? (sceneFirst ? " scene-lead" : " scene-beside") : " scene-only") : "")} ref={holder} data-aid={aid?.kind ?? "scene"}>
        {sceneFirst && picture}
        {aid && <Visual key={figureKey(aid)} row={aid} pointer={pointer} paused={paused || offscreen} />}
        {aid?.caption && (
          <div className="figure-caption" key={aid.caption}>
            {aid.caption}
          </div>
        )}
        {!sceneFirst && picture}
        {earlier.length > 0 && !scene && (
          <div className="figure-earlier" aria-hidden="true">
            {earlier.map((r) => (
              <div key={figureKey(r.aid)}>
                <Visual row={{ labels: [], values: [], ...r.aid, framed: true, earlier: true, ink: r.ink, speech: "" }} paused />
              </div>
            ))}
          </div>
        )}
      </div>}
      <div className={shown ? "lesson-reasoning" : "lesson-lines"}>{children}</div>
    </div>
  );
}

// A question with numbers or an equation is hard to keep in mind from the voice
// alone. "Entendido até aqui?" needs no writing.
const asksInWriting = (step) =>
  !!step?.check && !step.pause && /[\d=]|quant[oa]|qual/i.test(step.check);

// What this lesson has cost, beside the button that ends it. It has its own
// clock, so that the board is not drawn again at every second.
const day = (iso) => iso.split("-").reverse().join("/");
function Cost({ book, running }) {
  const [, tick] = useState(0),
    [open, set] = useState(false),
    root = useRef(null);
  useEffect(() => {
    // The last measures arrive after the lesson ends.
    const timer = setInterval(() => tick((n) => n + 1), 1000),
      stop = running ? undefined : setTimeout(() => clearInterval(timer), 9000);
    return () => {
      clearInterval(timer);
      clearTimeout(stop);
    };
  }, [running]);
  useEffect(() => {
    if (!open) return;
    const away = (e) => !root.current?.contains(e.target) && set(false);
    const key = (e) => e.key === "Escape" && (e.stopPropagation(), set(false));
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", key, true);
    return () => {
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", key, true);
    };
  }, [open]);
  const c = book.custo.read();
  if (!c) return null;
  return (
    <div className="cost" ref={root}>
      <button aria-expanded={open} aria-label={"Custo estimado da aula: " + reais(c.total)} title="Custo estimado da aula" onClick={() => set(!open)}>
        {reais(c.total)}
      </button>
      {open && (
        <dl>
          {[["Voz", c.voz], ["Texto e figuras", c.texto], ["Imagens", c.imagens]].map(([name, n]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{reais(n)}</dd>
            </div>
          ))}
          <p>
            Estimativa pela tabela da OpenAI e pelo dólar de {reais(c.cambio.valor)} do Banco Central em {day(c.cambio.data)}, sem os impostos do cartão.
            {c.semPreco.length > 0 && " O preço de " + c.semPreco.join(", ") + " não é conhecido e não está na soma."}
          </p>
        </dl>
      )}
    </div>
  );
}
// The lessons that were given, on the first screen.
function Saved({ open }) {
  const [list, set] = useState(null);
  const load = () => lessons().then(set, () => set([]));
  useEffect(() => void load(), []);
  if (!list?.length) return null;
  return (
    <div className="saved">
      <h2>Aulas salvas</h2>
      <ul>
        {list.map((x) => (
          <li key={x.id}>
            <button onClick={() => open(x.id)}>
              <span>{x.titulo}</span>
              <time>{dayOf(x.em)}</time>
            </button>
            <button className="saved-out" aria-label={"Apagar a aula " + x.titulo} title="Apagar" onClick={() => confirm("Apagar esta aula?") && dropLesson(x.id).then(load)}>
              <Icon name="close" size={14} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
// The same lesson, laid out for paper. On the screen a figure is drawn again at
// every line, with one more mark. Here it comes once, complete, beside all the
// lines that it explains.
function Paper({ state }) {
  const { rows } = state,
    parts = [],
    shown = new Set();
  for (const { guided, indices, helped } of lessonPages(rows)) {
    const last = indices.at(-1),
      own = guided ? pageAid(rows, indices, last) : undefined,
      figure = rows[own === undefined && guided ? helped : own],
      scene = guided ? sceneAt(rows, state.scenes, last) : null,
      picture = scene && !shown.has(scene.src) ? scene : null,
      id = figure?.aid ? figureKey(figure.aid) : "";
    if (picture) shown.add(picture.src);
    const before = parts.at(-1);
    if (before && !picture && (id === before.id || !id)) {
      before.indices.push(...indices);
      if (figure) before.figure = figure;
    } else parts.push({ id, figure, picture, indices: [...indices] });
  }
  return (
    <div className="paper">
      <header>
        <strong>{state.titulo || titleOf(state)}</strong>
        <span>{nome + ", " + dayOf(state.em || Date.now())}</span>
      </header>
      {parts.map(({ figure, picture, indices }) => (
        <div className="paper-part" key={indices[0]} data-side={figure || picture ? "" : undefined}>
          {(figure || picture) && (
            <div className="paper-side diagram">
              {picture && (
                <figure>
                  <img src={picture.src} alt="" />
                  {picture.caption && <figcaption>{picture.caption}</figcaption>}
                </figure>
              )}
              {figure && <Visual row={{ labels: [], values: [], ...figure.aid, framed: true, ink: figure.ink, speech: "" }} paused />}
              {figure?.aid.caption && <p>{figure.aid.caption}</p>}
            </div>
          )}
          <div className="paper-lines">
            {indices.map((i) => (
              <Ink key={i} row={{ ...rows[i], turn: undefined }} paused pointer={null} />
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
// Paper is white, and the name of the file is the name of the lesson. It holds
// for the button and for Ctrl+P.
function usePrinting(board, book) {
  const [paper, set] = useState(false);
  useEffect(() => {
    let theme;
    const before = () => {
      flushSync(() => set(true));
      // The browser may say it twice.
      theme ??= document.documentElement.dataset.theme;
      document.documentElement.dataset.theme = "light";
      if (board.current.rows.length) document.title = fileName(nome, board.current.titulo || titleOf(board.current), board.current.em || Date.now());
    };
    const after = () => {
      document.documentElement.dataset.theme = theme || (book.prefs.night ? "dark" : "light");
      theme = undefined;
      document.title = nome;
      set(false);
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
  // The solids take a moment to be drawn.
  const print = () => {
    set(true);
    setTimeout(() => window.print(), 700);
  };
  return [paper, print];
}
function Board() {
  const board = useRef(createBoard());
  const [revision, refresh] = useState(0),
    [error, report] = useState("");
  const ref = useRef(null);
  if (!ref.current) ref.current = notebook(() => refresh((n) => n + 1));
  const book = ref.current;
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = book.prefs.night
      ? "dark"
      : "light";
  }, []);
  const [running, setRunning] = useState(false);
  const [paper, print] = usePrinting(board, book);
  // Kept while it is written: closing the window loses at most the last seconds.
  const keeping = useRef({ mark: "", timer: 0, failed: false });
  const keep = () => {
    clearTimeout(keeping.current.timer);
    return keepLesson(board.current).then(
      () => !(keeping.current.failed = false),
      () => {
        if (!keeping.current.failed) report("O navegador não permitiu salvar esta aula. Use o PDF para guardá-la.");
        keeping.current.failed = true;
        return false;
      },
    );
  };
  // Nothing is taken off the screen before it is known to be kept.
  const renew = async () => {
    if ((await keep()) || confirm("Esta aula não pôde ser salva e será perdida. Começar outra mesmo assim?")) show(createBoard());
  };
  useEffect(() => {
    const b = board.current,
      mark = [b.rows.length, b.rows.at(-1)?.turn, b.scenes?.size].join();
    if (!b.rows.length || mark === keeping.current.mark) return;
    keeping.current.mark = mark;
    clearTimeout(keeping.current.timer);
    keeping.current.timer = setTimeout(keep, 1500);
  }, [revision]);
  function show(next) {
    board.current = next;
    // As it was when it was read: nothing to write again.
    keeping.current.mark = next.rows.length ? [next.rows.length, next.rows.at(-1)?.turn, next.scenes?.size].join() : "";
    book.fresh();
    report("");
    refresh((n) => n + 1);
    window.scrollTo(0, 0);
  }
  const openSaved = (id) => openLesson(id).then((x) => x && show(Object.assign(createBoard(), x)), () => report("A aula não pôde ser aberta."));

  const call = useRef(null),
    lessonOpen = useRef(false);
  // A telephone puts its screen out after some seconds without a touch, and the
  // lesson goes with it.
  useEffect(() => {
    if (!running || !navigator.wakeLock) return;
    let lock = null, over = false;
    const hold = () => document.visibilityState === "visible" && navigator.wakeLock.request("screen").then((l) => (over ? l.release() : (lock = l)), () => {});
    void hold();
    document.addEventListener("visibilitychange", hold);
    return () => {
      over = true;
      document.removeEventListener("visibilitychange", hold);
      void lock?.release().catch(() => {});
    };
  }, [running]);
  function stop() {
    setRunning(false);
    if (call.current) call.current();
    else book.stop();
    if (board.current.rows.length) keep();
    call.current = null;
    refresh((n) => n + 1);
  }
  useEffect(() => {
    function key(e) {
      // What is open closes first. The lesson only ends with nothing over it.
      if (e.key === "Escape") return book.panel ? book.shut() : stop();
      if (
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.repeat ||
        e.target.closest("select,input,textarea")
      )
        return;
      if (e.key.toLowerCase() === "t")
        book.configure({ night: !book.prefs.night });
      if (e.key.toLowerCase() === "c") book.settings();
      // On the first screen the photos are already in sight.
      if (e.key.toLowerCase() === "p" && lessonOpen.current) book.open();
    }
    function add(e) {
      const files = [...(e.clipboardData || e.dataTransfer).files].filter((f) =>
        f.type.startsWith("image/"),
      );
      if (files.length) {
        e.preventDefault();
        book.add(files);
      }
    }
    function suspendVideo() {
      if (document.hidden && book.video) book.stopVideo();
    }
    document.addEventListener("visibilitychange", suspendVideo);
    function allow(e) {
      if (e.dataTransfer?.types.includes("Files")) e.preventDefault();
    }
    window.addEventListener("dragover", allow);
    window.addEventListener("paste", add);
    window.addEventListener("drop", add);

    window.addEventListener("keydown", key);
    window.addEventListener("pagehide", stop);
    void book.loadConfig();
    return () => {
      stop();
      window.removeEventListener("keydown", key);
      document.removeEventListener("visibilitychange", suspendVideo);
      window.removeEventListener("dragover", allow);
      window.removeEventListener("paste", add);
      window.removeEventListener("drop", add);
      window.removeEventListener("pagehide", stop);
    };
  }, []);
  const followEnd = useRef(true);
  const lastFocus = useRef(-1);
  useEffect(() => {
    const scroll = () => {
      followEnd.current =
        document.documentElement.scrollHeight - innerHeight - scrollY < 90;
    };
    window.addEventListener("scroll", scroll, { passive: true });
    return () => window.removeEventListener("scroll", scroll);
  }, []);
  useLayoutEffect(() => {
    const focus = board.current.focus;
    if (focus >= 0 && focus !== lastFocus.current)
      document.querySelector(".pointing")?.scrollIntoView({ block: "center" });
    else if (followEnd.current && running && !book.panel)
      window.scrollTo(0, document.documentElement.scrollHeight);
    lastFocus.current = focus;
  }, [revision, error, running]);
  useEffect(() => {
    const resize = new ResizeObserver(() => {
      if (followEnd.current && call.current && !book.panel)
        window.scrollTo(0, document.documentElement.scrollHeight);
    });
    resize.observe(document.body);
    return () => resize.disconnect();
  }, []);
  function start() {
    if (call.current) return;
    report("");
    setRunning(true);
    try {
      call.current = connect(
        board.current,
        (message) => {
          report(message || "");
          refresh((n) => n + 1);
        },
        (message) => {
          call.current = null;
          setRunning(false);
          report(message);
          if (book.keyRefused) book.settings();
        },
        book,
      );
    } catch {
      setRunning(false);
      report("O áudio não pôde ser iniciado neste navegador. Use o Chrome ou o Edge.");
    }
  }
  const state = board.current;
  const draft = state.preview;
  const rows =
    draft?.mode === "new"
      ? [draft.row]
      : draft?.mode === "more"
        ? [...state.rows, draft.row]
        : state.rows;
  const aside =
    draft?.mode === "aside" ? [draft.row] : draft ? [] : state.aside;
  const render = (r, i) => (
    <Ink
      key={
        r.canvasId ??
        (r.turn ?? i + r.ink) +
          (i === state.focus ? ":" + String(state.redraw ?? 0) : "")
      }
      point={i === state.focus}
      zoom={i === state.zoom}
      paused={state.paused}
      row={r}
      pointer={state.pointer?.row === r ? state.pointer : null}
    />
  );
  const setup = !running && !rows.length;
  lessonOpen.current = !setup;
  const needsKey = !!book.config && !book.config.chave;
  const power = (
    <button
      id="power"
      className={running ? "power active" : "power"}
      aria-pressed={running}
      onClick={running ? stop : start}
    >
      <i>
        <Icon name="power" size={22} />
      </i>
      <span>{running ? (book.live ? "Desligar professor" : "Conectando") : "Ligar professor"}</span>
    </button>
  );
  const { night } = book.prefs;
  const tune = (
    <div className="tools">
      {!book.onPhone && (
        <button className="tune" onClick={book.settings} aria-label="Configurações" title="Configurações">
          <Icon name="tune" />
        </button>
      )}
      <button className="tune" id="night" onClick={() => book.configure({ night: !night })} aria-label="Modo noturno" aria-pressed={night} title={night ? "Modo claro" : "Modo noturno"}>
        <Icon name={night ? "sun" : "moon"} />
      </button>
    </div>
  );
  return (
    <>
      {setup ? (
        <div className="entry">
          <div className="entry-page">
            <div className="entry-main">
              <h1>{nome}</h1>
              <p className="entry-what">Professor ao vivo</p>
              {book.onPhone && book.semChave ? (
                <p className="hint">Informe a chave da OpenAI no computador e recarregue esta página.</p>
              ) : needsKey ? (
                <KeyForm book={book} />
              ) : (
                <>
                  <div className="entry-power">
                    {power}
                    <Cost book={book} running={running} />
                  </div>
                  {book.celular && !running && (
                    <button className="quiet elsewhere" onClick={() => (book.celular.ligado ? book.showPhone() : book.openPhone())}>
                      <Icon name="phone" /> {book.celular.ligado ? "Celular conectado" : "Fazer a aula no celular"}
                    </button>
                  )}
                </>
              )}
              {error && (
                <p role="alert" className="wrong">
                  {error}
                </p>
              )}
            </div>
            <Saved open={openSaved} />
            <div className="entry-foot">
              {tune}
              <span>O microfone fica ativo durante a aula. A voz e as fotos são enviadas à OpenAI, que cobra pelo uso.</span>
            </div>
          </div>
          <div className="entry-sheet ruled">
            <Photos book={book} />
          </div>
        </div>
      ) : (
        <>
          <TaskBar book={book} rows={state.rows} running={running} />
          <div className="session-bar">
            <Cost book={book} running={running} />
            {needsKey && !running ? null : power}
          </div>
          <div className="dock">
            <button onClick={book.open}>
              <Icon name="photo" /> <span>{book.pages.length ? "Fotos (" + book.pages.length + ")" : "Fotos"}</span>
            </button>
            {rows.length > 0 && (
              <button onClick={print} title="Salvar a lousa em PDF ou imprimir">
                <Icon name="page" /> <span>PDF</span>
              </button>
            )}
            {!running && (
              <button onClick={renew} title="Voltar ao início. Esta aula fica salva.">
                <Icon name="fresh" /> <span>Nova aula</span>
              </button>
            )}
            {tune}
          </div>
          <main
            onDragOver={(e) => e.preventDefault()}
            className={state.paused ? "paused" : ""}
            onContextMenu={(e) => e.preventDefault()}
          >
            {(!book.task || book.zoom) && <Pages book={book} />}
            <article>
              <section>
                {lessonPages(rows).map(({ guided, indices, recap, helped }) => {
                  const active = indices.filter(
                    (i) => state.zoom === -1 || state.zoom === i,
                  );
                  if (!active.length) return null;
                  const first = indices[0];
                  const tag = rows[first].tarefa,
                    before = first ? rows[first - 1].tarefa : null;
                  const heading = tag && (tag.id !== before?.id || (tag.parte || "") !== (before?.parte || "")) && (
                    <TaskHeading key={"task" + first} book={book} tag={tag} first={tag.id !== before?.id} />
                  );
                  if (!guided)
                    return heading ? (
                      <React.Fragment key={"task" + first}>
                        {heading}
                        {render(rows[first], first)}
                      </React.Fragment>
                    ) : (
                      render(rows[first], first)
                    );
                  const reminder = state.zoom === -1 && !!recap?.length && (
                    <div className="recap" aria-hidden="true">
                      {recap.map((i) => render(rows[i], i))}
                    </div>
                  );
                  const selected = active.includes(state.focus)
                    ? state.focus
                    : active.at(-1);
                  const own = pageAid(rows, active, selected),
                    figure = own === undefined ? helped : own;
                  const scene = guided && state.zoom === -1 ? sceneAt(rows, state.scenes, selected) : null;
                  const anchor = yields(scene, rows[figure]?.aid) ? undefined : rows[figure];
                  return (
                      <React.Fragment key={"page" + (rows[first].turn ?? first)}>
                      {heading}
                      <IllustratedPage
                        key={"lines" + (rows[first].turn ?? first)}
                        row={anchor || null}
                        scene={scene}
                        sceneFirst={!!scene && pictureFirst(scene, rows, anchor ? figure : -1)}
                        earlier={anchor ? earlierAids(rows, active, figure).map((i) => rows[i]) : []}
                        paused={
                          state.paused ||
                          !running ||
                          (active.at(-1) !== rows.length - 1 &&
                            state.focus !== selected)
                        }
                        pointer={
                          anchor && state.pointer?.row === anchor ? state.pointer : null
                        }
                      >
                        {reminder}
                        {active.map((i) => render(rows[i], i))}
                      </IllustratedPage>
                      </React.Fragment>
                    );
                })}
              </section>
              {!!aside.length && (
                <aside>
                  {aside.map((r, i) => (
                    <Ink
                      row={r}
                      key={
                        r.canvasId ??
                        (r.turn ?? i + r.ink) +
                          (i === state.focus
                            ? ":" + String(state.redraw ?? 0)
                            : "")
                      }
                      pointer={state.pointer?.row === r ? state.pointer : null}
                      paused={state.paused}
                    />
                  ))}
                </aside>
              )}
            </article>
            {running && !state.caption && asksInWriting(state.step) && (
              <p className="question">{state.step.check}</p>
            )}
            {running && !rows.length && !book.selected.length && !state.caption && (
              <p className="caption waiting">{book.live ? "Ouvindo" : "Conectando"}</p>
            )}
            {state.caption && running && (
              <p className="caption" aria-live="polite">
                {state.caption}
              </p>
            )}
            <Choices book={book} />
            {error && <p role="alert">{error}</p>}
          </main>
        </>
      )}
      <Materials book={book} />
      {paper && rows.length > 0 && <Paper state={state} />}
    </>
  );
}
document.title = nome;
createRoot(document.getElementById("root")).render(<Board />);
