const $ = (s) => document.querySelector(s),
  video = $("video"),
  statusEl = $("#status"),
  output = $("output");
let token = location.hash.slice(1) || sessionStorage.getItem("pair"),
  socket,
  stream,
  frame,
  ack,
  generation = 0,
  busy = false;
history.replaceState(null, "", "/");
function state() {
  const enabled = socket?.readyState === 1 && socket.linked && !busy;
  for (const b of document.querySelectorAll("button:not(#off)"))
    b.disabled = !enabled;
  $("#on").hidden = $("#gallery").hidden = !!stream;
  $("#off").hidden = video.hidden = !stream;
  $("#photo").textContent = stream
    ? "Salvar foto"
    : "Tirar foto";
}
function stop() {
  generation++;
  clearInterval(frame);
  stream?.getTracks().forEach((t) => t.stop());
  stream = null;
  video.srcObject = null;
  if (socket?.readyState === 1 && socket.linked) socket.send("stop");
  state();
}
function connect() {
  if (!token) {
    statusEl.textContent = "É preciso ler um novo código na tela da aula";
    return;
  }
  if (socket && socket.readyState < 2) return;
  const s = (socket = new WebSocket("wss://" + location.host + "/send"));
  s.onopen = () => s.send(token);
  s.onmessage = (e) => {
    const msg = JSON.parse(e.data);
    if (msg.linked) {
      sessionStorage.setItem("pair", (token = msg.linked));
      statusEl.textContent = "Conectado à aula";
      s.linked = true;
      state();
    }
    if (msg.result === "stop") {
      stop();
      output.textContent = "A filmagem foi encerrada.";
    } else if (msg.result || msg.error) ack?.(msg.result === "ok");
  };
  s.onclose = (e) => {
    if (s !== socket) return;
    stop();
    ack?.(false);
    statusEl.textContent = "Sem conexão com a aula";
    if (e.code === 4003) {
      token = null;
      sessionStorage.removeItem("pair");
    } else if (document.visibilityState === "visible")
      setTimeout(connect, 3000);
  };
}
async function encode(source, limit, quality) {
  const w = source.videoWidth || source.width,
    h = source.videoHeight || source.height;
  if (!w || !h) throw Error();
  const c = document.createElement("canvas"),
    ratio = Math.min(1, limit / Math.max(w, h));
  c.width = w * ratio;
  c.height = h * ratio;
  c.getContext("2d").drawImage(source, 0, 0, c.width, c.height);
  const blob = await new Promise((ok) => c.toBlob(ok, "image/jpeg", quality));
  if (!blob) throw Error();
  return blob;
}
async function upload(files) {
  busy = true;
  state();
  try {
    let n = 0;
    for (const f of files) {
      output.textContent =
        "Enviando a foto " + ++n + " de " + files.length;
      const image = f === video ? video : await createImageBitmap(f);
      const blob = await encode(image, 2100, 0.89);
      image.close?.();
      if (blob.size > 2700000) throw Error();
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(Error()), 15000);
        ack = (ok) => {
          clearTimeout(timer);
          ack = null;
          ok ? resolve() : reject(Error());
        };
        socket.send(new Blob([new Uint8Array([1]), blob]));
      });
      const img = new Image();
      img.src = URL.createObjectURL(blob);
      img.onload = () => URL.revokeObjectURL(img.src);
      $("#thumbs").append(img);
    }
    output.textContent =
      n === 1 ? "A foto foi recebida." : "As " + n + " fotos foram recebidas.";
  } catch {
    output.textContent =
      "O envio falhou. Verifique a conexão e o limite de 12 fotos.";
  } finally {
    busy = false;
    state();
  }
}
$("#photo").onclick = () => (stream ? upload([video]) : $("#snap").click());
$("#gallery").onclick = () => $("#pick").click();
for (const el of document.querySelectorAll("input"))
  el.onchange = () => {
    const files = [...el.files];
    el.value = "";
    if (files.length) upload(files);
  };
$("#off").onclick = () => {
  stop();
  output.textContent = "A filmagem foi encerrada.";
};
$("#on").onclick = async () => {
  const id = ++generation;
  try {
    const media = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: { ideal: "environment" },
        width: { ideal: 1280 },
        height: { ideal: 960 },
      },
      audio: false,
    });
    if (id !== generation) return media.getTracks().forEach((t) => t.stop());
    stream = media;
    video.srcObject = media;
    state();
    await video.play();
    if (id !== generation) return;
    media.getVideoTracks()[0].onended = stop;
    socket.send("live");
    output.textContent = "O vídeo está sendo transmitido para a aula.";
    let sending = false;
    frame = setInterval(async () => {
      if (sending || socket.bufferedAmount > 250000 || busy) return;
      sending = true;
      try {
        const blob = await encode(video, 1120, 0.73);
        if (id === generation && blob.size < 395000)
          socket.send(new Blob([new Uint8Array([2]), blob]));
      } catch {
        stop();
      } finally {
        sending = false;
      }
    }, 200);
  } catch {
    stop();
    output.textContent =
      "A câmera não pôde ser aberta. Verifique a permissão do navegador.";
  }
};
document.onvisibilitychange = () => {
  if (document.hidden) stop();
  else connect();
};
window.onpagehide = () => {
  stop();
  socket?.close();
};
window.onpageshow = connect;
connect();
