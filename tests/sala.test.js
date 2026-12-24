import test from "node:test";
import assert from "node:assert/strict";
import { criarHandlers } from "../server/http.js";
import { criarRepositorioNeon } from "../server/neon-room-store.js";
import { criarRepositorioMemoria } from "./repositorioMemoria.js";

const CONFIG = {
  suspeitos: ["Ana", "Beto", "Caio"],
  armas: ["Faca", "Corda", "Veneno"],
  locais: ["Sala", "Cozinha", "Jardim"],
};
const CERTO = { suspeito: 0, arma: 1, local: 2 };
const chave = (n) => n.toString(16).padStart(32, "0");

function ambiente(opcoes) {
  const repo = criarRepositorioMemoria();
  const h = criarHandlers(() => repo, opcoes);
  const ler = async (r) => ({ status: r.status, corpo: await r.json() });
  const post = async (corpo, token, ip = "1.1.1.1") => ler(await h.POST(new Request("http://x/api/sala", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-real-ip": ip, ...(token && { Authorization: `Bearer ${token}` }) },
    body: typeof corpo === "string" ? corpo : JSON.stringify(corpo),
  })));
  const ver = async (pin, token, versao) => ler(await h.GET(new Request(
    `http://x/api/sala?pin=${pin}${versao ? `&versao=${versao}` : ""}`,
    { headers: token ? { Authorization: `Bearer ${token}` } : {} },
  )));
  return { repo, post, ver };
}

async function comJogadores(nomes = ["Bia", "Leo"]) {
  const amb = ambiente();
  const { corpo: host } = await amb.post({ acao: "criar", apelido: "Pai", config: CONFIG });
  const jogadores = [];
  for (const [i, apelido] of nomes.entries()) {
    const r = await amb.post({ acao: "entrar", pin: host.pin, apelido, chave: chave(i + 1) });
    assert.equal(r.status, 200);
    jogadores.push(r.corpo);
  }
  const agir = (acao, token, extra) => amb.post({ acao, pin: host.pin, ...extra }, token);
  return { ...amb, host, jogadores, agir };
}

test("fluxo completo: privacidade antes da revelação e resultado depois", async () => {
  const { host, jogadores: [bia, leo], agir, ver } = await comJogadores();
  assert.match(host.pin, /^\d{6}$/);
  assert.notEqual(host.tokenAnfitriao, host.tokenJogador);
  assert.deepEqual(host.sala.config.suspeitos, ["ANA", "BETO", "CAIO"]);

  assert.equal((await agir("iniciar", host.tokenAnfitriao)).corpo.sala.fase, "jogando");
  assert.equal((await agir("acusar", host.tokenJogador, { acusacao: CERTO })).status, 200);
  await agir("acusar", bia.tokenJogador, { acusacao: { ...CERTO, local: 0 } });

  const visaoLeo = (await ver(host.pin, leo.tokenJogador)).corpo.sala;
  assert.deepEqual(visaoLeo.jogadores.map((j) => [j.apelido, j.entregou]), [["Pai", true], ["Bia", true], ["Leo", false]]);
  for (const j of visaoLeo.jogadores) assert.deepEqual(Object.keys(j).sort(), ["anfitriao", "apelido", "entregou", "id"]);
  assert.deepEqual(Object.keys(visaoLeo).sort(), ["config", "entregas", "eu", "fase", "jogadores", "pin", "resultado", "rodada", "versao"]);
  assert.equal(visaoLeo.eu.acusacao, null);
  assert.equal(visaoLeo.resultado, null);
  assert.equal(visaoLeo.entregas, null);

  assert.equal((await agir("revelar", host.tokenAnfitriao, { gabarito: CERTO })).status, 409);
  assert.equal((await agir("encerrar", host.tokenAnfitriao)).corpo.sala.fase, "encerrada");
  assert.equal((await agir("acusar", leo.tokenJogador, { acusacao: CERTO })).status, 409);
  const encerrada = (await ver(host.pin, leo.tokenJogador)).corpo.sala;
  assert.equal(encerrada.resultado, null);
  assert.deepEqual(encerrada.entregas.map((j) => [j.apelido, j.acusacao]),
    [["Pai", CERTO], ["Bia", { ...CERTO, local: 0 }], ["Leo", null]]);
  assert.doesNotMatch(JSON.stringify(encerrada.entregas), /hash|token|segredo/i);
  assert.equal((await agir("revelar", host.tokenAnfitriao, { gabarito: CERTO })).status, 200);

  const { resultado } = (await ver(host.pin, leo.tokenJogador)).corpo.sala;
  assert.deepEqual(resultado.gabarito, CERTO);
  assert.deepEqual(resultado.avaliados.map((j) => [j.apelido, j.total, j.venceu]), [["Pai", 3, true], ["Bia", 2, false]]);
  assert.deepEqual(resultado.avaliados[1].acertos, { suspeito: true, arma: true, local: false });
  assert.deepEqual(resultado.naoEntregues.map((j) => j.apelido), ["Leo"]);
  assert.doesNotMatch(JSON.stringify(resultado), /hash|token|segredo/i);
});

