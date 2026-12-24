import React, { useState, useCallback } from "react";
import Familia from "./Familia.jsx";
import { MurdleGrid } from "./Quadro.jsx";
import { AcoesGrade, Deducoes, Progresso } from "./PainelGrade.jsx";
import { useGrade } from "./useGrade.js";
import { lerSessao, limparLink, marcarSalaAberta, pinDoLink } from "./armazenamento.js";

const DEFAULT_SUSPECTS = ["SUSPEITO A", "SUSPEITO B", "SUSPEITO C"];
const DEFAULT_WEAPONS = ["ARMA 1", "ARMA 2", "ARMA 3"];
const DEFAULT_PLACES = ["LOCAL X", "LOCAL Y", "LOCAL Z"];

function Solo({ oculto }) {
  const [suspects, setSuspects] = useState(DEFAULT_SUSPECTS);
  const [weapons, setWeapons] = useState(DEFAULT_WEAPONS);
  const [places, setPlaces] = useState(DEFAULT_PLACES);
  const [culprit, setCulprit] = useState(null); // índice do suspeito culpado
  const grade = useGrade();

  const resetNames = useCallback(() => {
    setSuspects([...DEFAULT_SUSPECTS]);
    setWeapons([...DEFAULT_WEAPONS]);
    setPlaces([...DEFAULT_PLACES]);
  }, []);

  const renameSuspect = useCallback((i, val) => {
    setSuspects((prev) => prev.map((v, idx) => (idx === i ? val.toUpperCase() : v)));
  }, []);

  const renameWeapon = useCallback((i, val) => {
    setWeapons((prev) => prev.map((v, idx) => (idx === i ? val.toUpperCase() : v)));
  }, []);

  const renamePlace = useCallback((i, val) => {
    // locais aparecem tanto nas colunas quanto nas linhas — sincronizados automaticamente
    // pois ambos leem do mesmo array `places`
    setPlaces((prev) => prev.map((v, idx) => (idx === i ? val.toUpperCase() : v)));
  }, []);

  // Monta o trio do culpado selecionado
  const solution = (() => {
    if (!grade.solved || culprit === null) return null;
    const w = grade.sw[culprit].indexOf(1);
    const p = grade.sp[culprit].indexOf(1);
    if (w === -1 || p === -1) return null;
    return { suspect: suspects[culprit], weapon: weapons[w], place: places[p] };
  })();

  return (
    <main className="mesa" hidden={oculto}>
      <div className="principal">
        <Progresso grade={grade} />

        <MurdleGrid
          suspects={suspects}
          weapons={weapons}
          places={places}
          gridSW={grade.sw}
          gridSP={grade.sp}
          gridWP={grade.wp}
          onCell={grade.marcar}
          onRenameSuspect={renameSuspect}
          onRenameWeapon={renameWeapon}
          onRenamePlace={renamePlace}
        />

        <p className="dica">
          Cada toque na célula: vazio → ✕ → ✓ → vazio.
          <br />
          Toque no nome de qualquer suspeito, arma ou local para editar.
        </p>

        <AcoesGrade grade={grade} aoLimpar={() => setCulprit(null)}>
          <button type="button" className="botao botao-discreto" onClick={resetNames}>
            Limpar nomes
          </button>
        </AcoesGrade>
      </div>

      <div className="notas">
        {grade.solved && (
          <section className="culpado" aria-labelledby="titulo-culpado">
            <h2 id="titulo-culpado">Quem é o culpado?</h2>
            <div className="culpado-opcoes">
              {suspects.map((s, i) => (
                <button key={i} type="button" aria-pressed={culprit === i} onClick={() => setCulprit(i)}>
                  {s}
                </button>
              ))}
            </div>
            <div aria-live="polite">
              {solution && (
                <p className="culpado-resultado">
                  Foi <strong>{solution.suspect}</strong> com <strong>{solution.weapon}</strong> no{" "}
                  <strong>{solution.place}</strong>
                </p>
              )}
            </div>
          </section>
        )}

        <Deducoes suspects={suspects} weapons={weapons} places={places} grade={grade} />
      </div>
    </main>
  );
}

export default function App() {
  const [familia, setFamilia] = useState(() => Boolean(pinDoLink() || lerSessao()?.aberta));

  const trocarModo = () => {
    if (familia) {
      marcarSalaAberta(false);
      limparLink();
    }
    setFamilia(!familia);
  };

  return (
    <>
      <header className="topo">
        <div className="topo-conteudo">
          <img src="/murdle_icon.webp" alt="" width="60" height="60" />
          <div>
            <h1>Murdle</h1>
            <p>Quadro Lógico de Dedução</p>
          </div>
          <button type="button" className="botao topo-modo" onClick={trocarModo}>
            {familia ? "Jogar solo" : "Jogar em família"}
          </button>
        </div>
      </header>

      {/* O solo continua montado para não perder a grade ao trocar de modo */}
      <Solo oculto={familia} />
      {familia && <Familia />}
    </>
  );
}
