import React, { useState, useCallback, useRef, useEffect } from "react";

const DEFAULT_SUSPECTS = ["SUSPEITO A", "SUSPEITO B", "SUSPEITO C"];
const DEFAULT_WEAPONS = ["ARMA 1", "ARMA 2", "ARMA 3"];
const DEFAULT_PLACES = ["LOCAL X", "LOCAL Y", "LOCAL Z"];

function createMatrix(rows, cols) {
  return Array.from({ length: rows }, () => Array(cols).fill(0));
}
function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function hasConfirmInRow(grid, r, exceptC) {
  for (let c = 0; c < grid[r].length; c++) {
    if (c !== exceptC && grid[r][c] === 1) return true;
  }
  return false;
}

function hasConfirmInCol(grid, c, exceptR) {
  for (let r = 0; r < grid.length; r++) {
    if (r !== exceptR && grid[r][c] === 1) return true;
  }
  return false;
}

function canConfirm(grid, r, c) {
  // Impede confirmar se já existe outro ✓ na mesma linha ou coluna
  return !hasConfirmInRow(grid, r, c) && !hasConfirmInCol(grid, c, r);
}

function applyConfirm(grid, r, c, n) {
  grid[r][c] = 1;
  for (let i = 0; i < n; i++) {
    if (i !== c) grid[r][i] = -1;
    if (i !== r) grid[i][c] = -1;
  }
}

function autoComplete(grid, n) {
  let changed = true;
  while (changed) {
    changed = false;
    for (let r = 0; r < n; r++) {
      const open = [];
      for (let c = 0; c < n; c++) {
        if (grid[r][c] === 0) open.push(c);
      }
      if (open.length === 1 && grid[r][open[0]] !== 1) {
        applyConfirm(grid, r, open[0], n);
        changed = true;
      }
    }
    for (let c = 0; c < n; c++) {
      const open = [];
      for (let r = 0; r < n; r++) {
        if (grid[r][c] === 0) open.push(r);
      }
      if (open.length === 1 && grid[open[0]][c] !== 1) {
        applyConfirm(grid, open[0], c, n);
        changed = true;
      }
    }
  }
}

function propagate(sw, sp, wp, n) {
  let changed = true;
  while (changed) {
    changed = false;
    for (let s = 0; s < n; s++) {
      for (let w = 0; w < n; w++) {
        if (sw[s][w] !== 1) continue;
        for (let p = 0; p < n; p++) {
          if (sp[s][p] === 1 && wp[w][p] !== 1) { applyConfirm(wp, w, p, n); changed = true; }
          if (wp[w][p] === 1 && sp[s][p] !== 1) { applyConfirm(sp, s, p, n); changed = true; }
        }
      }
    }
    for (let s = 0; s < n; s++) {
      for (let p = 0; p < n; p++) {
        if (sp[s][p] !== 1) continue;
        for (let w = 0; w < n; w++) {
          if (sw[s][w] === 1 && wp[w][p] !== 1) { applyConfirm(wp, w, p, n); changed = true; }
          if (wp[w][p] === 1 && sw[s][w] !== 1) { applyConfirm(sw, s, w, n); changed = true; }
        }
      }
    }
    for (let w = 0; w < n; w++) {
      for (let p = 0; p < n; p++) {
        if (wp[w][p] !== 1) continue;
        for (let s = 0; s < n; s++) {
          if (sw[s][w] === 1 && sp[s][p] !== 1) { applyConfirm(sp, s, p, n); changed = true; }
          if (sp[s][p] === 1 && sw[s][w] !== 1) { applyConfirm(sw, s, w, n); changed = true; }
        }
      }
    }
    autoComplete(sw, n);
    autoComplete(sp, n);
    autoComplete(wp, n);
  }
}

const ESTADOS = {
  "0": { classe: "", nome: "vazio" },
  "-1": { classe: "descartado", nome: "descartado" },
  "1": { classe: "confirmado", nome: "confirmado" },
};

function Marca({ value }) {
  if (value === 0) return null;
  return (
    <svg className="marca" viewBox="0 0 24 24" aria-hidden="true">
      <path d={value === 1 ? "M4 13l5 5L20 6" : "M5 5l14 14M19 5L5 19"} />
    </svg>
  );
}

