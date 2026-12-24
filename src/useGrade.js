import { useEffect, useState } from "react";
import { gravarLocal, lerLocal } from "./armazenamento.js";

const TAMANHO = 3;

const criarMatriz = () => Array.from({ length: TAMANHO }, () => Array(TAMANHO).fill(0));

// Índices: sw[suspeito][arma], sp[suspeito][local], wp[arma][local]
const gradeVazia = () => ({ sw: criarMatriz(), sp: criarMatriz(), wp: criarMatriz(), historico: [] });

const matrizValida = (m) =>
  Array.isArray(m) && m.length === TAMANHO &&
  m.every((l) => Array.isArray(l) && l.length === TAMANHO && l.every((v) => [-1, 0, 1].includes(v)));
const matrizesValidas = (g) => [g?.sw, g?.sp, g?.wp].every(matrizValida);

function carregarGrade(chave) {
  const salva = lerLocal(chave);
  const valida = matrizesValidas(salva) && Array.isArray(salva.historico) && salva.historico.every(matrizesValidas);
  return valida ? salva : gradeVazia();
}

// Marcações e histórico do quadro. Com `chave`, sobrevivem ao recarregar a página.
export function useGrade(chave) {
  const [estado, setEstado] = useState(() => (chave ? carregarGrade(chave) : gradeVazia()));

  useEffect(() => {
    if (chave) gravarLocal(chave, estado);
  }, [chave, estado]);

  const { sw, sp, wp, historico } = estado;
  const confirmados = [sw, sp, wp].map((g) => g.flat().filter((v) => v === 1).length);

  // Blocos que impedem a grade de ficar completa; `falta` negativo indica ✓ a mais
  const pendencias = ["Suspeitos × Armas", "Suspeitos × Locais", "Armas × Locais"]
    .map((bloco, i) => ({ bloco, falta: TAMANHO - confirmados[i] }))
    .filter(({ falta }) => falta !== 0);

  return {
    sw, sp, wp, pendencias,
    podeDesfazer: historico.length > 0,
    totalConfirms: confirmados.reduce((a, b) => a + b, 0),
    totalNeeded: TAMANHO * 3, // TAMANHO confirmações em cada uma das 3 grades
    solved: pendencias.length === 0,

    marcar: (nome, r, c) => setEstado((g) => {
      const anterior = { sw: g.sw, sp: g.sp, wp: g.wp };
      const matriz = g[nome].map((linha) => [...linha]);
      const cur = matriz[r][c];
      // Ciclo livre: vazio → ✕ → ✓ → vazio (sem restrições)
      matriz[r][c] = cur === 0 ? -1 : cur === -1 ? 1 : 0;
      return { ...anterior, [nome]: matriz, historico: [...g.historico.slice(-30), anterior] };
    }),
    desfazer: () => setEstado((g) =>
      g.historico.length ? { ...g.historico.at(-1), historico: g.historico.slice(0, -1) } : g),
    limpar: () => setEstado(gradeVazia()),
  };
}
