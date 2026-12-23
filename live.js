import { lessonContext } from "./study.js";
import { delivery, chunks } from "./delivery.js";
import { visible } from "./scene.js";
import { greeting } from "./profiles.js";
import {
  phase,
  timing,
  expiryMs,
  voiceContext,
  monitorLesson,
  untilAbort,
} from "./turn-state.js";
import { consume } from "./stream.js";
import { stepFeed } from "./step-feed.js";
import { director } from "./director.js";
export function connect(board, update, fail, book) {
  const pc = new RTCPeerConnection(),
    channel = pc.createDataChannel("oai-events");
  const camera = RTCRtpSender.getCapabilities("video")?.codecs.some(
    (c) => c.mimeType.toLowerCase() === "video/h264",
  )
    ? pc.addTransceiver("video", { direction: "sendonly" })
    : null;
  const ctx = new AudioContext(),
    analyser = ctx.createAnalyser(),
    gain = ctx.createGain();
  const samples = new Float32Array(1024),
    abort = new AbortController();
  let closed = false,
    stream,
    frame,
    heard = -Infinity;

  const opened = performance.now();
  let events = [],
    turn = 0,
    began = opened,
    voiceAt = 0,
    audioAt = 0,
    delegation = null,
    delegationTimer,
    drawingTurn = -1,
    disconnectTimer,
    loaded = false,
    waiting = false,
    lastFrame = 0,
    rtcLost = 0;
  function log(event, ms = 0, reason = "ok", status = 0) {
    if (!closed && events.length < 40)
      events.push({
        turn,
        event,
        ms,
        reason,
        status,
        at_ms: Math.round(performance.now() - opened),
      });
  }
  let sending = false,
    quiet = 0,
    cost = null;
  async function flush() {
    // The cost comes back with the measures, and is asked for even without them.
    if (!ticket || closed || sending || (!events.length && ++quiet % 3)) return;
    sending = true;
    const body = JSON.stringify({ ticket, events: events.splice(0) });
    try {
      // Preserve the batch until a successful response. Only session shutdown needs keepalive.
      for (let attempt = 0; attempt < 2 && !closed; attempt++) {
        try {
          const response = await fetch("/api/metrics", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body,
            signal: AbortSignal.any([abort.signal, AbortSignal.timeout(3600)]),
          });
          if (response.ok) cost?.server((await response.json().catch(() => null))?.custo);
          if (response.ok || response.status < 500) return;
        } catch {}
        if (!attempt && !closed)
          await new Promise((resolve) => setTimeout(resolve, 230));
      }
      log("metrics_gap");
    } finally {
      sending = false;
    }
  }
  const clock = setInterval(flush, 1800);
  const monitor = setInterval(async () => {
    if (closed || !ready) return;
    try {
      for (const stat of (await pc.getStats()).values())
        if (stat.type === "inbound-rtp" && stat.kind === "audio") {
          if (stat.jitter > 0.04) log("rtc_jitter", stat.jitter * 1000);
          if (stat.packetsLost > rtcLost)
            log("rtc_lost", 0, "network", stat.packetsLost - rtcLost);
          rtcLost = stat.packetsLost || 0;
        }
    } catch {}
  }, 5000);
  const unmonitor = monitorLesson(board, log);
  const speaker = delivery(board, send, log, update);
  let mutedForPause = false,
    chosenByHand,
    lastVoiceEnd = 0;
  // A touch silences what was being said about the other question. Whatever
  // comes of it, a lesson, a refusal or nothing, the sound comes back.
  function unmute() {
    if (!chosenByHand) return;
    clearTimeout(chosenByHand);
    chosenByHand = undefined;
    playbackPause(false);
  }
  function playbackPause(mute) {
    mutedForPause = mute;
    gain.gain.cancelScheduledValues(ctx.currentTime);
    gain.gain.setTargetAtTime(mute ? 0 : 1, ctx.currentTime, 0.008);
  }
  const receipts = new Map();
  const delegated = new Set();
  let lastCue = -Infinity,
    lastUser = -Infinity,
    lastFragmentAt = 0,
    leadSent = false,
    bridgeAt = 0,
    extraSpeechAt = -Infinity,
    voiceQueue,
    firstDraw = false,
    planTimer,
    studySignal;
  function onDraw(e) {
    if (closed || !turn || board.paused || firstDraw) return;
    if (![board.preview?.row?.turn, board.rows.at(-1)?.turn].includes(e.detail))
      return;
    firstDraw = true;
    log("first_draw", performance.now() - lastFragmentAt);
  }
  window.addEventListener("aula-drawn", onDraw);
  function opening() {
    if (
      closed ||
      !turn ||
      leadSent ||
      voiceAt ||
      loaded ||
      speaker.pending ||
      board.phase !== "planning" ||
      lastCue >= began ||
      book?.pages?.length ||
      book?.video
    )
      return;
    leadSent = true;
    log("voice_lead", performance.now() - lastFragmentAt);
    send(
      "Se este pedido é de explicação ou demonstração e ainda não começou, reformule o objetivo concreto do aluno em uma frase curta, sem fazer afirmações novas. Nada de confirmações ou promessas. Não diga o resultado nem descreva a tela. Não fale em pausas ou controles. Em seguida narre cada trecho recebido uma vez.",
    );
  }

  function onMediaError() {
    log("media_error", performance.now() - began, "image");
  }
  window.addEventListener("aula-media-error", onMediaError);
  // The last requests whose lesson was delivered and may still bring pictures.
  const trailing = [];
  let ticket,
    expiry,
    expiresAt,
    warning,
    idle,
    ready = false;
  function send(
    content,
    type = "session.instructions.append",
    id = type === "session.commentary.append" ? delegation : null,
  ) {
    if (closed || channel.readyState !== "open") return;
    if (
      type === "session.commentary.append" &&
      board.phase === "delivered" &&
      !content.includes("<say>")
    )
      content = "<say>" + content + "</say>";
    // Do not split the cue or change an instruction into silent context.
    const pieces =
      type === "session.thinking.append" ? chunks(content) : [content];
    if (type === "session.commentary.append") {
      lastCue = performance.now();
      clearTimeout(delegationTimer);
    }
    pieces.forEach((piece) => {
      const event_id = crypto.randomUUID();
      const actual = type;
      receipts.set(event_id, {
        time: performance.now(),
        type: actual,
        turn,
        step: board.step,
      });
      if (receipts.size > 96) receipts.delete(receipts.keys().next().value);
      channel.send(
        JSON.stringify({
          type: actual,
          event_id,
          delegation_id: id,
          content: piece,
        }),
      );
    });
  }
  function endStudy() {
    if (!studySignal) return;
    studySignal = null;
    if (book?.pending) {
      book.pending = "";
      book.redraw();
    }
  }
  function report(message) {
    if (!closed) update(message);
  }
  let lastRelease = -1;
  function releaseVoice(reason) {
    unmute();
    if (closed || board.phase === "paused" || speaker.pending) return;
    if (lastRelease === turn) return;
    lastRelease = turn;
    phase(board, "listening");
    clearTimeout(delegationTimer);
    log("voice_only", performance.now() - began, reason);
    const message =
      {
        timeout:
          "A verificação passou do tempo previsto. A pergunta e a lousa foram mantidas, e basta pedir para tentar de novo.",
        none: "A próxima etapa não chegou. Qual parte devo retomar?",
        unchanged:
          "Essa parte já estava na lousa. Quer que eu tente outra representação?",
        busy: "O serviço está ocupado no momento, e a pergunta foi mantida para uma nova tentativa.",
        size: "As imagens passaram do tamanho aceito. Selecione uma página de cada vez.",
        api: "O pedido falhou. A pergunta foi mantida, e basta pedir para tentar de novo.",
      }[reason] ||
      "O resultado não pôde ser confirmado, e a lousa continua como estava.";
    send(
      "Diga só pela voz o aviso a seguir, sem improvisar resultados nem delegar outra vez. <say>" +
        message +
        "</say>",
    );
  }
  function delegatedRequest(e) {
    const id = e.delegation?.id;
    if (!id || delegated.has(id) || e.delegation.target === "responses") return;
    delegated.add(id);
    log("delegation", performance.now() - began);
    send("", "session.thinking.append", id);
    if (e.offset_ms != null && e.offset_ms < lastUser - 600) return;
    if (speaker.pending) speaker.delegated();
    if (
      performance.now() - lastCue < 1200 ||
      speaker.pending ||
      ["paused", "presenting"].includes(board.phase)
    )
      return;
    delegation = id;
    if (loaded && turn && board.phase === "listening" && !speaker.pending) {
      return;
    }
    lesson.signalTurn();
    clearTimeout(delegationTimer);
    if (drawingTurn === turn || studySignal) return;
    const current = turn;
    delegationTimer = setTimeout(() => {
      if (
        !closed &&
        turn === current &&
        delegation === id &&
        board.phase !== "waiting" &&
        !loaded
      ) {
        if (board.phase === "planning") lesson.expire();
        else if (!voiceAt) releaseVoice("timeout");
      }
    }, timing.plan);
  }
  function ack(e) {
    const req = receipts.get(e.client_event_id);
    if (!req) return;
    receipts.delete(e.client_event_id);
    if (req.turn !== turn) return;
    if (req.type === "session.commentary.append" && req.step === board.step)
      speaker.acknowledge();
    log(
      req.type === "session.commentary.append" ? "cue_ack" : "context_ack",
      performance.now() - req.time,
    );
  }
  async function api(path, payload, signal) {
    const r = await fetch("/api/" + path, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ticket, turn, ...payload }),
      signal,
    });
    if (!r.ok) throw Error("material");
    return r.json();
  }
  const lesson = director(
    board,
    report,
    send,
    async (question, context, signal, preview) => {
      log("plan_wait", performance.now() - began);
      clearTimeout(planTimer);
      clearTimeout(delegationTimer);
      const since = performance.now();
      let timer;
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          if (studySignal === signal) {
            endStudy();
            log("material_cancel", performance.now() - since, "aborted");
          }
        },
        { once: true },
      );
      let selection = {};
      if (book) {
        if (book.pages.length || book.video) studySignal = signal;
        const lookup = AbortSignal.any([
          signal,
          AbortSignal.timeout(timing.selection),
        ]);
        try {
          selection = await untilAbort(
            book.consult(question, lookup, log, board.step),
            lookup,
          );
          lookup.throwIfAborted();
        } catch (e) {
          signal.throwIfAborted();
          if (!lookup.aborted) throw e;
          log("material_error", performance.now() - since, "timeout");
          selection = {
            handled: true,
            message:
              "A leitura passou do tempo previsto. Verifique em Fotos se a imagem está legível.",
          };
        }
      }
      signal.throwIfAborted();
      if (book && !selection.handled) {
        // Compared with the board, which is what the learner sees.
        selection.mudou = (board.tarefa?.id ?? null) !== (book.task?.id ?? null);
        lesson.turnTo(book.task);
      }
      if (!selection.material) endStudy();
      else {
        studySignal = signal;
        book.pending = selection.study?.solve
          ? "Resolvendo " +
            (selection.study.item
              ? "a questão " +
                selection.study.item +
                (selection.study.part ? " (" + selection.study.part + ")" : "")
              : "o exercício") +
            "…"
          : "Explicação em preparo";
        book.redraw();
      }
      // The planner gets its full budget after the requested pages are ready.
      timer = planTimer = setTimeout(
        () => {
          if (!signal.aborted) lesson.expire();
        },
        selection.material ? timing.study : timing.plan,
      );
      if (selection.handled)
        return {
          mode: "talk",
          rows: [],
          noBoard: true,
          handled: true,
          say: selection.message || "",
        };
      // Pictures may still arrive after the lesson itself.
      context = JSON.stringify({ ...JSON.parse(lessonContext(context, selection)), late: 1 });
      const task = new AbortController();
      const cancelTask = () => task.abort();
      signal.addEventListener("abort", cancelTask, { once: true });
      const transport = AbortSignal.any([
        task.signal,
        abort.signal,
        AbortSignal.timeout(timing.transport),
      ]);
      const response = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ticket,
          turn,
          question: selection.resolvedQuestion || question,
          context,
          photos: selection.photos,
          settings: { grade: book?.nivel || 0, sure: book?.certeza || 0 },
          stream: true,
          progressive: 1,
        }),
        signal: transport,
      });
      if (!response.ok) {
        log("stream_error", performance.now() - began, "api", response.status);
        // Finish the turn in the director first so its question survives even a terminal response.
        const code =
          response.status === 429
            ? (await response.json().catch(() => ({})))?.code
            : undefined;
        throw Object.assign(Error("plan"), { status: response.status, code });
      }
      let first = true,
        objectId,
        resolve,
        tailTimer;
      const committed = new Promise((done) => {
        resolve = done;
      });
      const receivedTurn = turn;
      const feed = stepFeed(cancelTask);
      const result = consume(
        response,
        (x) => {
          if (closed || objectId) return;
          if (x.nivel) book?.noticed(x.nivel, x.certeza);
          // A picture of the lesson. It is kept by the line it goes with, and that
          // line may be on the board already or still on its way.
          if (x.mode === "image") {
            if (/^data:image\/(?:jpeg|png|webp);base64,/.test(x.scene?.src || "") && typeof x.line === "string") {
              const scenes = (board.scenes ??= new Map());
              scenes.set(x.line, x.scene);
              // A long session does not keep every picture it ever had.
              if (scenes.size > 30) scenes.delete(scenes.keys().next().value);
              log("picture_shown", performance.now() - began);
              report();
            }
            return;
          }
          if (x.mode === "told") {
            const list = (v) => (Array.isArray(v) ? v.filter(Number.isInteger) : []);
            lesson.told(x.id, list(x.whole), list(x.answered));
            return;
          }
          // Still at work on what comes next: the wait starts again. It is there
          // for a connection that died, not for a solution being checked.
          if (x.mode === "pulse") {
            if (!tailTimer) return;
            clearTimeout(tailTimer);
            tailTimer = setTimeout(cancelTask, timing.reviewedTail);
            return;
          }
          if (x.mode === "step") {
            if (signal.aborted && !feed.started) return;
            const head = feed.accept(x);
            if (!head) {
              // Another passage of a lesson that is still being written. The
              // wait is counted from the last one that came.
              clearTimeout(tailTimer);
              tailTimer = setTimeout(cancelTask, timing.reviewedTail);
            }
            if (head) {
              // Once teaching starts an interruption freezes the cursor.
              // The remaining bounded request can only be used on resume.
              signal.removeEventListener("abort", cancelTask);
              tailTimer = setTimeout(cancelTask, timing.reviewedTail);
              log("preview", performance.now() - began);
              resolve(head);
            }
            return;
          }
          if (signal.aborted || feed.started) return;
          if (x.mode === "drawing") {
            drawingTurn = turn;
            clearTimeout(delegationTimer);
            if (performance.now() - lastFragmentAt > 650) opening();
            return;
          }
          if (x.mode === "opening") {
            // Keep the remainder of the same bounded stream available for an explicit resume.
            // Closing the session still aborts transport; the turn guard prevents stale paint.
            signal.removeEventListener("abort", cancelTask);
            log("preview", performance.now() - began);
            tailTimer = setTimeout(cancelTask, timing.tail);
            resolve({ ...x.head, tail: result.catch(() => null) });
            return;
          }
          if (first) {
            log("preview", performance.now() - began);
            first = false;
          }
          if (x.pendingMedia && ["mind", "text"].includes(x.row?.kind)) {
            objectId = crypto.randomUUID();
            signal.removeEventListener("abort", cancelTask);
            resolve({
              mode: x.mode,
              stage: x.stage,
              task: x.task,
              requiresChange: x.requiresChange,
              check: x.check,
              singleStep: true,
              rows: [{ ...x.row, mediaId: objectId }],
            });
          } else preview(x);
        },
        transport,
      )
        .then((plan) => {
          if (plan?.nivel) book?.noticed(plan.nivel, plan.certeza);
          if (feed.started) {
            feed.finish(plan);
            return plan;
          }
          if (!objectId) return plan;
          const index = board.rows.findIndex((r) => r.mediaId === objectId);
          const media = plan?.rows?.[0];
          if (closed || index < 0 || !media?.media) {
            log("media_dropped");
            return;
          }
          // Replace just this placeholder, never append to a new topic or speak a stale cue.
          const previous = board.rows[index];
          const next = { ...media, turn: previous.turn };
          board.rows[index] = next;
          if (board.pointer?.row === previous) board.pointer = null;
          log("media_ready");
          report();
        })
        .catch((err) => {
          if (feed.started) feed.fail();
          if (turn === receivedTurn && (!transport.aborted || !signal.aborted))
            log("stream_error", performance.now() - began, err.name);
          if (!objectId) throw err;
        })
        .finally(() => {
          clearTimeout(tailTimer);
          signal.removeEventListener("abort", cancelTask);
          // Pictures may still come by this way. The browser has few of them, so
          // only the last two lessons keep theirs.
          trailing.push(task);
          if (trailing.length > 2) trailing.shift().abort();
        });
      return await Promise.race([committed, result]);
    },
    {
      gradual: true,
      scroll: true,
      adaptive: true,
      visible,
      onVisible(ok, row) {
        if (ok) log("step_shown", performance.now() - lastFragmentAt, row.kind);
        log(
          ok === "review" ? "review_scroll" : ok ? "paint" : "offscreen",
          performance.now() - began,
          row.kind,
        );
      },
      onResult(outcome) {
        log("board_result", 0, outcome);
      },
      onDrawing() {
        log("drawing_step", performance.now() - began, "drawing");
      },
      onArchive() {
        log("archive", performance.now() - began);
      },
      deliver(text, step, done) {
        if (!closed) {
          if (lastCue < began) {
            if (audioAt) log("early_audio", performance.now() - audioAt);
            log("after_input", performance.now() - lastFragmentAt);
          }
          // Publish a bounded projection for each delivered step, including a resumed sequence.
          // The narrator never receives the key expected by the assessment.
          if (board.rows.length && !step.control && step.task !== "control") {
            send(voiceContext(board, step), "session.thinking.append");
            log("board_context");
          }
          const id = turn,
            queued = performance.now();
          const speak = () => {
            if (
              closed ||
              turn !== id ||
              (board.step !== step &&
                !step.control &&
                step.task !== "control") ||
              board.paused
            )
              return;
            const now = performance.now();
            // Live can add a bridge while the next row is being presented.
            // Let its last words finish before issuing the next narration.
            if (
              lastCue >= began &&
              now - extraSpeechAt < timing.bridgeSilence &&
              now - queued < timing.bridgeLimit
            ) {
              voiceQueue = setTimeout(speak, 65);
              return;
            }
            if (
              lastCue < began &&
              voiceAt &&
              (now - heard < 330 ||
                (bridgeAt && now - bridgeAt < 1120) ||
                (!audioAt && now - voiceAt < 900)) &&
              now - queued < 4800
            ) {
              voiceQueue = setTimeout(speak, 65);
              return;
            }
            speaker.cue(text, step, now - heard < 230, done);
          };
          clearTimeout(voiceQueue);
          speak();
        }
      },
      onSuspend() {
        speaker.suspend();
        log("suspended");
      },
      speaking: () => speaker.speaking,
      onAssent() {
        playbackPause(false);
        log("early_return");
      },
      onQuiet(plan) {
        unmute();
        if (plan.casual) return;
        if (plan.handled && delegation) {
          send(
            "O painel de fotos ou de configurações foi aberto na tela. Aguarde o aluno.",
            "session.thinking.append",
            delegation,
          );
          return;
        }
        if (plan.fallback) {
          releaseVoice(plan.reason || "fallback");
        } else if (!speaker.pending && !plan.handled && !plan.noBoard) {
          releaseVoice("none");
        } else phase(board, "listening");
      },
      // The voice says that preparation goes on while the new attempt runs.
      onAgain(reason) {
        unmute();
        if (closed) return false;
        endStudy();
        clearTimeout(planTimer);
        clearTimeout(delegationTimer);
        loaded = false;
        log("replan", performance.now() - began, reason);
        send(
          "Diga só pela voz a frase a seguir, sem adiantar conteúdo nem delegar outra vez. <say>Preciso de mais um instante para preparar isso direito.</say>",
        );
        return true;
      },
      onPause() {
        playbackPause(true);
        clearTimeout(delegationTimer);
      },
      coordinated: true,
      studying: () => !!studySignal,
      task: () => book?.task,
      hasMaterials: () => !!book?.pages.length || !!book?.video,
      onAnchor() {
        log("anchor", performance.now() - began);
      },
      onSpeech(delta) {
        if (!speaker.pending && loaded && /[\p{L}\p{N}]/u.test(delta))
          extraSpeechAt = performance.now();
        if (!voiceAt) {
          voiceAt = performance.now();
          log("transcript", voiceAt - began);
        }
        speaker.output(delta);
      },
      onFailure(e) {
        unmute();
        endStudy();
        clearTimeout(planTimer);
        log("stream_error", performance.now() - began, e.name, e.status);
        if (e.status === 403)
          return error(
            "A sessão expirou e pode ser retomada ligando o professor.",
          );
        if (
          e.status === 429 &&
          ["plan_limit", "attempt_limit"].includes(e.code)
        )
          return error(
            "O limite de pedidos desta sessão foi atingido. A aula continua do mesmo ponto quando o professor for ligado de novo.",
          );
        releaseVoice(
          e.status === 429 ? "busy" : e.status === 413 ? "size" : "api",
        );
      },
      onPlan(mode) {
        endStudy();
        clearTimeout(delegationTimer);
        clearTimeout(planTimer);
        loaded = true;
        unmute();
        log("ready", performance.now() - began);
        log("mode", performance.now() - began, mode);
        if (mode === "resume") log("resumed");
      },
    },
  );
  let resting = false,
    lastActivity = 0;
  function touch() {
    if (closed) return;
    if (resting) {
      resting = false;
      report("");
    }
    clearTimeout(idle);
    idle = setTimeout(() => {
      if (closed) return;
      // A failed turn with no sound is different from a student thinking.
      // Never keep a failed, unattended connection billing indefinitely.
      if (
        !audioAt &&
        (board.phase === "stalled" ||
          (board.phase === "listening" && lastRelease === turn))
      ) {
        error(
          "A sessão foi encerrada porque a voz não respondeu.",
        );
        return;
      }
      const onTask = ["paused", "waiting"].includes(board.phase);
      resting = true;
      log("idle_warning");
      report(
        onTask
          ? board.phase === "waiting"
            ? "A resposta pode ser dada quando quiser. Também é possível pedir uma pista."
            : "A aula está pausada e volta quando você disser “continue”."
          : "A aula está em espera e o uso da API continua sendo cobrado até o professor ser desligado.",
      );
      if (!onTask)
        idle = setTimeout(() => {
          if (closed) return;
          if (
            [
              "waiting",
              "paused",
              "planning",
              "speaking",
              "presenting",
            ].includes(board.phase)
          )
            touch();
          else
            error(
              "A aula foi encerrada por inatividade.",
            );
        }, timing.longRest - timing.pauseWarning);
    }, timing.pauseWarning);
  }
  function lifetime(expires) {
    const ms = expiryMs(expires);
    const minutes = Math.max(1, Math.round(ms / 60000));
    warning = setTimeout(
      () => {
        log("lesson_warning");
        report(
          "A sessão de voz está no fim do tempo permitido. Para retomar, ligue o professor e diga “continue”.",
        );
      },
      Math.max(0, ms - timing.warning),
    );
    expiry = setTimeout(
      () =>
        error(
          "A sessão de voz atingiu o limite de " +
            minutes +
            " minutos. Ligue o professor para retomar.",
        ),
      ms,
    );
  }
  function tick() {
    const now = performance.now();
    if (
      lastFrame &&
      now - lastFrame > 240 &&
      !document.hidden &&
      document.hasFocus()
    )
      log("frame_gap", now - lastFrame);
    lastFrame = now;
    if (now - lastFragmentAt > 1350) opening();
    if (
      !bridgeAt &&
      turn &&
      (firstDraw || leadSent) &&
      audioAt &&
      voiceAt &&
      !loaded &&
      !speaker.pending &&
      board.phase === "planning" &&
      now - lastFragmentAt > 4700 &&
      now - heard > 1250 &&
      now - lastFragmentAt < 9500 &&
      !book?.pages?.length &&
      !book?.video
    ) {
      bridgeAt = now;
      log("voice_bridge", now - lastFragmentAt);
      send(
        "Se ainda está na abertura e nenhum trecho foi recebido, indique brevemente qual grandeza ou relação precisamos verificar no enunciado. Uma frase nova, sem repetir a primeira, sem perguntas, sem resultado e sem falar da tela. Priorize o próximo trecho assim que chegar.",
      );
    }
    if (
      turn &&
      !waiting &&
      !audioAt &&
      board.phase !== "paused" &&
      board.phase !== "waiting" &&
      now - lastFragmentAt > 6500
    ) {
      waiting = true;
      log("silence", now - began);
    }
    analyser.getFloatTimeDomainData(samples);
    if (!mutedForPause && samples.some((x) => Math.abs(x) > 0.008)) {
      heard = now;
      if (voiceAt && !audioAt && turn) {
        audioAt = now;
        log("audio", now - began);
        log("first_sound", now - lastFragmentAt);
      }
      speaker.audio();
      if (now - lastActivity > 4000) {
        touch();
        lastActivity = now;
      }
    }
    if (performance.now() - heard < 350) lesson.play();
    else lesson.follow();
    frame = setTimeout(tick, 32);
  }
  function stop() {
    if (closed) return;
    log("closed", performance.now() - opened);
    clearTimeout(planTimer);
    speaker.suspend();
    speaker.close();
    clearTimeout(disconnectTimer);
    clearTimeout(voiceQueue);
    window.removeEventListener("aula-drawn", onDraw);
    clearTimeout(delegationTimer);
    clearInterval(clock);
    clearInterval(monitor);
    window.removeEventListener("aula-media-error", onMediaError);
    closed = true;
    cost?.ended();
    clearTimeout(expiry);
    clearTimeout(warning);
    clearTimeout(idle);
    lesson.close();
    unmonitor();
    book?.stop();
    if (ticket)
      fetch("/api/end", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticket, turn, events }),
        keepalive: true,
      })
        .then((r) => r.json())
        .then((x) => cost?.server(x?.custo))
        .catch(() => {});
    clearTimeout(timer);
    abort.abort();
    clearTimeout(frame);
    stream?.getTracks().forEach((t) => t.stop());
    remote.srcObject = null;
    ctx.close();
    if (channel.readyState === "open")
      channel.send(
        JSON.stringify({
          type: "session.close",
          event_id: crypto.randomUUID(),
        }),
      );
    if (channel.readyState === "open") {
      channel.onclose = () => pc.close();
      setTimeout(() => pc.close(), 4200);
    } else pc.close();
  }
  function error(reason) {
    if (!closed) {
      log(
        "session_error",
        performance.now() - opened,
        reason?.name || "network",
      );
      stop();
      fail(
        typeof reason === "string"
          ? reason
          : reason?.name === "NotAllowedError"
            ? "O navegador bloqueou o microfone. A permissão fica no ícone ao lado do endereço."
            : reason?.name === "NotFoundError"
              ? "Nenhum microfone foi encontrado."
              : "A conexão de voz falhou ou foi encerrada.",
      );
    }
  }
  const timer = setTimeout(error, 30000);
  channel.onclose = error;
  pc.onconnectionstatechange = () => {
    clearTimeout(disconnectTimer);
    if (pc.connectionState === "failed") error();
    if (pc.connectionState === "disconnected")
      disconnectTimer = setTimeout(() => {
        if (pc.connectionState === "disconnected") error();
      }, 4500);
  };
  const remote = new Audio();
  remote.muted = true;
  pc.ontrack = ({ track }) => {
    remote.srcObject = new MediaStream([track]);
    remote.play().catch(error);
    ctx
      .createMediaStreamSource(new MediaStream([track]))
      .connect(gain)
      .connect(analyser)
      .connect(ctx.destination);
  };
  channel.onmessage = ({ data }) => {
    const e = JSON.parse(data);
    if (closed) {
      if (e.type === "session.closed") {
        cost?.used(e.usage?.seconds);
        pc.close();
      }
      return;
    }

    if (e.type === "session.started" && !ready) {
      ready = true;
      cost?.began();
      log("connected", performance.now() - opened);
      book?.start(
        api,
        (s) => send(s, "session.thinking.append"),
        async (track) => {
          if (!camera || camera.currentDirection !== "sendonly") {
            if (track) throw Error("H264");
            return;
          }
          await camera.sender.replaceTrack(track);
          cost?.film(!!track);
          if (!closed) touch();
        },
        () => {
          if (studySignal) {
            clearTimeout(delegationTimer);
            delegation = null;
            loaded = true;
          }
          lesson.changeMaterial();
        },
      );
      if (book)
        book.ask = (text) => {
          if (closed || !ready) return false;
          const end = Math.max(lastUser, lastVoiceEnd) + 400;
          channel.onmessage({ data: JSON.stringify({ type: "session.input_transcript.delta", delta: text, start_ms: end - 300, end_ms: end, event_id: "tela-" + crypto.randomUUID(), tela: true }) });
          // What was being said about the other question stops here.
          clearTimeout(chosenByHand);
          playbackPause(true);
          chosenByHand = setTimeout(unmute, 9000);
          return true;
        };
      if (board.rows.length) {
        board.paused = false;
        report();
      }
      clearTimeout(timer);
      touch();
      lifetime(e.session?.expires_at ?? expiresAt);
      const reconnect =
        board.pending.length ||
        board.rows.length ||
        board.history.length ||
        board.trail?.length;
      if (reconnect) {
        send(voiceContext(board), "session.thinking.append");
        log("board_context");
      }
      send(
        reconnect
          ? "Pergunte se o aluno quer continuar a explicação anterior ou mudar de assunto."
          : greeting(),
      );
    }
    if (e.type === "session.usage.updated") {
      log("usage", 1000 * (e.usage?.seconds || 0));
      cost?.used(e.usage?.seconds);
      return;
    }
    if (e.type === "session.closed") {
      cost?.used(e.usage?.seconds);
      return error();
    }
    if (e.type === "error") {
      const detail = e.error || {};
      log("api_error", performance.now() - began, detail.type);
      if (
        !ready ||
        /authenticat|quota|invalid_api_key|session_expired|server_error|billing|rate_limit/.test(
          [detail.type, detail.code].join(" "),
        )
      )
        return error();
      const sent = receipts.get(detail.client_event_id);
      receipts.delete(detail.client_event_id);
      if (
        sent?.turn === turn &&
        sent.type === "session.commentary.append" &&
        sent.step === board.step &&
        speaker.pending
      )
        speaker.rejected();
      return;
    }
    if (e.type === "session.delegation.created") return delegatedRequest(e);
    if (e.type?.endsWith(".appended")) return ack(e);
    if (e.type === "session.input_transcript.delta") {
      lastUser = Math.max(lastUser, e.end_ms || 0);
      lastFragmentAt = performance.now();
      if (
        !mutedForPause &&
        lastFragmentAt - heard < 180 &&
        /[\p{L}\p{N}]/u.test(e.delta || "")
      ) {
        // Also duck the tail of an opening when the student adds another clause.
        gain.gain.cancelScheduledValues(ctx.currentTime);
        gain.gain.setTargetAtTime(0, ctx.currentTime, 0.009);
        gain.gain.setTargetAtTime(1, ctx.currentTime + 0.32, 0.035);
      }
      touch();
    }
    if (e.type === "session.output_transcript.delta") {
      lastVoiceEnd = Math.max(lastVoiceEnd, e.end_ms || 0);
      if (mutedForPause) return;
      touch();
    }
    if (lesson.input(e)) {
      if (mutedForPause) playbackPause(false);
      if (turn && !loaded) log("abort", performance.now() - began, "aborted");
      turn++;
      speaker.cancel();
      clearTimeout(voiceQueue);
      bridgeAt = 0;
      extraSpeechAt = -Infinity;
      leadSent = firstDraw = false;
      if (turn > 1) {
        clearTimeout(delegationTimer);
        delegation = null;
        lastCue = -Infinity;
      }
      began = performance.now();
      loaded = waiting = false;
      voiceAt = audioAt = 0;
      log("input");
    }
    if (
      e.type === "session.input_transcript.delta" ||
      e.type === "session.output_transcript.delta"
    ) {
      const event = e.type.startsWith("session.input")
        ? "input_delta"
        : "output_delta";
      if (events.length < 38)
        events.push({
          event,
          turn,
          at_ms: performance.now() - opened,
          start_ms: e.start_ms,
          end_ms: e.end_ms,
        });
    }
  };
  async function start() {
    await ctx.resume();
    if (closed) return;
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true },
    });
    if (closed) return stream.getTracks().forEach((t) => t.stop());
    log("mic", performance.now() - opened);
    pc.addTrack(stream.getAudioTracks()[0], stream);
    tick();
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const r = await fetch("/api/live", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sdp: offer.sdp, settings: { grade: book?.nivel || 0, sure: book?.certeza || 0 } }),
      signal: abort.signal,
    });
    if (
      !r.ok &&
      (
        await r
          .clone()
          .json()
          .catch(() => ({}))
      ).code === "credit_balance_exhausted"
    )
      return error(
        "O saldo da conta na OpenAI acabou e precisa ser recarregado para iniciar a aula.",
      );
    if ([401, 503].includes(r.status) && book) {
      book.keyRefused = true;
      void book.loadConfig();
    }
    if (!r.ok)
      return error(
        {
          401: "A OpenAI recusou a chave em uso, que pode ser trocada em Configurações.",
          403: "A conta da OpenAI não tem acesso ao modelo de voz selecionado.",
          404: "A conta da OpenAI não tem acesso ao modelo de voz selecionado.",
          429: "O limite de uso foi atingido. Tente de novo em um minuto.",
          503: "A chave da OpenAI ainda não foi informada.",
        }[r.status] ||
          "A sessão de voz não pôde ser aberta (HTTP " + r.status + ").",
      );
    const result = await r.json();
    ticket = result.ticket;
    cost = book?.custo?.open(result);
    expiresAt = result.expires_at;
    if (closed) {
      fetch("/api/end", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ticket }),
        keepalive: true,
      }).catch(() => {});
      return;
    }
    await pc.setRemoteDescription({
      type: "answer",
      sdp: result.sdp,
    });
  }
  start().catch(error);
  return stop;
}
