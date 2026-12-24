import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

/*
 * Regras da sala. Não conhece HTTP nem banco: recebe um repositório com
 *   criar(pin, sala)            → true | false (já existe)
 *   obter(pin)                  → sala | null
 *   trocar(pin, versao, sala)   → "ok" | "conflito" | "ausente"
 *   excluir(pin)                → remove a sala, se existir
 *
 * Fases: lobby → jogando → encerrada → revelada → lobby (nova rodada, mesmos jogadores).
 */

export const MAX_JOGADORES = 12;
export const MIN_JOGADORES = 2;
export const MAX_APELIDO = 20;
export const MAX_NOME = 30;
const TENTATIVAS_PIN = 10;
const TENTATIVAS_TROCA = 20;

export class ErroSala extends Error {
  constructor(status, codigo, mensagem) {
    super(mensagem);
    this.status = status;
    this.codigo = codigo;
  }
}

const invalido = (mensagem) => new ErroSala(400, "invalido", mensagem);
const conflito = (codigo, mensagem) => new ErroSala(409, codigo, mensagem);
// Mesma resposta para sala inexistente e token errado: não revela quais PINs existem
const semSessao = () => new ErroSala(401, "sessao_invalida", "Sala encerrada ou sessão expirada.");

const resumo = (token) => createHash("sha256").update(token).digest("hex");
const novoToken = () => randomBytes(32).toString("base64url");

function confere(token, hash) {
  return timingSafeEqual(Buffer.from(resumo(token), "hex"), Buffer.from(hash, "hex"));
}

// ── Validação de entrada ──

function limparTexto(valor, max, campo) {
  if (typeof valor !== "string" || valor.length > max * 4) throw invalido(`${campo}: texto inválido.`);
  const texto = valor.normalize("NFC").replace(/\s+/g, " ").replace(/\p{C}/gu, "").trim();
  if (!texto) throw invalido(`${campo}: preencha o campo.`);
  if ([...texto].length > max) throw invalido(`${campo}: use até ${max} caracteres.`);
  return texto;
}

function validarPin(pin) {
  if (typeof pin !== "string" || !/^\d{6}$/.test(pin)) throw invalido("O PIN tem 6 dígitos.");
  return pin;
}

function validarConfig(config) {
  const categoria = (chave, campo) => {
    const lista = config?.[chave];
    if (!Array.isArray(lista) || lista.length !== 3) throw invalido(`${campo}: informe 3 nomes.`);
    const nomes = lista.map((v) => limparTexto(v, MAX_NOME, campo).toLocaleUpperCase("pt-BR"));
    if (new Set(nomes).size !== 3) throw invalido(`${campo}: os nomes não podem se repetir.`);
    return nomes;
  };
  return {
    suspeitos: categoria("suspeitos", "Suspeitos"),
    armas: categoria("armas", "Armas"),
    locais: categoria("locais", "Locais"),
  };
}

function validarTrio(trio) {
  const indice = (v) => Number.isInteger(v) && v >= 0 && v < 3;
  if (!indice(trio?.suspeito) || !indice(trio?.arma) || !indice(trio?.local)) {
    throw invalido("Escolha um suspeito, uma arma e um local.");
  }
  return { suspeito: trio.suspeito, arma: trio.arma, local: trio.local };
}

const mesmoTrio = (a, b) => a.suspeito === b.suspeito && a.arma === b.arma && a.local === b.local;

// ── Autorização e visão ──

function autenticar(sala, token) {
  if (!sala || typeof token !== "string" || !token || token.length > 200) throw semSessao();
  if (confere(token, sala.hashAnfitriao)) {
    return { papel: "anfitriao", jogador: sala.jogadores.find((j) => j.anfitriao) };
  }
  const jogador = sala.jogadores.find((j) => confere(token, j.hash));
  if (!jogador) throw semSessao();
  return { papel: "jogador", jogador };
}

function exigirPapel(sessao, papel) {
  if (sessao.papel !== papel) throw new ErroSala(403, "sem_permissao", "Ação não permitida para esta sessão.");
}