// Rótulo editável: botão que abre um campo de texto sobre o quadro
function EditableHeader({ value, onChange, vertical = false, ativo = false, divisa = false }) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const inputRef = useRef(null);
  const botaoRef = useRef(null);
  const devolverFoco = useRef(false);

  useEffect(() => { setDraft(value); }, [value]);
  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    } else if (devolverFoco.current) {
      devolverFoco.current = false;
      botaoRef.current?.focus();
    }
  }, [editing]);

  const commit = () => {
    const trimmed = draft.trim();
    if (trimmed) onChange(trimmed);
    else setDraft(value);
    setEditing(false);
  };

  const onKeyDown = (e) => {
    if (e.key === "Enter") {
      e.preventDefault(); // sem isso, a mesma tecla reabre o editor ao devolver o foco
      devolverFoco.current = true;
      commit();
    }
    if (e.key === "Escape") {
      devolverFoco.current = true;
      setDraft(value);
      setEditing(false);
    }
  };

  const classes = ["rotulo", vertical ? "rotulo-coluna" : "rotulo-linha"];
  if (ativo) classes.push("na-mira");
  if (divisa) classes.push("divisa");

  return (
    <th scope={vertical ? "col" : "row"} className={classes.join(" ")}>
      {editing ? (
        <input
          ref={inputRef}
          className="rotulo-editor"
          aria-label={`Novo nome para ${value}`}
          value={draft}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          enterKeyHint="done"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={onKeyDown}
        />
      ) : (
        <button
          ref={botaoRef}
          type="button"
          className="rotulo-botao"
          title={`${value} (editar)`}
          aria-label={`${value}, editar nome`}
          onClick={() => setEditing(true)}
        >
          <span>{value}</span>
        </button>
      )}
    </th>
  );
}

/*
 * Layout da tabela única:
 *
 *            |      SUSPEITOS        |        LOCAIS         |
 *            | Sus.A | Sus.B | Sus.C | Loc.X | Loc.Y | Loc.Z |
 * [LOCAIS]
 *   Local X  | SP0,0 | SP1,0 | SP2,0 |                       |
 *   Local Y  | SP0,1 | SP1,1 | SP2,1 |        legenda        |
 *   Local Z  | SP0,2 | SP1,2 | SP2,2 |                       |
 * [ARMAS]
 *   Arma 1   | SW0,0 | SW1,0 | SW2,0 | WP0,0 | WP0,1 | WP0,2 |
 *   Arma 2   | SW0,1 | SW1,1 | SW2,1 | WP1,0 | WP1,1 | WP1,2 |
 *   Arma 3   | SW0,2 | SW1,2 | SW2,2 | WP2,0 | WP2,1 | WP2,2 |
 *
 * Índices do estado: gridSP[s][p], gridSW[s][w], gridWP[w][p].
 * Posição visual (lin, col): lin 0..n-1 = locais, n..2n-1 = armas;
 * col 0..n-1 = suspeitos, n..2n-1 = locais.
 */
