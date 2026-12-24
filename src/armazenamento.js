// localStorage tolerante a bloqueio, cota cheia e conteúdo corrompido
export function lerLocal(chave) {
  try {
    return JSON.parse(localStorage.getItem(chave));
  } catch {
    return null;
  }
}

export function gravarLocal(chave, valor) {
  try {
    if (valor === null) localStorage.removeItem(chave);
    else localStorage.setItem(chave, JSON.stringify(valor));
  } catch { /* sem armazenamento: o jogo segue, mas não sobrevive ao recarregar */ }
}

const SESSAO = "murdle:familia:sessao";
const ENTRADA = "murdle:familia:entrada";
const GRADE = "murdle:familia:grade:";

// Cada rodada tem a própria grade
export const chaveGrade = (pin, jogadorId, rodada) => `${GRADE}${pin}:${jogadorId}${rodada > 1 ? `:${rodada}` : ""}`;

// Sessão: { pin, tokenJogador, tokenAnfitriao?, aberta }
export function lerSessao() {
  const s = lerLocal(SESSAO);
  return s && typeof s.pin === "string" && typeof s.tokenJogador === "string" ? s : null;
}

export function gravarSessao(sessao) {
  gravarLocal(SESSAO, sessao);
  if (!sessao) return;
  try {
    // Grades de salas anteriores não servem mais
    Object.keys(localStorage)
      .filter((k) => k.startsWith(GRADE) && !k.startsWith(`${GRADE}${sessao.pin}:`))
      .forEach((k) => localStorage.removeItem(k));
  } catch { /* idem */ }
}

// Indica se recarregar a página deve voltar direto para a sala
export function marcarSalaAberta(aberta) {
  const s = lerSessao();
  if (s && s.aberta !== aberta) gravarLocal(SESSAO, { ...s, aberta });
}

// Mesma chave enquanto o PIN for o mesmo: repetir a entrada recupera o mesmo jogador
export function chaveEntrada(pin) {
  const salva = lerLocal(ENTRADA);
  if (salva?.pin === pin && salva.chave) return salva.chave;
  const chave = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  gravarLocal(ENTRADA, { pin, chave });
  return chave;
}

export function pinDoLink() {
  const pin = new URLSearchParams(location.search).get("sala");
  return /^\d{6}$/.test(pin ?? "") ? pin : "";
}

export function limparLink() {
  if (location.search) history.replaceState(null, "", location.pathname);
}
