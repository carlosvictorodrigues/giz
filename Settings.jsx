import React, { useEffect, useId, useRef, useState } from "react";
import { Icon } from "./Icon.jsx";

const refusals = {
  format: "O formato não corresponde ao de uma chave da OpenAI, que começa com sk-.",
  invalid: "A OpenAI recusou esta chave. Verifique se ela foi copiada inteira e se continua ativa.",
  network: "A OpenAI não respondeu. Verifique a conexão com a internet e salve novamente.",
  old: "Reinicie o programa para informar a chave por aqui.",
};
export function KeyForm({ book: b, onSaved, autoFocus = false }) {
  const [key, setKey] = useState(""),
    [shown, show] = useState(false),
    [state, setState] = useState(""),
    id = useId();
  async function save(e) {
    e.preventDefault();
    if (!key.trim() || state === "checking") return;
    setState("checking");
    const r = await b.saveKey(key);
    if (!r.ok) return setState(r.code);
    setKey("");
    setState("");
    onSaved?.();
  }
  const wrong = refusals[state];
  return (
    <form className="key-form" onSubmit={save}>
      <label htmlFor={id}>Chave da OpenAI</label>
      <div className="field">
        <input
          id={id}
          type={shown ? "text" : "password"}
          value={key}
          autoFocus={autoFocus}
          autoComplete="off"
          autoCorrect="off"
          spellCheck="false"
          placeholder="sk-…"
          aria-invalid={!!wrong}
          aria-describedby={id + "a"}
          onChange={(e) => {
            setKey(e.target.value);
            if (wrong) setState("");
          }}
        />
        <button type="button" className="quiet" aria-pressed={shown} onClick={() => show(!shown)}>
          {shown ? "Ocultar" : "Mostrar"}
        </button>
        <button className="act" disabled={!key.trim() || state === "checking"}>
          {state === "checking" ? "Verificando" : "Salvar"}
        </button>
      </div>
      <p id={id + "a"} className={wrong ? "wrong" : "hint"} role={wrong ? "alert" : undefined}>
        {wrong || (
          <>
            A chave fica salva neste computador e só precisa ser informada uma vez.{" "}
            <a href="https://platform.openai.com/api-keys" target="_blank" rel="noopener noreferrer">
              Criar chave
            </a>
          </>
        )}
      </p>
    </form>
  );
}
const keyName = (k) =>
  !k ? "não informada" : k.de === "abrindo" ? "abrindo" : "final " + k.fim;
