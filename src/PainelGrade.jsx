import React from "react";
import { Marca } from "./Quadro.jsx";

export function Progresso({ grade: { solved, totalConfirms, totalNeeded }, textoCompleto = "Puzzle resolvido!" }) {
  return (
    <div className="progresso">
      <span role="status">{solved ? textoCompleto : "Confirmações"}</span>
      <div
        className="progresso-trilho"
        role="progressbar"
        aria-label="Confirmações"
        aria-valuemin={0}
        aria-valuemax={totalNeeded}
        aria-valuenow={Math.min(totalConfirms, totalNeeded)}
      >
        <div
          className="progresso-valor"
          style={{ width: `${Math.min(totalConfirms / totalNeeded, 1) * 100}%` }}
        />
      </div>
      <span className="progresso-numero">{totalConfirms}/{totalNeeded}</span>
    </div>
  );
}

export function AcoesGrade({ grade, aoLimpar, children }) {
  return (
    <div className="acoes">
      <button type="button" className="botao botao-principal" onClick={grade.desfazer} disabled={!grade.podeDesfazer}>
        Desfazer
      </button>
      <button type="button" className="botao botao-limpar" onClick={() => { grade.limpar(); aoLimpar?.(); }}>
        Limpar grid
      </button>
      {children}
    </div>
  );
}

// Um trio por suspeito, com lacunas até haver confirmação
export function Deducoes({ suspects, weapons, places, grade }) {
  return (
    <section className="deducoes" aria-labelledby="titulo-deducoes">
      <h2 id="titulo-deducoes">Deduções</h2>
      <ul>
        {suspects.map((suspect, s) => {
          const w = grade.sw[s].indexOf(1);
          const p = grade.sp[s].indexOf(1);
          const complete = w !== -1 && p !== -1;
          return (
            <li key={s}>
              <span className={`deducoes-sinal ${complete ? "completo" : ""}`}>
                <Marca value={complete ? 1 : 0} />
              </span>
              <div>
                <strong>{suspect}</strong>
                {" → "}
                {w !== -1 ? weapons[w] : <em>arma?</em>}
                {" no "}
                {p !== -1 ? places[p] : <em>local?</em>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