test("todos os que acertam vencem", async () => {
  const { host, jogadores, agir } = await comJogadores();
  await agir("iniciar", host.tokenAnfitriao);
  for (const j of [host, ...jogadores]) await agir("acusar", j.tokenJogador, { acusacao: CERTO });
  await agir("encerrar", host.tokenAnfitriao);
  const { corpo } = await agir("revelar", host.tokenAnfitriao, { gabarito: CERTO });
  assert.equal(corpo.sala.resultado.avaliados.filter((j) => j.venceu).length, 3);
});

test("autorização: PIN não dá acesso e papéis não se misturam", async () => {
  const { host, jogadores: [bia], agir, ver, repo } = await comJogadores();
  const semToken = await ver(host.pin);
  const inexistente = await ver(host.pin === "000000" ? "000001" : "000000", "x");
  assert.equal(semToken.status, 401);
  assert.deepEqual(semToken, inexistente);
  for (const acao of ["iniciar", "encerrar"]) {
    assert.equal((await agir(acao, bia.tokenJogador)).status, 403);
    assert.equal((await agir(acao, host.tokenJogador)).status, 403);
    assert.equal((await agir(acao)).status, 401);
  }
  assert.equal((await agir("revelar", bia.tokenJogador, { gabarito: CERTO })).status, 403);
  assert.equal((await agir("configurar", bia.tokenJogador, { config: CONFIG })).status, 403);
  const gravado = repo.salas.get(host.pin);
  for (const t of [host.tokenAnfitriao, host.tokenJogador, bia.tokenJogador]) assert.ok(!gravado.includes(t));
});

test("acusação é imutável e a repetição idêntica é aceita", async () => {
  const { host, jogadores: [bia], agir } = await comJogadores();
  assert.equal((await agir("acusar", bia.tokenJogador, { acusacao: CERTO })).status, 409);
  await agir("iniciar", host.tokenAnfitriao);
  const a = await agir("acusar", bia.tokenJogador, { acusacao: CERTO });
  const b = await agir("acusar", bia.tokenJogador, { acusacao: CERTO });
  assert.deepEqual(a, b);
  assert.equal((await agir("acusar", bia.tokenJogador, { acusacao: { ...CERTO, arma: 0 } })).status, 409);
  await agir("encerrar", host.tokenAnfitriao);
  assert.equal((await agir("acusar", bia.tokenJogador, { acusacao: CERTO })).status, 200);
});

test("transições repetidas não regridem a sala", async () => {
  const { host, agir } = await comJogadores();
  assert.equal((await agir("encerrar", host.tokenAnfitriao)).status, 409);
  await agir("iniciar", host.tokenAnfitriao);
  assert.equal((await agir("configurar", host.tokenAnfitriao, { config: CONFIG })).status, 409);
  await agir("encerrar", host.tokenAnfitriao);
  assert.equal((await agir("iniciar", host.tokenAnfitriao)).corpo.sala.fase, "encerrada");
  await agir("revelar", host.tokenAnfitriao, { gabarito: CERTO });
  assert.equal((await agir("encerrar", host.tokenAnfitriao)).corpo.sala.fase, "revelada");
  assert.equal((await agir("revelar", host.tokenAnfitriao, { gabarito: CERTO })).status, 200);
  assert.equal((await agir("revelar", host.tokenAnfitriao, { gabarito: { ...CERTO, arma: 0 } })).status, 409);
});