function montarResultado(sala) {
  const avaliados = sala.jogadores.filter((j) => j.acusacao).map((j) => {
    const acertos = {
      suspeito: j.acusacao.suspeito === sala.gabarito.suspeito,
      arma: j.acusacao.arma === sala.gabarito.arma,
      local: j.acusacao.local === sala.gabarito.local,
    };
    const total = Object.values(acertos).filter(Boolean).length;
    return { id: j.id, apelido: j.apelido, acusacao: j.acusacao, acertos, total, venceu: total === 3 };
  });
  return {
    gabarito: sala.gabarito,
    avaliados: avaliados.sort((a, b) => b.total - a.total),
    naoEntregues: sala.jogadores.filter((j) => !j.acusacao).map(({ id, apelido }) => ({ id, apelido })),
  };
}

// Lista explícita de campos públicos: segredo e hashes nunca passam daqui.
// Acusações alheias só saem depois do encerramento, quando ninguém mais pode enviar.
function montarVisao(sala, jogador) {
  return {
    pin: sala.pin,
    versao: sala.versao,
    fase: sala.fase,
    rodada: sala.rodada ?? 1,
    config: sala.config,
    eu: {
      id: jogador.id,
      apelido: jogador.apelido,
      anfitriao: jogador.anfitriao,
      acusacao: jogador.acusacao,
    },
    jogadores: sala.jogadores.map((j) => ({
      id: j.id, apelido: j.apelido, anfitriao: j.anfitriao, entregou: j.acusacao !== null,
    })),
    entregas: sala.fase === "encerrada" || sala.fase === "revelada"
      ? sala.jogadores.map(({ id, apelido, acusacao }) => ({ id, apelido, acusacao }))
      : null,
    resultado: sala.fase === "revelada" ? montarResultado(sala) : null,
  };
}

function novoJogador(apelido, token, anfitriao) {
  return { id: randomBytes(6).toString("hex"), apelido, hash: resumo(token), anfitriao, acusacao: null };
}

const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

