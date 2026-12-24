import { useCallback, useEffect, useRef, useState } from "react";

const INTERVALO_MS = 3000;
const INTERVALO_MAX_MS = 20000;
const TEMPO_LIMITE_MS = 15000;
const ESPERA_REVELADA_MS = 15 * 60 * 1000;

export async function chamarApi({ consulta = "", token, corpo }) {
  const controle = new AbortController();
  const limite = setTimeout(() => controle.abort(), TEMPO_LIMITE_MS);
  try {
    const resposta = await fetch(`/api/sala${consulta}`, {
      method: corpo ? "POST" : "GET",
      headers: {
        ...(corpo && { "Content-Type": "application/json" }),
        ...(token && { Authorization: `Bearer ${token}` }),
      },
      body: corpo && JSON.stringify(corpo),
      cache: "no-store",
      signal: controle.signal,
    });
    const dados = await resposta.json();
    if (resposta.ok) return dados;
    throw Object.assign(new Error(dados.mensagem), { codigo: dados.erro, doServidor: true });
  } catch (erro) {
    if (erro.doServidor) throw erro;
    throw new Error("Sem conexão com a sala. Tente novamente.");
  } finally {
    clearTimeout(limite);
  }
}

// Mantém a visão da sala atualizada: consulta leve, pausada com a aba oculta.
// Após a revelação, segue por 15 minutos à espera de outra rodada; voltar à aba renova o prazo.
export function useSala(sessao, aoExpirar) {
  const { pin, tokenJogador, tokenAnfitriao } = sessao;
  const [sala, setSala] = useState(null);
  const [semConexao, setSemConexao] = useState(false);
  const atual = useRef(null);
  const expirar = useRef(aoExpirar);
  expirar.current = aoExpirar;

  // Uma consulta antiga pode chegar depois de uma ação: vale a maior versão
  const receber = useCallback((nova) => {
    if (atual.current && nova.versao < atual.current.versao) return;
    atual.current = nova;
    setSala(nova);
  }, []);

  useEffect(() => {
    let ativo = true;
    let ocupado = false;
    let timer;
    let intervalo = INTERVALO_MS;
    let reveladaAte = 0;

    const consultar = async (evento) => {
      clearTimeout(timer);
      if (!ativo || ocupado || document.hidden) return;
      if (atual.current?.fase !== "revelada") reveladaAte = 0;
      else if (evento || !reveladaAte) reveladaAte = Date.now() + ESPERA_REVELADA_MS;
      else if (Date.now() > reveladaAte) return;
      ocupado = true;
      try {
        const versao = atual.current ? `&versao=${atual.current.versao}` : "";
        const dados = await chamarApi({ consulta: `?pin=${pin}${versao}`, token: tokenJogador });
        if (!ativo) return;
        if (dados.sala) receber(dados.sala);
        setSemConexao(false);
        intervalo = INTERVALO_MS;
      } catch (erro) {
        if (!ativo) return;
        if (erro.codigo === "sessao_invalida") {
          ativo = false;
          expirar.current();
          return;
        }
        setSemConexao(true);
        intervalo = Math.min(intervalo * 2, INTERVALO_MAX_MS);
      } finally {
        ocupado = false;
      }
      timer = setTimeout(consultar, intervalo);
    };

    consultar();
    document.addEventListener("visibilitychange", consultar);
    window.addEventListener("online", consultar);
    return () => {
      ativo = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", consultar);
      window.removeEventListener("online", consultar);
    };
  }, [pin, tokenJogador, receber]);

  const agir = useCallback(async (acao, dados) => {
    const token = acao === "acusar" ? tokenJogador : tokenAnfitriao;
    try {
      receber((await chamarApi({ token, corpo: { acao, pin, ...dados } })).sala);
    } catch (erro) {
      if (erro.codigo === "sessao_invalida") expirar.current();
      throw erro;
    }
  }, [pin, tokenJogador, tokenAnfitriao, receber]);

  return { sala, semConexao, agir };
}