test("entrada: repetição recupera o jogador, inclusive após o início", async () => {
  const { host, jogadores: [bia], agir, post } = await comJogadores();
  const entrar = (apelido, n) => post({ acao: "entrar", pin: host.pin, apelido, chave: chave(n) });
  assert.equal((await entrar("  bia ", 9)).corpo.erro, "apelido_em_uso");
  await agir("iniciar", host.tokenAnfitriao);
  const de_novo = await entrar("Bia", 1);
  assert.equal(de_novo.corpo.tokenJogador, bia.tokenJogador);
  assert.equal(de_novo.corpo.sala.jogadores.length, 3);
  assert.equal((await entrar("Nova", 9)).corpo.erro, "ja_iniciada");
});

test("concorrência: entradas e acusações simultâneas não se perdem", async () => {
  const { host, agir, post, ver } = await comJogadores([]);
  assert.equal((await agir("iniciar", host.tokenAnfitriao)).corpo.erro, "poucos_jogadores");
  const entradas = await Promise.all(Array.from({ length: 14 }, (_, i) =>
    post({ acao: "entrar", pin: host.pin, apelido: `J${i}`, chave: chave(i + 1) })));
  const aceitos = entradas.filter((r) => r.status === 200);
  assert.equal(aceitos.length, 11);
  assert.ok(entradas.filter((r) => r.status !== 200).every((r) => r.corpo.erro === "sala_cheia"));

  await agir("iniciar", host.tokenAnfitriao);
  const envios = await Promise.all(aceitos.map((r) => agir("acusar", r.corpo.tokenJogador, { acusacao: CERTO })));
  assert.ok(envios.every((r) => r.status === 200));
  const { sala } = (await ver(host.pin, host.tokenJogador)).corpo;
  assert.equal(sala.jogadores.filter((j) => j.entregou).length, 11);
});

test("concorrência: acusações diferentes do mesmo jogador, só uma vale", async () => {
  const { host, jogadores: [bia], agir } = await comJogadores();
  await agir("iniciar", host.tokenAnfitriao);
  const r = await Promise.all([0, 1, 2].map((arma) =>
    agir("acusar", bia.tokenJogador, { acusacao: { ...CERTO, arma } })));
  assert.deepEqual(r.map((x) => x.status).sort(), [200, 409, 409]);
});

test("jogar de novo: mesmos jogadores, novo caso e deduções zeradas", async () => {
  const { host, jogadores: [bia], agir, ver } = await comJogadores();
  const config = { ...CONFIG, armas: ["Taco", "Vaso", "Chave"] };
  const reiniciar = (token) => agir("reiniciar", token, { config });
  await agir("iniciar", host.tokenAnfitriao);
  await agir("acusar", bia.tokenJogador, { acusacao: CERTO });
  await agir("encerrar", host.tokenAnfitriao);
  assert.equal((await reiniciar(host.tokenAnfitriao)).status, 409);
  await agir("revelar", host.tokenAnfitriao, { gabarito: CERTO });
  assert.equal((await reiniciar(bia.tokenJogador)).status, 403);
  assert.equal((await agir("reiniciar", host.tokenAnfitriao)).status, 400);
  assert.equal((await reiniciar(host.tokenAnfitriao)).status, 200);

  const { sala } = (await ver(host.pin, bia.tokenJogador)).corpo;
  assert.deepEqual([sala.fase, sala.rodada, sala.resultado, sala.entregas, sala.eu.acusacao], ["lobby", 2, null, null, null]);
  assert.deepEqual(sala.config.armas, ["TACO", "VASO", "CHAVE"]);
  assert.deepEqual(sala.jogadores.map((j) => [j.apelido, j.entregou]), [["Pai", false], ["Bia", false], ["Leo", false]]);

  await agir("iniciar", host.tokenAnfitriao);
  assert.equal((await agir("acusar", bia.tokenJogador, { acusacao: { ...CERTO, arma: 0 } })).status, 200);
});

