import { itemNumber } from "./references.js";
import { Settings, OnPhone } from "./Settings.jsx";
import { Icon } from "./Icon.jsx";
import React, { useRef, useEffect, useState } from "react";
import "./materials.css";
function Sheet({ p, book: b }) {
  const area = p.items.find(
    (i) => b.item && itemNumber(i.number) === b.item,
  )?.box;
  const [x, y, right, bottom] = area || [0, 0, 1000, 1000];
  const image = useRef(null);
  useEffect(() => {
    const canvas = image.current,
      img = new Image();
    img.onload = () => {
      const sx = b.zoom ? Math.max(0, x - 35) : 0,
        sy = b.zoom ? Math.max(0, y - 35) : 0;
      const width = (b.zoom ? Math.min(1000, right + 35) : 1000) - sx,
        height = (b.zoom ? Math.min(1000, bottom + 35) : 1000) - sy;
      const fw = img.width / 1000,
        fh = img.height / 1000;
      canvas.width = fw * width;
      canvas.height = fh * height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(
        img,
        sx * fw,
        sy * fh,
        canvas.width,
        canvas.height,
        0,
        0,
        canvas.width,
        canvas.height,
      );
      if (area) {
        ctx.strokeStyle = "#1449b8";
        ctx.lineWidth = Math.max(3, canvas.width / 240);
        ctx.strokeRect(
          (x - sx) * fw,
          (y - sy) * fh,
          (right - x) * fw,
          (bottom - y) * fh,
        );
      }
    };
    img.src = p.image;
    return () => {
      img.onload = null;
    };
  }, [p, area, b.zoom]);
  return (
    <figure>
      <canvas ref={image} aria-label={"Foto " + p.order} />
      <figcaption>
        Foto {p.order}
        {p.printed ? ", pág. " + p.printed : ""}
        {area
          ? ", questão " + b.item + (b.part ? " letra " + b.part : "")
          : ""}
      </figcaption>
    </figure>
  );
}
export function Pages({ book: b }) {
  if (!b.selected.length) return null;
  return (
    <div className="pages">
      {b.selected.map((n) => (
        <Sheet key={n} book={b} p={b.pages[n - 1]} />
      ))}
      <div className="line-actions">
        <button className="quiet" onClick={b.open}>Todas as fotos</button>
        <button className="quiet" onClick={b.hide}>Ocultar</button>
      </div>
    </div>
  );
}

