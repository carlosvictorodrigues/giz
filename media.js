const agent = { "User-Agent": "GizLousa/1.0 (educational use)" };
async function wiki(url, signal) {
  const r = await fetch(url, {
    headers: agent,
    signal: AbortSignal.any([signal, AbortSignal.timeout(6500)]),
  });
  if (!r.ok) throw Error("wikimedia");
  return r.json();
}
const plain = (s) =>
  s
    ?.replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 100);
export async function reference(topic, signal, languages = ["en", "pt"]) {
  if (!/^[\p{L}\p{M}\d ()'-]{2,80}$/u.test(topic)) throw Error("topic");
  for (const language of languages) {
    try {
      const summary = await wiki(
        "https://" +
          language +
          ".wikipedia.org/api/rest_v1/page/summary/" +
          encodeURIComponent(topic.replaceAll(" ", "_")),
        signal,
      );
      const image = new URL(summary.originalimage.source);
      if (!image.pathname.includes("/commons/")) continue;
      const name = decodeURIComponent(
        image.pathname
          .split("/")
          .at(image.pathname.includes("/thumb/") ? -2 : -1),
      );
      if (!/\.(png|jpe?g|webp)$/i.test(name)) continue;
      const url =
        "https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url%7Cextmetadata&iiurlwidth=960&titles=" +
        encodeURIComponent("File:" + name);
      const info = Object.values((await wiki(url, signal)).query.pages)[0]
        .imageinfo[0];
      const meta = info.extmetadata;
      const author = plain(meta.Artist?.value),
        license = plain(meta.LicenseShortName?.value);
      if (
        !author ||
        !license ||
        !/^https:\/\/commons\.wikimedia\.org\//.test(info.descriptionurl) ||
        !/^https:\/\/(upload|thumb)\.wikimedia\.org\//.test(info.thumburl)
      )
        continue;
      return { src: info.thumburl, url: info.descriptionurl, author, license };
    } catch {
      if (signal.aborted) throw Error("aborted");
    }
  }
  throw Error("not-found");
}
export async function material(row, call, signal) {
  const topic = row.labels[0]?.replaceAll(":", " ");
  if (
    !topic ||
    topic.length > 160 ||
    /[@:<>]|\d{5}|\b(alun[oa]|meu|minha|nome|endereço|escola|telefone|cpf|nude|nudez|sangue|sexo|violência|criança|student|private|naked|blood|explicit)\b/i.test(
      topic,
    )
  )
    throw Error("unsafe");
  if (row.kind === "photo") {
    const media = await reference(topic, signal);
    const result = await call(
      "moderations",
      {
        model: "omni-moderation-latest",
        input: [{ type: "image_url", image_url: { url: media.src } }],
      },
      4000,
    );
    if (result.results?.[0]?.flagged !== false) throw Error("moderation");
    // Checagem do arquivo antes de mostrá-lo. URL verificada por reference.
    const image = await fetch(media.src, {
      headers: agent,
      redirect: "error",
      signal,
    });
    const type = image.headers.get("content-type")?.split(";")[0];
    if (
      !image.ok ||
      !/^image\/(jpeg|png|webp)$/.test(type) ||
      Number(image.headers.get("content-length")) > 4000000
    )
      throw Error("image");
    const bytes = Buffer.from(await image.arrayBuffer());
    if (!bytes.length || bytes.length > 4000000) throw Error("image");
    media.src = "data:" + type + ";base64," + bytes.toString("base64");
    return media;
  }
  const d = await call(
    "images/generations",
    {
      model: "gpt-image-2.5-flare",
      prompt:
        "Ilustração didática científica precisa para ensino fundamental e médio, fundo branco. Sem texto, pessoas, marcas, nudez, violência nem conteúdo gráfico. Tema escolar: " +
        topic,
      size: "1024x1024",
      quality: "low",
      n: 1,
    },
    22000,
  );
  const bytes = d.data?.[0]?.b64_json;
  if (!bytes || bytes.length > 9000000 || !/^([A-Za-z0-9+/]+=*)$/.test(bytes))
    throw Error("image");
  return {
    src: "data:image/png;base64," + bytes,
    author: "Ilustração gerada por IA",
  };
}