const whence = {
  salva: "A chave está salva neste computador.",
  salvando: "A chave já está em uso e está sendo salva neste computador.",
  sessao: "Não foi possível salvar a chave no disco, e ela vale até o programa ser fechado.",
  ambiente: "A chave em uso foi definida na inicialização do programa.",
};
function Key({ book: b }) {
  const k = b.config.chave,
    [changing, change] = useState(false);
  if (!k || changing) return <KeyForm book={b} autoFocus={changing} onSaved={() => change(false)} />;
  return (
    <>
      <p className="hint">{whence[k.de] || "A chave salva está sendo aberta pelo Windows."}</p>
      {b.config.voz === false && <p className="wrong">Esta conta não lista o modelo de voz selecionado, sem o qual a aula não começa.</p>}
      <div className="line-actions">
        <button className="quiet" onClick={() => change(true)}>Trocar</button>
        {["salva", "salvando", "sessao"].includes(k.de) && (
          <button className="quiet danger" onClick={() => confirm("Apagar a chave salva neste computador?") && b.forgetKey()}>
            Apagar
          </button>
        )}
      </div>
    </>
  );
}
// Which names make sense in each place. Any other can still be typed.
const special = /live|realtime|image|audio|tts|transcri|embed|moderation|whisper|dall|sora|search|instruct|babbage|davinci/;
const fits = { voz: /live/, imagem: /image/, protecao: /moderation/ };
const options = (id, list) => list.filter((m) => (fits[id] ? fits[id].test(m) : /^(?:gpt|o\d|chatgpt)/.test(m) && !special.test(m)));
function Model({ model: m, list, ask, save }) {
  const [text, setText] = useState(m.atual),
    [open, setOpen] = useState(false),
    [at, setAt] = useState(-1),
    root = useRef(null),
    id = useId();
  useEffect(() => setText(m.atual), [m.atual]);
  const typed = text.trim().toLowerCase(),
    all = [...new Set([m.padrao, ...options(m.id, list)])],
    shown = typed && typed !== m.atual.toLowerCase() ? all.filter((x) => x.toLowerCase().includes(typed)) : all;
  const choose = (x) => {
    setOpen(false);
    setAt(-1);
    const next = x.trim() || m.padrao;
    setText(next);
    if (next !== m.atual) save(m.id, next);
  };
  return (
    <div
      className="model"
      ref={root}
      onBlur={(e) => {
        if (!root.current.contains(e.relatedTarget) && (open || text !== m.atual)) choose(text);
      }}
    >
      <label htmlFor={id}>{m.nome}</label>
      <p className="hint">{m.faz}</p>
      <div className="combo">
        <input
          id={id}
          role="combobox"
          aria-expanded={open}
          aria-controls={id + "l"}
          aria-autocomplete="list"
          aria-activedescendant={at >= 0 ? id + at : undefined}
          value={text}
          spellCheck="false"
          autoComplete="off"
          onFocus={(e) => {
            ask();
            setOpen(true);
            e.target.select();
          }}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setAt(-1);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter") choose(at >= 0 && shown[at] ? shown[at] : text);
            else if (e.key === "Escape" && open) {
              e.stopPropagation();
              setText(m.atual);
              setOpen(false);
            } else if (["ArrowDown", "ArrowUp"].includes(e.key)) {
              e.preventDefault();
              setOpen(true);
              setAt((n) => (n + (e.key === "ArrowDown" ? 1 : -1) + shown.length + (n < 0 && e.key === "ArrowUp" ? 1 : 0)) % Math.max(1, shown.length));
            }
          }}
        />
        {m.atual !== m.padrao && !open && (
          <button className="quiet" title={"Restaurar " + m.padrao} onClick={() => choose(m.padrao)}>
            Restaurar
          </button>
        )}
        {open && shown.length > 0 && (
          <ul role="listbox" id={id + "l"}>
            {shown.map((x, i) => (
              <li key={x} id={id + i} role="option" aria-selected={x === m.atual} data-at={i === at || undefined} onPointerDown={(e) => (e.preventDefault(), choose(x))}>
                {x}
                {x === m.padrao && <span>padrão</span>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
function Models({ book: b }) {
  const [list, setList] = useState([]),
    asked = useRef(false),
    models = b.config.modelos,
    changed = models.filter((m) => m.atual !== m.padrao);
  // Only when somebody is about to choose.
  const ask = () => {
    if (asked.current || !b.config.chave) return;
    asked.current = true;
    b.listModels().then(setList);
  };
  const save = (id, name) => b.saveModels({ ...Object.fromEntries(changed.map((m) => [m.id, m.atual])), [id]: name });
  return (
    <>
      <p className="hint">
        As aulas foram testadas com os modelos padrão, e a troca altera custo, velocidade e qualidade. Quando o modelo escolhido recusa um pedido, o padrão é usado no lugar dele. A mudança do modelo de voz vale a partir da próxima aula.
      </p>
      {models.map((m) => (
        <Model key={m.id} model={m} list={list} ask={ask} save={save} />
      ))}
      {changed.length > 0 && (
        <button className="quiet" onClick={() => b.saveModels({})}>
          Restaurar todos
        </button>
      )}
    </>
  );
}
function Fold({ title, value, start = false, children }) {
  const [open, set] = useState(start);
  return (
    <div className="fold">
      <button aria-expanded={open} onClick={() => set(!open)}>
        <strong>{title}</strong>
        <span>{value}</span>
        <Icon name="more" size={18} />
      </button>
      {open && <div className="fold-body">{children}</div>}
    </div>
  );
}
export function Settings({ book: b }) {
  const c = b.config,
    changed = c?.modelos.filter((m) => m.atual !== m.padrao).length;
  return (
    <div className="settings">
      <h2>Configurações</h2>
      {c && (
        <>
          <Fold title="Chave da OpenAI" value={keyName(c.chave)} start={!c.chave || b.keyRefused}>
            <Key book={b} />
          </Fold>
          <Fold title="Modelos" value={changed ? changed + (changed > 1 ? " alterados" : " alterado") : "padrão"}>
            <Models book={b} />
          </Fold>
        </>
      )}
      {!c && <p className="hint">Reinicie o programa para alterar a chave e os modelos.</p>}
    </div>
  );
}
const closed = {
  rede: "Este computador não está em uma rede local, e o celular não pode ser conectado.",
  porta: "A porta usada pelo celular está ocupada por outro programa.",
  velho: "Reinicie o programa para usar a aula no celular.",
};
// The lesson on the telephone, by a code that is read once.
export function OnPhone({ book: b }) {
  const e = b.entrada;
  return (
    <div className="settings">
      <h2>Aula no celular</h2>
      <div className="phone-link">
        {b.celular?.ligado ? (
          <>
            <strong>Celular conectado</strong>
            <p className="hint">A aula continua no celular enquanto este computador estiver ligado. O custo é cobrado na mesma chave.</p>
          </>
        ) : e?.url ? (
          <>
            <strong>Leia o código com a câmera do celular</strong>
            <img src={e.src} alt="Código para abrir a aula no celular" />
            <p className="hint">
              Ele vale por 5 minutos e para um único aparelho.{" "}
              {e.local
                ? "O celular precisa estar na mesma rede e mostra um aviso de certificado, porque a conexão é direta com este computador. É preciso autorizar para continuar."
                : "O celular precisa estar com o Tailscale ligado, na mesma conta deste computador."}
            </p>
            {e.local && (
              <p className="hint">
                Com o Tailscale nos dois aparelhos não há aviso. Rode uma vez <code>tailscale serve --bg 5275</code> e gere outro código.
              </p>
            )}
            {e.impressao && (
              <details>
                <summary>Certificado</summary>
                {e.impressao}
              </details>
            )}
          </>
        ) : (
          <p className={e?.espera ? "hint" : "wrong"} role="status">{e?.espera ? "O código está sendo gerado." : closed[e?.erro] || "O código expirou."}</p>
        )}
        {(b.celular?.ligado || e?.url) && <button className="quiet" onClick={b.closePhone}>{b.celular?.ligado ? "Desconectar" : "Cancelar"}</button>}
        {!b.celular?.ligado && !e?.url && !e?.espera && <button className="quiet" onClick={b.openPhone}>Gerar outro código</button>}
      </div>
    </div>
  );
}