// "Tirar foto" opened the file picker on a computer. Now it opens the camera.
function Shutter({ book: b, close }) {
  const video = useRef(null),
    [state, set] = useState("opening");
  useEffect(() => {
    let stream,
      gone = false;
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: { ideal: "environment" }, width: { ideal: 1920 }, height: { ideal: 1080 } }, audio: false })
      .then((s) => {
        if (gone) return s.getTracks().forEach((t) => t.stop());
        stream = s;
        video.current.srcObject = s;
        set("ready");
      })
      .catch((e) => !gone && set(e?.name === "NotAllowedError" ? "denied" : "missing"));
    return () => {
      gone = true;
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  const failed = state === "denied" || state === "missing";
  return (
    <div className="shutter">
      {!failed && <video ref={video} muted autoPlay playsInline />}
      <p className={failed ? "wrong" : "hint"} role={failed ? "alert" : undefined}>
        {state === "denied"
          ? "A câmera está bloqueada para esta página. A permissão fica no ícone ao lado do endereço."
          : state === "missing"
            ? "Nenhuma câmera foi encontrada neste computador."
            : state === "opening"
              ? "A câmera está sendo aberta."
              : "A questão precisa aparecer inteira e legível."}
      </p>
      <div className="line-actions">
        {!failed && (
          <button
            className="act"
            disabled={state !== "ready"}
            onClick={async () => {
              if (await b.add([video.current])) close();
            }}
          >
            <Icon name="photo" size={18} /> Tirar foto
          </button>
        )}
        <button className="quiet" onClick={close}>Cancelar</button>
      </div>
    </div>
  );
}
function Phone({ book: b }) {
  if (b.linked)
    return (
      <div className="phone-link">
        <strong>{b.online ? "Celular conectado" : "Celular sem conexão"}</strong>
        <p className="hint">{b.online ? "As fotos tiradas no celular aparecem aqui." : "O celular precisa estar com a tela ligada e na mesma rede."}</p>
        <button className="quiet" onClick={b.unlink}>Desconectar</button>
      </div>
    );
  return (
    <div className="phone-link">
      {b.qr ? (
        <>
          <strong>Código para o celular</strong>
          <img src={b.qr.src} alt="Código de conexão" />
          <p className="hint">
            Leia o código com a câmera do celular, que precisa estar na mesma rede. Ele vale por 2 minutos e para um único aparelho.
            {b.qr.local ? " O navegador do celular mostra um aviso de certificado, porque a conexão é direta com este computador, e é preciso autorizar para continuar." : ""}
          </p>
          <details>
            <summary>Certificado</summary>
            {b.qr.fingerprint}
          </details>
        </>
      ) : (
        <p className="hint" role="status">{b.status || "O código está sendo gerado."}</p>
      )}
      <button className="quiet" onClick={b.unlink}>Cancelar</button>
    </div>
  );
}
const found = (p) => {
  const n = p.items.filter((i) => i.kind === "question").length;
  return n ? n + (n > 1 ? " questões" : " questão") : "Lida";
};
function Print({ p, book: b, look }) {
  const state = p.reading
    ? "Em leitura"
    : p.scanned
      ? p.legible
        ? found(p)
        : "Ilegível"
      : p.failed
        ? "Erro na leitura"
        : b.live
          ? "Na fila"
          : "";
  const again = b.live && !p.reading && (p.failed || (p.scanned && !p.legible));
  return (
    <figure className="print" data-now={(b.live && b.selected.includes(p.order)) || undefined}>
      <button className="print-image" onClick={() => (b.live ? b.select(p.order) : look(p))} aria-label={b.live ? "Mostrar a foto " + p.order + " na lousa" : "Ampliar a foto " + p.order}>
        <img src={p.image} alt="" draggable="false" />
      </button>
      <figcaption>
        <span>{p.printed ? "Pág. " + p.printed : "Foto " + p.order}</span>
        {state && <em data-bad={p.failed || (p.scanned && !p.legible) || undefined}>{state}</em>}
      </figcaption>
      {again && (
        <button
          className="quiet"
          onClick={() => {
            p.scanned = false;
            b.retry(p);
          }}
        >
          Ler de novo
        </button>
      )}
      <button className="print-out" aria-label={"Remover a foto " + p.order} onClick={() => b.remove(p)}>
        <Icon name="close" size={14} />
      </button>
    </figure>
  );
}
// The page of a notebook where the photo goes. It is the right side of the first
// screen and the drawer of the lesson, always the same one.
export function Photos({ book: b }) {
  const [camera, setCamera] = useState(false),
    [near, look] = useState(null),
    pick = useRef(null),
    snap = useRef(null);
  function files(e) {
    const list = Array.from(e.target.files);
    e.target.value = "";
    if (list.length) b.add(list);
  }
  const some = b.pages.length > 0;
  // On a phone the camera of the system is better than ours.
  const shoot = () => (matchMedia("(pointer: coarse)").matches ? snap.current.click() : setCamera(true));
  const questions = b.live ? b.questions() : [];
  return (
    <div className="photos" data-some={some || undefined}>
      <h2>{some ? b.pages.length + (b.pages.length > 1 ? " fotos" : " foto") : "Foto da questão"}</h2>
      {!some && !camera && <p>O professor lê o enunciado da foto e resolve a questão na lousa. São aceitas até 12 fotos em JPEG ou PNG.</p>}
      <input ref={pick} type="file" accept="image/*" multiple hidden onChange={files} />
      <input ref={snap} type="file" accept="image/*" capture="environment" hidden onChange={files} />
      {camera ? (
        <Shutter book={b} close={() => setCamera(false)} />
      ) : b.linked || b.pairing ? (
        <Phone book={b} />
      ) : null}
      {some && !camera && (
        <div className="prints">
          {b.pages.map((p) => (
            <Print key={p.id} p={p} book={b} look={look} />
          ))}
        </div>
      )}
      {questions.length > 0 && !camera && (
        <div className="found">
          <h3>Questões encontradas</h3>
          {questions.map((q) => (
            <button key={q.foto + "." + q.index} aria-current={(b.task?.foto === q.foto && b.task?.index === q.index) || undefined} onClick={() => (b.choose(q.foto, q.index), b.shut())}>
              <b>{q.numero ? "Questão " + q.numero : "Exercício"}</b>
              <span>{q.texto}</span>
            </button>
          ))}
        </div>
      )}
      {!camera && !(b.pairing && !b.linked) && (
        <div className="ways">
          <button onClick={() => pick.current.click()} disabled={b.pages.length >= 12}>
            <Icon name="file" /> {some ? "Adicionar arquivo" : "Escolher arquivo"}
          </button>
          <button onClick={shoot} disabled={b.pages.length >= 12}>
            <Icon name="photo" /> Abrir a câmera
          </button>
          {!b.linked && !b.onPhone && (
            <button onClick={b.pair}>
              <Icon name="phone" /> Enviar fotos pelo celular
            </button>
          )}
          {b.live && (
            <button onClick={b.video ? () => b.stopVideo() : b.camera}>
              <Icon name="live" /> {b.video ? "Parar a filmagem" : "Filmar ao vivo"}
            </button>
          )}
        </div>
      )}
      {b.status && !camera && !b.pairing && <p role="status" className="wrong">{b.status}</p>}
      {!camera && (
        <p className="hint">
          {some ? (b.live ? "" : "A leitura começa quando o professor é ligado. ") : "Também é possível arrastar a foto para esta página ou colar com Ctrl+V."}
          {some && (
            <button className="link" onClick={() => confirm("Remover todas as fotos desta aula?") && b.clear()}>
              Remover todas
            </button>
          )}
        </p>
      )}
      {near && (
        <button type="button" className="scene-near" aria-label="Voltar" autoFocus onClick={() => look(null)} onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), look(null))}>
          <img src={near.image} alt={"Foto " + near.order} draggable="false" />
        </button>
      )}
    </div>
  );
}
export function Materials({ book: b }) {
  const camera = useRef(null),
    drawer = useRef(null),
    [over, setOver] = useState(false);
  useEffect(() => {
    if (camera.current) camera.current.srcObject = b.stream || null;
  }, [b.stream]);
  useEffect(() => {
    if (b.panel) drawer.current?.focus();
  }, [b.panel, b.tab]);
  // Anywhere on the screen is a good place to drop it.
  useEffect(() => {
    let depth = 0;
    const has = (e) => e.dataTransfer?.types.includes("Files");
    const enter = (e) => has(e) && (depth++, setOver(true));
    const leave = (e) => has(e) && --depth <= 0 && ((depth = 0), setOver(false));
    const drop = () => ((depth = 0), setOver(false));
    window.addEventListener("dragenter", enter);
    window.addEventListener("dragleave", leave);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("dragenter", enter);
      window.removeEventListener("dragleave", leave);
      window.removeEventListener("drop", drop);
    };
  }, []);
  const news = b.pending || b.status;
  return (
    <>
      {b.video && (
        <div className="camera">
          <video muted autoPlay playsInline ref={camera} />
          <div className="line-actions">
            <button className="quiet" onClick={() => b.add([camera.current])}>Salvar foto</button>
            <button className="quiet danger" onClick={() => b.stopVideo()}>Parar</button>
          </div>
        </div>
      )}
      {b.live && news && !b.panel && (
        <button role="status" className="notice" onClick={b.open}>
          {news}
        </button>
      )}
      {b.panel && (
        <div className="veil" onClick={(e) => e.target === e.currentTarget && b.shut()}>
          <div role="dialog" aria-modal="true" aria-label={{ prefs: "Configurações", celular: "Aula no celular" }[b.tab] || "Fotos"} className={"drawer " + (["prefs", "celular"].includes(b.tab) ? "" : "ruled")} tabIndex="-1" ref={drawer}>
            <button className="drawer-out" onClick={b.shut} aria-label="Fechar">
              <Icon name="close" />
            </button>
            {b.tab === "prefs" ? <Settings book={b} /> : b.tab === "celular" ? <OnPhone book={b} /> : <Photos book={b} />}
          </div>
        </div>
      )}
      {over && (
        <div className="drop" aria-hidden="true">
          <strong>Soltar a foto</strong>
        </div>
      )}
    </>
  );
}
