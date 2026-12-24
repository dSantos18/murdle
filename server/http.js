import { createHash } from "node:crypto";
import { criarServicoSala, ErroSala } from "./sala.js";

const MAX_CORPO = 8 * 1024;
const JANELA_SEGUNDOS = 10 * 60;
// Por IP e janela. A família costuma sair pelo mesmo IP, daí a folga na entrada.
const LIMITES = { criar: 10, entrar: 40 };

function responder(corpo, status = 200) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

const lerToken = (req) => /^Bearer (\S+)$/.exec(req.headers.get("authorization") ?? "")?.[1];

async function lerCorpo(req) {
  if (!req.headers.get("content-type")?.startsWith("application/json")) {
    throw new ErroSala(415, "formato", "Envie JSON.");
  }
  const texto = await req.text();
  if (Buffer.byteLength(texto) > MAX_CORPO) throw new ErroSala(413, "tamanho", "Requisição grande demais.");
  try {
    const corpo = JSON.parse(texto);
    if (corpo && typeof corpo === "object") return corpo;
  } catch { /* cai no erro abaixo */ }
  throw new ErroSala(400, "invalido", "JSON inválido.");
}

// `obterRepo` é chamado a cada requisição para que falta de configuração vire 503, sem derrubar a função
export function criarHandlers(obterRepo, opcoes) {
  async function limitar(repo, acao, req) {
    // Na Vercel estes cabeçalhos são definidos pela plataforma
    const ip = req.headers.get("x-real-ip") ?? req.headers.get("x-forwarded-for")?.split(",")[0].trim() ?? "local";
    const origem = createHash("sha256").update(ip).digest("hex").slice(0, 32);
    if ((await repo.contar(`${acao}:${origem}`, JANELA_SEGUNDOS)) > LIMITES[acao]) {
      throw new ErroSala(429, "limite", "Muitas tentativas. Aguarde alguns minutos.");
    }
  }

  const proteger = (tratar) => async (req) => {
    try {
      return await tratar(req);
    } catch (erro) {
      if (erro instanceof ErroSala) return responder({ erro: erro.codigo, mensagem: erro.message }, erro.status);
      console.error("Falha na sala:", erro?.message);
      return responder({ erro: "indisponivel", mensagem: "Serviço indisponível. Tente novamente." }, 503);
    }
  };

  return {
    // Consulta periódica: devolve só a versão quando o cliente já está em dia
    GET: proteger(async (req) => {
      const { searchParams } = new URL(req.url, "http://local");
      const sala = await criarServicoSala(obterRepo()).ver({ pin: searchParams.get("pin"), token: lerToken(req) });
      if (searchParams.get("versao") === String(sala.versao)) return responder({ versao: sala.versao });
      return responder({ sala });
    }),

    POST: proteger(async (req) => {
      const corpo = await lerCorpo(req);
      const repo = obterRepo();
      const servico = criarServicoSala(repo, opcoes);
      const { acao, pin } = corpo;
      const token = lerToken(req);
      switch (acao) {
        case "criar":
          await limitar(repo, acao, req);
          return responder(await servico.criar(corpo), 201);
        case "entrar":
          await limitar(repo, acao, req);
          return responder(await servico.entrar(corpo));
        case "configurar":
          return responder({ sala: await servico.configurar({ pin, token, config: corpo.config }) });
        case "iniciar":
          return responder({ sala: await servico.iniciar({ pin, token }) });
        case "acusar":
          return responder({ sala: await servico.acusar({ pin, token, acusacao: corpo.acusacao }) });
        case "encerrar":
          return responder({ sala: await servico.encerrar({ pin, token }) });
        case "revelar":
          return responder({ sala: await servico.revelar({ pin, token, gabarito: corpo.gabarito }) });
        case "reiniciar":
          return responder({ sala: await servico.reiniciar({ pin, token, config: corpo.config }) });
        case "excluir":
          await servico.excluir({ pin, token });
          return responder({ excluida: true });
        default:
          throw new ErroSala(400, "invalido", "Ação desconhecida.");
      }
    }),
  };
}