test("exclusão: só o anfitrião exclui, em qualquer fase, e a sala some para todos", async () => {
  for (const fase of ["lobby", "jogando", "encerrada", "revelada"]) {
    const { host, jogadores: [bia], agir, post, ver, repo } = await comJogadores();
    if (fase !== "lobby") await agir("iniciar", host.tokenAnfitriao);
    if (fase === "encerrada" || fase === "revelada") await agir("encerrar", host.tokenAnfitriao);
    if (fase === "revelada") await agir("revelar", host.tokenAnfitriao, { gabarito: CERTO });
    assert.equal((await ver(host.pin, host.tokenJogador)).corpo.sala.fase, fase);

    assert.equal((await agir("excluir", bia.tokenJogador)).status, 403);
    assert.equal((await agir("excluir", "token-errado")).status, 401);
    assert.equal(repo.salas.size, 1);

    assert.deepEqual(await agir("excluir", host.tokenAnfitriao), { status: 200, corpo: { excluida: true } });
    assert.equal(repo.salas.size, 0);
    assert.equal((await ver(host.pin, bia.tokenJogador)).corpo.erro, "sessao_invalida");
    assert.equal((await post({ acao: "entrar", pin: host.pin, apelido: "Zoe", chave: chave(9) })).status, 404);
    assert.equal((await agir("excluir", host.tokenAnfitriao)).status, 401);
  }
});

test("PIN repetido não sobrescreve a sala existente", async () => {
  const pins = ["012345", "012345", "678901"];
  const { post } = ambiente({ gerarPin: () => pins.shift() });
  assert.equal((await post({ acao: "criar", apelido: "A", config: CONFIG })).corpo.pin, "012345");
  assert.equal((await post({ acao: "criar", apelido: "B", config: CONFIG })).corpo.pin, "678901");
});

test("entradas inválidas são recusadas", async () => {
  const { host, jogadores: [bia], agir, post } = await comJogadores();
  const criar = (extra) => post({ acao: "criar", apelido: "A", config: CONFIG, ...extra }, null, "2.2.2.2");
  assert.equal((await criar({ apelido: " " })).status, 400);
  assert.equal((await criar({ apelido: "x".repeat(21) })).status, 400);
  assert.equal((await criar({ config: { ...CONFIG, armas: ["Faca", "faca", "Corda"] } })).status, 400);
  assert.equal((await criar({ config: { ...CONFIG, locais: ["Sala"] } })).status, 400);
  assert.equal((await criar({ config: null })).status, 400);
  assert.equal((await post("{")).status, 400);
  assert.equal((await post("null")).status, 400);
  assert.equal((await post({ acao: "constructor" })).status, 400);
  assert.equal((await post({ acao: "criar", lixo: "x".repeat(9000) })).status, 413);
  await agir("iniciar", host.tokenAnfitriao);
  for (const acusacao of [undefined, {}, { ...CERTO, arma: 3 }, { ...CERTO, arma: "1" }]) {
    assert.equal((await agir("acusar", bia.tokenJogador, { acusacao })).status, 400);
  }
});

test("limite de tentativas de PIN por origem", async () => {
  const { post } = ambiente();
  const tentar = (ip) => post({ acao: "entrar", pin: "111111", apelido: "X", chave: chave(1) }, null, ip);
  for (let i = 0; i < 40; i++) assert.equal((await tentar("9.9.9.9")).status, 404);
  assert.equal((await tentar("9.9.9.9")).status, 429);
  assert.equal((await tentar("8.8.8.8")).status, 404);
});

test("consulta em dia devolve só a versão", async () => {
  const { host, ver } = await comJogadores();
  assert.deepEqual((await ver(host.pin, host.tokenJogador, 3)).corpo, { versao: 3 });
  assert.ok((await ver(host.pin, host.tokenJogador, 2)).corpo.sala);
});

test("sem configuração do Neon a API responde 503, sem alternativa em memória", async (t) => {
  const log = t.mock.method(console, "error", () => {});
  delete process.env.DATABASE_URL; // vale só para o processo deste arquivo de teste
  const h = criarHandlers(criarRepositorioNeon);
  const r = await h.GET(new Request("http://x/api/sala?pin=123456", { headers: { Authorization: "Bearer x" } }));
  assert.equal(r.status, 503);
  assert.deepEqual(log.mock.calls[0].arguments, ["Falha na sala:", "Defina DATABASE_URL."]);
});
