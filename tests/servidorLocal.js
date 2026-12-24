// Vite + API da sala com repositório em memória. Só para teste manual e de navegador.
import { createServer } from "vite";
import { criarHandlers } from "../server/http.js";
import { criarRepositorioMemoria } from "./repositorioMemoria.js";

const repo = criarRepositorioMemoria();
const handlers = criarHandlers(() => repo);

async function api(req, res) {
  const partes = [];
  for await (const parte of req) partes.push(parte);
  const resposta = await handlers[req.method === "POST" ? "POST" : "GET"](
    new Request(`http://local${req.originalUrl}`, {
      method: req.method,
      headers: req.headers,
      body: req.method === "POST" ? Buffer.concat(partes) : undefined,
    }),
  );
  res.writeHead(resposta.status, Object.fromEntries(resposta.headers));
  res.end(await resposta.text());
}

const servidor = await createServer({
  server: { port: Number(process.env.PORT ?? 5173), host: process.env.HOST },
  plugins: [{ name: "api-sala", configureServer(s) { s.middlewares.use("/api/sala", api); } }],
});
await servidor.listen();
servidor.printUrls();