function MurdleGrid({
  suspects, weapons, places,
  gridSW, gridSP, gridWP,
  onCell,
  onRenameSuspect, onRenameWeapon, onRenamePlace,
}) {
  const n = suspects.length;
  const totalCols = 1 + n + n;
  const tabelaRef = useRef(null);
  const [parada, setParada] = useState({ lin: 0, col: 0 }); // única célula na ordem do Tab
  const [mira, setMira] = useState(null); // célula cujos rótulos ficam destacados

  // Setas percorrem as células; Enter e Espaço marcam (comportamento nativo do botão)
  const onKeyDown = (e) => {
    const passo = {
      ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1],
    }[e.key];
    const pos = e.target.dataset?.pos;
    if (!passo || !pos) return;
    e.preventDefault();
    const [lin, col] = pos.split("-").map(Number);
    tabelaRef.current
      .querySelector(`[data-pos="${lin + passo[0]}-${col + passo[1]}"]`)
      ?.focus();
  };

  const celula = (lin, col, value, nomes, onClick) => {
    const estado = ESTADOS[value];
    const apontar = () => setMira({ lin, col });
    return (
      <td key={`c${col}`} className={col === n ? "celula divisa" : "celula"}>
        <button
          type="button"
          className={`celula-botao ${estado.classe}`}
          data-pos={`${lin}-${col}`}
          tabIndex={parada.lin === lin && parada.col === col ? 0 : -1}
          aria-label={`${nomes}: ${estado.nome}`}
          onClick={() => { apontar(); onClick(); }}
          onFocus={() => { apontar(); setParada({ lin, col }); }}
          onMouseEnter={apontar}
        >
          <Marca value={value} />
        </button>
      </td>
    );
  };

  return (
    <div className="moldura">
      <table
        ref={tabelaRef}
        className="quadro"
        aria-label="Quadro lógico"
        onKeyDown={onKeyDown}
        onMouseLeave={() => setMira(null)}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setMira(null); }}
      >
        <colgroup>
          <col className="col-rotulo" />
          <col span={n + n} />
        </colgroup>
        <thead>
          <tr>
            <td className="canto" rowSpan={2} />
            <th className="faixa" scope="colgroup" colSpan={n}>Suspeitos</th>
            <th className="faixa divisa" scope="colgroup" colSpan={n}>Locais</th>
          </tr>
          <tr>
            {suspects.map((s, i) => (
              <EditableHeader
                key={"s" + i}
                value={s}
                onChange={(v) => onRenameSuspect(i, v)}
                vertical
                ativo={mira?.col === i}
              />
            ))}
            {places.map((p, i) => (
              <EditableHeader
                key={"p" + i}
                value={p}
                onChange={(v) => onRenamePlace(i, v)}
                vertical
                ativo={mira?.col === n + i}
                divisa={i === 0}
              />
            ))}
          </tr>
        </thead>

        {/* ── Seção LOCAIS ── */}
        <tbody>
          <tr>
            <th className="faixa faixa-linha" scope="rowgroup" colSpan={totalCols}>Locais</th>
          </tr>
          {places.map((p, placeIdx) => (
            <tr key={"place" + placeIdx}>
              <EditableHeader
                value={p}
                onChange={(v) => onRenamePlace(placeIdx, v)}
                ativo={mira?.lin === placeIdx}
              />
              {suspects.map((s, suspIdx) =>
                celula(placeIdx, suspIdx, gridSP[suspIdx][placeIdx], `${s} × ${p}`,
                  () => onCell("sp", suspIdx, placeIdx))
              )}
              {/* locais × locais não recebe marcação: a área abriga a legenda */}
              {placeIdx === 0 && (
                <td className="legenda divisa" rowSpan={n} colSpan={n}>
                  <ul aria-label="Legenda">
                    {[0, -1, 1].map((v) => (
                      <li key={v}>
                        <span className={`legenda-amostra ${ESTADOS[v].classe}`}><Marca value={v} /></span>
                        {ESTADOS[v].nome}
                      </li>
                    ))}
                  </ul>
                </td>
              )}
            </tr>
          ))}
        </tbody>

        {/* ── Seção ARMAS ── */}
        <tbody>
          <tr>
            <th className="faixa faixa-linha" scope="rowgroup" colSpan={totalCols}>Armas</th>
          </tr>
          {weapons.map((w, weapIdx) => (
            <tr key={"weap" + weapIdx}>
              <EditableHeader
                value={w}
                onChange={(v) => onRenameWeapon(weapIdx, v)}
                ativo={mira?.lin === n + weapIdx}
              />
              {suspects.map((s, suspIdx) =>
                celula(n + weapIdx, suspIdx, gridSW[suspIdx][weapIdx], `${s} × ${w}`,
                  () => onCell("sw", suspIdx, weapIdx))
              )}
              {places.map((p, placeIdx) =>
                celula(n + weapIdx, n + placeIdx, gridWP[weapIdx][placeIdx], `${w} × ${p}`,
                  () => onCell("wp", weapIdx, placeIdx))
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function App() {
  const [suspects, setSuspects] = useState(DEFAULT_SUSPECTS);
  const [weapons, setWeapons] = useState(DEFAULT_WEAPONS);
  const [places, setPlaces] = useState(DEFAULT_PLACES);
  const [gridSW, setGridSW] = useState(() => createMatrix(3, 3)); // [s][w]
  const [gridSP, setGridSP] = useState(() => createMatrix(3, 3)); // [s][p]
  const [gridWP, setGridWP] = useState(() => createMatrix(3, 3)); // [w][p]
  const [history, setHistory] = useState([]);

  const n = suspects.length;

  const pushHistory = useCallback(() => {
    setHistory((h) => [
      ...h.slice(-30),
      { sw: deepClone(gridSW), sp: deepClone(gridSP), wp: deepClone(gridWP) },
    ]);
  }, [gridSW, gridSP, gridWP]);

  const undo = useCallback(() => {
    if (history.length === 0) return;
    const prev = history[history.length - 1];
    setGridSW(prev.sw);
    setGridSP(prev.sp);
    setGridWP(prev.wp);
    setHistory((h) => h.slice(0, -1));
  }, [history]);

  const resetGrids = useCallback(() => {
    setGridSW(createMatrix(n, n));
    setGridSP(createMatrix(n, n));
    setGridWP(createMatrix(n, n));
    setHistory([]);
    setCulprit(null);
  }, [n]);

  const resetNames = useCallback(() => {
    setSuspects([...DEFAULT_SUSPECTS]);
    setWeapons([...DEFAULT_WEAPONS]);
    setPlaces([...DEFAULT_PLACES]);
  }, []);

  const handleCell = useCallback(
    (gridName, r, c) => {
      pushHistory();
      const sw = deepClone(gridSW);
      const sp = deepClone(gridSP);
      const wp = deepClone(gridWP);
      const grid = gridName === "sw" ? sw : gridName === "sp" ? sp : wp;
      const cur = grid[r][c];
      // Ciclo livre: vazio → ✕ → ✓ → vazio (sem restrições)
      grid[r][c] = cur === 0 ? -1 : cur === -1 ? 1 : 0;

      setGridSW(sw);
      setGridSP(sp);
      setGridWP(wp);
    },
    [gridSW, gridSP, gridWP, pushHistory]
  );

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

  const [culprit, setCulprit] = useState(null); // índice do suspeito culpado

  const swConfirms = gridSW.flat().filter((v) => v === 1).length;
  const spConfirms = gridSP.flat().filter((v) => v === 1).length;
  const wpConfirms = gridWP.flat().filter((v) => v === 1).length;
  const totalConfirms = swConfirms + spConfirms + wpConfirms;
  const totalNeeded = n * 3; // n confirmações em cada uma das 3 grids
  const solved = swConfirms === n && spConfirms === n && wpConfirms === n;

  // Deduções: um trio por suspeito, com lacunas até haver confirmação
  const deductions = (() => {
    const list = [];
    for (let s = 0; s < n; s++) {
      const w = gridSW[s].indexOf(1);
      const p = gridSP[s].indexOf(1);
      list.push({
        suspect: suspects[s],
        weapon: w !== -1 ? weapons[w] : null,
        place: p !== -1 ? places[p] : null,
        complete: w !== -1 && p !== -1,
      });
    }
    return list;
  })();

  // Monta o trio do culpado selecionado
  const solution = (() => {
    if (!solved || culprit === null) return null;
    const w = gridSW[culprit].indexOf(1);
    const p = gridSP[culprit].indexOf(1);
    if (w === -1 || p === -1) return null;
    return { suspect: suspects[culprit], weapon: weapons[w], place: places[p] };
  })();

  return (
    <>
      <header className="topo">
        <div className="topo-conteudo">
          <img src="/murdle_icon.webp" alt="" width="60" height="60" />
          <div>
            <h1>Murdle</h1>
            <p>Quadro Lógico de Dedução</p>
          </div>
        </div>
      </header>

      <main className="mesa">
        <div className="principal">
          <div className="progresso">
            <span role="status">{solved ? "Puzzle resolvido!" : "Confirmações"}</span>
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

          <MurdleGrid
            suspects={suspects}
            weapons={weapons}
            places={places}
            gridSW={gridSW}
            gridSP={gridSP}
            gridWP={gridWP}
            onCell={handleCell}
            onRenameSuspect={renameSuspect}
            onRenameWeapon={renameWeapon}
            onRenamePlace={renamePlace}
          />

          <p className="dica">
            Cada toque na célula: vazio → ✕ → ✓ → vazio.
            <br />
            Toque no nome de qualquer suspeito, arma ou local para editar.
          </p>

          <div className="acoes">
            <button type="button" className="botao botao-principal" onClick={undo} disabled={history.length === 0}>
              Desfazer
            </button>
            <button type="button" className="botao botao-limpar" onClick={resetGrids}>
              Limpar grid
            </button>
            <button type="button" className="botao botao-discreto" onClick={resetNames}>
              Limpar nomes
            </button>
          </div>
        </div>

        <div className="notas">
          {solved && (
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

          <section className="deducoes" aria-labelledby="titulo-deducoes">
            <h2 id="titulo-deducoes">Deduções</h2>
            <ul>
              {deductions.map((d, i) => (
                <li key={i}>
                  <span className={`deducoes-sinal ${d.complete ? "completo" : ""}`}>
                    <Marca value={d.complete ? 1 : 0} />
                  </span>
                  <div>
                    <strong>{d.suspect}</strong>
                    {" → "}
                    {d.weapon ?? <em>arma?</em>}
                    {" no "}
                    {d.place ?? <em>local?</em>}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </main>
    </>
  );
}