export function criarServicoSala(repo, { gerarPin = () => String(randomInt(1_000_000)).padStart(6, "0") } = {}) {
  // Relê e reaplica a mudança enquanto outra escrita vencer a disputa.
  // `mudar` altera a cópia recebida, ou devolve false quando não há nada a gravar.
  async function atualizar(pin, erroAusente, mudar) {
    for (let i = 0; i < TENTATIVAS_TROCA; i++) {
      const sala = await repo.obter(pin);
      if (!sala) throw erroAusente();
      const lida = sala.versao;
      if (mudar(sala) === false) return sala;
      sala.versao = lida + 1;
      const situacao = await repo.trocar(pin, lida, sala);
      if (situacao === "ok") return sala;
      if (situacao === "ausente") throw erroAusente();
      await espera(randomInt(5, 20 + i * 10));
    }
    throw new ErroSala(503, "ocupado", "Sala ocupada. Tente novamente.");
  }

  async function agir(pin, token, papel, mudar) {
    validarPin(pin);
    let jogadorId;
    const sala = await atualizar(pin, semSessao, (atual) => {
      const sessao = autenticar(atual, token);
      exigirPapel(sessao, papel);
      jogadorId = sessao.jogador.id;
      return mudar(atual, sessao.jogador);
    });
    return montarVisao(sala, sala.jogadores.find((j) => j.id === jogadorId));
  }

  return {
    async criar({ apelido, config }) {
      const tokenJogador = novoToken();
      const tokenAnfitriao = novoToken();
      const anfitriao = novoJogador(limparTexto(apelido, MAX_APELIDO, "Apelido"), tokenJogador, true);
      const base = {
        esquema: 1,
        versao: 1,
        fase: "lobby",
        config: validarConfig(config),
        segredo: randomBytes(32).toString("hex"),
        hashAnfitriao: resumo(tokenAnfitriao),
        jogadores: [anfitriao],
        gabarito: null,
      };
      for (let i = 0; i < TENTATIVAS_PIN; i++) {
        const sala = { pin: gerarPin(), ...base };
        if (await repo.criar(sala.pin, sala)) {
          return { pin: sala.pin, tokenJogador, tokenAnfitriao, sala: montarVisao(sala, anfitriao) };
        }
      }
      throw new ErroSala(503, "sem_pin", "Não foi possível gerar um PIN. Tente novamente.");
    },

    /*
     * `chave` é um segredo aleatório do aparelho. O token deriva dela e do segredo da
     * sala, então repetir a entrada após falha de rede devolve o mesmo jogador.
     */
    async entrar({ pin, apelido, chave }) {
      validarPin(pin);
      if (typeof chave !== "string" || !/^[0-9a-f]{32}$/.test(chave)) throw invalido("Chave de entrada inválida.");
      const nome = limparTexto(apelido, MAX_APELIDO, "Apelido");
      const ausente = () => new ErroSala(404, "sala_ausente", "Sala não encontrada. Confira o PIN.");
      const comparavel = (v) => v.toLocaleLowerCase("pt-BR");
      let token;
      const sala = await atualizar(pin, ausente, (atual) => {
        token = createHmac("sha256", atual.segredo).update(chave).digest("base64url");
        if (atual.jogadores.some((j) => confere(token, j.hash))) return false;
        if (atual.fase !== "lobby") throw conflito("ja_iniciada", "A partida desta sala já começou.");
        if (atual.jogadores.length >= MAX_JOGADORES) throw conflito("sala_cheia", "A sala está cheia.");
        if (atual.jogadores.some((j) => comparavel(j.apelido) === comparavel(nome))) {
          throw conflito("apelido_em_uso", "Este apelido já está em uso na sala.");
        }
        atual.jogadores.push(novoJogador(nome, token, false));
      });
      return { pin, tokenJogador: token, sala: montarVisao(sala, autenticar(sala, token).jogador) };
    },

    async ver({ pin, token }) {
      validarPin(pin);
      const sala = await repo.obter(pin);
      return montarVisao(sala, autenticar(sala, token).jogador);
    },

    configurar({ pin, token, config }) {
      const nova = validarConfig(config);
      return agir(pin, token, "anfitriao", (sala) => {
        if (sala.fase !== "lobby") throw conflito("fase", "Os nomes só mudam antes do início.");
        sala.config = nova;
      });
    },

    iniciar({ pin, token }) {
      return agir(pin, token, "anfitriao", (sala) => {
        if (sala.fase !== "lobby") return false;
        if (sala.jogadores.length < MIN_JOGADORES) {
          throw conflito("poucos_jogadores", `São necessários ao menos ${MIN_JOGADORES} jogadores.`);
        }
        sala.fase = "jogando";
      });
    },

    acusar({ pin, token, acusacao }) {
      const trio = validarTrio(acusacao);
      return agir(pin, token, "jogador", (sala, jogador) => {
        if (jogador.acusacao) {
          if (mesmoTrio(jogador.acusacao, trio)) return false;
          throw conflito("ja_acusou", "Sua dedução já foi enviada e não pode mudar.");
        }
        if (sala.fase !== "jogando") throw conflito("fase", "A sala não está recebendo deduções.");
        jogador.acusacao = trio;
      });
    },

    encerrar({ pin, token }) {
      return agir(pin, token, "anfitriao", (sala) => {
        if (sala.fase === "lobby") throw conflito("fase", "A partida ainda não começou.");
        if (sala.fase !== "jogando") return false;
        sala.fase = "encerrada";
      });
    },

    revelar({ pin, token, gabarito }) {
      const trio = validarTrio(gabarito);
      return agir(pin, token, "anfitriao", (sala) => {
        if (sala.fase === "revelada") {
          if (mesmoTrio(sala.gabarito, trio)) return false;
          throw conflito("ja_revelada", "O gabarito já foi revelado e não pode mudar.");
        }
        if (sala.fase !== "encerrada") throw conflito("fase", "Encerre a partida antes de informar o gabarito.");
        sala.gabarito = trio;
        sala.fase = "revelada";
      });
    },

    // Novo caso na mesma sala: mantém os jogadores e volta ao lobby
    reiniciar({ pin, token, config }) {
      const nova = validarConfig(config);
      return agir(pin, token, "anfitriao", (sala) => {
        if (sala.fase !== "revelada") throw conflito("fase", "Revele o resultado antes de jogar de novo.");
        sala.fase = "lobby";
        sala.rodada = (sala.rodada ?? 1) + 1;
        sala.config = nova;
        sala.gabarito = null;
        for (const j of sala.jogadores) j.acusacao = null;
      });
    },

    // Vale em qualquer fase. Os demais aparelhos recebem "sessao_invalida" na próxima consulta.
    async excluir({ pin, token }) {
      validarPin(pin);
      exigirPapel(autenticar(await repo.obter(pin), token), "anfitriao");
      await repo.excluir(pin);
    },
  };
}
