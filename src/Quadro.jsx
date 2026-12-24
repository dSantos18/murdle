import React, { useState, useRef, useEffect } from "react";

const ESTADOS = {
  "0": { classe: "", nome: "vazio" },
  "-1": { classe: "descartado", nome: "descartado" },
  "1": { classe: "confirmado", nome: "confirmado" },
};

export function Marca({ value }) {
  if (value === 0) return null;
  return (
    <svg className="marca" viewBox="0 0 24 24" aria-hidden="true">
      <path d={value === 1 ? "M4 13l5 5L20 6" : "M5 5l14 14M19 5L5 19"} />
    </svg>
  );
}

// Rótulo só de leitura, usado na sala
function RotuloFixo({ value, vertical = false, ativo = false, divisa = false }) {
  const classes = ["rotulo", vertical ? "rotulo-coluna" : "rotulo-linha"];
  if (ativo) classes.push("na-mira");
  if (divisa) classes.push("divisa");
  return (
    <th scope={vertical ? "col" : "row"} className={classes.join(" ")}>
      <div className="rotulo-botao rotulo-fixo" title={value}><span>{value}</span></div>
    </th>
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
export function MurdleGrid({
  suspects, weapons, places,
  gridSW, gridSP, gridWP,
  onCell,
  onRenameSuspect, onRenameWeapon, onRenamePlace,
}) {
  const Rotulo = onRenameSuspect ? EditableHeader : RotuloFixo; // na sala os nomes são os do anfitrião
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
              <Rotulo
                key={"s" + i}
                value={s}
                onChange={(v) => onRenameSuspect(i, v)}
                vertical
                ativo={mira?.col === i}
              />
            ))}
            {places.map((p, i) => (
              <Rotulo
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
              <Rotulo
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
              <Rotulo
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
