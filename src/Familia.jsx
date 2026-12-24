import React, { useEffect, useMemo, useRef, useState } from "react";
import qrcode from "qrcode-generator";
import { MurdleGrid, Marca } from "./Quadro.jsx";
import { AcoesGrade, Progresso } from "./PainelGrade.jsx";
import { useGrade } from "./useGrade.js";
import { chamarApi, useSala } from "./useSala.js";
import {
  chaveEntrada, chaveGrade, gravarSessao, lerSessao, limparLink, marcarSalaAberta, pinDoLink,
} from "./armazenamento.js";

const CATEGORIAS = [
  { lista: "suspeitos", item: "suspeito", titulo: "Suspeitos", singular: "Suspeito" },
  { lista: "armas", item: "arma", titulo: "Armas", singular: "Arma" },
  { lista: "locais", item: "local", titulo: "Locais", singular: "Local" },
];
const CONFIG_VAZIA = { suspeitos: ["", "", ""], armas: ["", "", ""], locais: ["", "", ""] };

// Executa uma ação de cada vez e guarda a mensagem de erro
function useEnvio() {
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState("");
  const montado = useRef(false);
  useEffect(() => {
    montado.current = true;
    return () => { montado.current = false; };
  }, []);
  const enviar = async (acao) => {
    if (enviando) return;
    setEnviando(true);
    setErro("");
    try {
      await acao();
    } catch (e) {
      if (montado.current) setErro(e.message);
    } finally {
      if (montado.current) setEnviando(false);
    }
  };
  return { enviando, erro, enviar };
}

const Erro = ({ children }) => (children ? <p className="aviso aviso-erro" role="alert">{children}</p> : null);

function CampoApelido({ valor, aoMudar }) {
  return (
    <label className="campo">
      Seu apelido
      <input value={valor} onChange={(e) => aoMudar(e.target.value)} maxLength={20} autoComplete="nickname" required />
    </label>
  );
}

function CamposConfig({ config, aoMudar }) {
  const mudar = (lista, i, valor) =>
    aoMudar({ ...config, [lista]: config[lista].map((v, k) => (k === i ? valor : v)) });
  return CATEGORIAS.map(({ lista, titulo, singular }) => (
    <fieldset key={lista} className="categoria">
      <legend>{titulo}</legend>
      {config[lista].map((valor, i) => (
        <input
          key={i}
          className="maiusculas"
          aria-label={`${singular} ${i + 1}`}
          placeholder={`${singular} ${i + 1}`}
          value={valor}
          maxLength={30}
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          required
          onChange={(e) => mudar(lista, i, e.target.value)}
        />
      ))}
    </fieldset>
  ));
}

function CriarSala({ aoEntrar, aoVoltar }) {
  const [apelido, setApelido] = useState("");
  const [config, setConfig] = useState(CONFIG_VAZIA);
  const { enviando, erro, enviar } = useEnvio();
  const criar = (e) => {
    e.preventDefault();
    enviar(async () => aoEntrar(await chamarApi({ corpo: { acao: "criar", apelido, config } })));
  };
  return (
    <form className="folha" onSubmit={criar}>
      <h2>Criar sala</h2>
      <p>Copie do caso os nomes dos suspeitos, armas e locais. Você também joga.</p>
      <CampoApelido valor={apelido} aoMudar={setApelido} />
      <CamposConfig config={config} aoMudar={setConfig} />
      <Erro>{erro}</Erro>
      <div className="acoes">
        <button className="botao botao-principal" disabled={enviando}>{enviando ? "Criando…" : "Criar sala"}</button>
        <button type="button" className="botao botao-discreto" onClick={aoVoltar}>Voltar</button>
      </div>
    </form>
  );
}

function EntrarSala({ pinInicial, aoEntrar, aoVoltar }) {
  const [pin, setPin] = useState(pinInicial);
  const [apelido, setApelido] = useState("");
  const { enviando, erro, enviar } = useEnvio();
  const entrar = (e) => {
    e.preventDefault();
    enviar(async () => aoEntrar(await chamarApi({
      corpo: { acao: "entrar", pin, apelido, chave: chaveEntrada(pin) },
    })));
  };
  return (
    <form className="folha" onSubmit={entrar}>
      <h2>Entrar na sala</h2>
      <label className="campo">
        PIN da sala
        <input
          className="campo-pin"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
          inputMode="numeric"
          autoComplete="off"
          pattern="[0-9]{6}"
          title="6 dígitos"
          required
        />
      </label>
      <CampoApelido valor={apelido} aoMudar={setApelido} />
      <Erro>{erro}</Erro>
      <div className="acoes">
        <button className="botao botao-principal" disabled={enviando}>{enviando ? "Entrando…" : "Entrar"}</button>
        <button type="button" className="botao botao-discreto" onClick={aoVoltar}>Voltar</button>
      </div>
    </form>
  );
}

function Convite({ pin }) {
  const link = `${location.origin}/?sala=${pin}`;
  const [copiado, setCopiado] = useState(false);
  const { caminho, lado } = useMemo(() => {
    const qr = qrcode(0, "M");
    qr.addData(link);
    qr.make();
    const n = qr.getModuleCount();
    let d = "";
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + 4} ${y + 4}h1v1h-1z`;
    return { caminho: d, lado: n + 8 }; // 4 módulos de margem em volta
  }, [link]);
  const copiar = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopiado(true);
    } catch { /* sem permissão: o link segue visível para cópia manual */ }
  };
  return (
    <section className="folha convite" aria-labelledby="titulo-convite">
      <h2 id="titulo-convite">PIN da sala</h2>
      <p className="convite-pin">{pin}</p>
      <svg className="convite-qr" viewBox={`0 0 ${lado} ${lado}`} role="img" aria-label="QR code do link da sala" shapeRendering="crispEdges">
        <rect width={lado} height={lado} fill="#fff" />
        <path d={caminho} fill="#000" />
      </svg>
      <p className="convite-link">{link}</p>
      <button type="button" className="botao botao-contorno" onClick={copiar}>
        {copiado ? "Link copiado" : "Copiar link"}
      </button>
    </section>
  );
}

function ListaJogadores({ sala, comEntrega }) {
  const entregues = sala.jogadores.filter((j) => j.entregou).length;
  return (
    <section className="deducoes" aria-labelledby="titulo-jogadores">
      <h2 id="titulo-jogadores">
        {comEntrega ? `Deduções enviadas: ${entregues}/${sala.jogadores.length}` : `Jogadores: ${sala.jogadores.length}`}
      </h2>
      <ul>
        {sala.jogadores.map((j) => (
          <li key={j.id}>
            {comEntrega && (
              <span className={`deducoes-sinal ${j.entregou ? "completo" : ""}`}><Marca value={j.entregou ? 1 : 0} /></span>
            )}
            <div>
              <strong>{j.apelido}</strong>
              {j.anfitriao && " (anfitrião)"}
              {j.id === sala.eu.id && " (você)"}
              {comEntrega && <em>{j.entregou ? " enviou" : " investigando"}</em>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function EditarNomes({ sala, agir, aoFechar }) {
  const [config, setConfig] = useState(sala.config);
  const { enviando, erro, enviar } = useEnvio();
  const salvar = (e) => {
    e.preventDefault();
    enviar(async () => { await agir("configurar", { config }); aoFechar(); });
  };
  return (
    <form className="folha" onSubmit={salvar}>
      <h2>Editar nomes</h2>
      <CamposConfig config={config} aoMudar={setConfig} />
      <Erro>{erro}</Erro>
      <div className="acoes">
        <button className="botao botao-principal" disabled={enviando}>Salvar nomes</button>
        <button type="button" className="botao botao-discreto" onClick={aoFechar}>Cancelar</button>
      </div>
    </form>
  );
}

function Lobby({ sala, agir }) {
  const [editando, setEditando] = useState(false);
  const { enviando, erro, enviar } = useEnvio();
  const sozinho = sala.jogadores.length < 2;
  return (
    <div className="mesa">
      <div className="principal">
        <Convite pin={sala.pin} />
      </div>
      <div className="notas">
        <ListaJogadores sala={sala} />
        {editando ? (
          <EditarNomes sala={sala} agir={agir} aoFechar={() => setEditando(false)} />
        ) : (
          <section className="deducoes" aria-labelledby="titulo-caso">
            <h2 id="titulo-caso">O caso</h2>
            <ul>
              {CATEGORIAS.map(({ lista, titulo }) => (
                <li key={lista}><div><strong>{titulo}:</strong> {sala.config[lista].join(", ")}</div></li>
              ))}
            </ul>
          </section>
        )}
        {sala.eu.anfitriao ? (
          !editando && (
            <div>
              <Erro>{erro}</Erro>
              {sozinho && <p className="dica">Aguardando ao menos mais uma pessoa entrar.</p>}
              <div className="acoes">
                <button type="button" className="botao botao-principal" disabled={enviando || sozinho}
                  onClick={() => enviar(() => agir("iniciar"))}>
                  Iniciar partida
                </button>
                <button type="button" className="botao botao-discreto" onClick={() => setEditando(true)}>Editar nomes</button>
              </div>
            </div>
          )
        ) : (
          <p className="aviso" role="status">Aguardando o anfitrião iniciar a partida.</p>
        )}
      </div>
    </div>
  );
}

const Trio = ({ config, trio }) => (
  <>
    <strong>{config.suspeitos[trio.suspeito]}</strong> com <strong>{config.armas[trio.arma]}</strong> no local{" "}
    <strong>{config.locais[trio.local]}</strong>
  </>
);

// Escolha de suspeito + arma + local em duas etapas: seleção e revisão
function EscolherTrio({ titulo, descricao, alerta, rotuloEnviar = "Revisar", rotuloConfirmar, config, aoConfirmar }) {
  const [trio, setTrio] = useState({});
  const [revisando, setRevisando] = useState(false);
  const { enviando, erro, enviar } = useEnvio();
  const tituloRef = useRef(null);
  const faltam = CATEGORIAS.filter(({ item }) => trio[item] === undefined).map(({ singular }) => singular.toLowerCase());
  const completo = faltam.length === 0;
  const irPara = (revisao) => {
    setRevisando(revisao);
    tituloRef.current?.focus(); // o botão acionado some da tela
  };
  return (
    <section className="culpado">
      <h2 ref={tituloRef} tabIndex={-1}>{revisando ? "Revise antes de confirmar" : titulo}</h2>
      {revisando ? (
        <>
          <p className="culpado-resultado"><Trio config={config} trio={trio} /></p>
          <p className="culpado-alerta">{alerta}</p>
          <Erro>{erro}</Erro>
          <div className="acoes">
            <button type="button" className="botao botao-principal" disabled={enviando}
              onClick={() => enviar(() => aoConfirmar(trio))}>
              {enviando ? "Enviando…" : rotuloConfirmar}
            </button>
            <button type="button" className="botao botao-discreto" disabled={enviando} onClick={() => irPara(false)}>
              Voltar e alterar
            </button>
          </div>
        </>
      ) : (
        <>
          <p>{descricao}</p>
          {CATEGORIAS.map(({ lista, item, singular }) => (
            <div key={item} role="group" aria-label={singular} className="culpado-opcoes">
              <h3>{singular}</h3>
              {config[lista].map((nome, i) => (
                <button key={i} type="button" aria-pressed={trio[item] === i} onClick={() => setTrio({ ...trio, [item]: i })}>
                  {nome}
                </button>
              ))}
            </div>
          ))}
          <p role="status">{completo ? "" : `Falta escolher: ${faltam.join(", ")}.`}</p>
          <div className="acoes">
            <button type="button" className="botao botao-principal" disabled={!completo} onClick={() => irPara(true)}>
              {rotuloEnviar}
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function EncerrarPartida({ sala, agir }) {
  const [confirmando, setConfirmando] = useState(false);
  const { enviando, erro, enviar } = useEnvio();
  const faltam = sala.jogadores.filter((j) => !j.entregou).map((j) => j.apelido);
  if (!confirmando) {
    return (
      <button type="button" className="botao botao-limpar" onClick={() => setConfirmando(true)}>Encerrar partida</button>
    );
  }
  return (
    <section className="folha">
      <h2>Encerrar a partida?</h2>
      <p>
        {faltam.length
          ? `Ainda não enviaram: ${faltam.join(", ")}. Depois de encerrar, não será possível enviar.`
          : "Todos enviaram. O próximo passo é informar o gabarito."}
      </p>
      <Erro>{erro}</Erro>
      <div className="acoes">
        <button type="button" className="botao botao-limpar" disabled={enviando} onClick={() => enviar(() => agir("encerrar"))}>
          Confirmar encerramento
        </button>
        <button type="button" className="botao botao-discreto" onClick={() => setConfirmando(false)}>Cancelar</button>
      </div>
    </section>
  );
}

function Partida({ sala, agir }) {
  const { config, eu, fase } = sala;
  const grade = useGrade(chaveGrade(sala.pin, eu.id));
  return (
    <div className="mesa">
      <div className="principal">
        <Progresso grade={grade} textoCompleto="Grade completa" />
        <MurdleGrid
          suspects={config.suspeitos}
          weapons={config.armas}
          places={config.locais}
          gridSW={grade.sw}
          gridSP={grade.sp}
          gridWP={grade.wp}
          onCell={grade.marcar}
        />
        <p className="dica">Cada toque na célula: vazio → ✕ → ✓ → vazio. Só você vê a sua grade.</p>
        <AcoesGrade grade={grade} />
      </div>
      <div className="notas">
        {fase === "encerrada" && (eu.anfitriao ? (
          <EscolherTrio
            key="gabarito"
            titulo="Informe o gabarito"
            descricao="Consulte a solução do caso."
            alerta="O resultado será revelado para todos e o gabarito não poderá mudar."
            rotuloConfirmar="Revelar resultado"
            config={config}
            aoConfirmar={(gabarito) => agir("revelar", { gabarito })}
          />
        ) : (
          <p className="aviso" role="status">Partida encerrada. Aguardando o anfitrião informar o gabarito.</p>
        ))}
        {eu.acusacao ? (
          <section className="folha" role="status">
            <h2>Dedução enviada e registrada</h2>
            <p><Trio config={config} trio={eu.acusacao} /></p>
          </section>
        ) : fase === "jogando" && !grade.solved ? (
          <section className="folha">
            <h2>Sua dedução</h2>
            <p>Para liberar o envio, cada bloco da grade precisa de 3 ✓:</p>
            <ul className="pendencias" role="status">
              {grade.pendencias.map(({ bloco, falta }) => (
                <li key={bloco}>
                  <strong>{bloco}:</strong> {falta > 0 ? `${falta === 1 ? "falta" : "faltam"} ${falta} ✓` : `${-falta} ✓ a mais`}
                </li>
              ))}
            </ul>
            <div className="acoes">
              <button type="button" className="botao botao-principal" disabled>Enviar dedução</button>
            </div>
          </section>
        ) : fase === "jogando" ? (
          <EscolherTrio
            key="acusacao"
            titulo="Sua dedução"
            descricao="Grade completa. Escolha quem foi, com qual arma e em qual local."
            alerta="Depois de enviada, a dedução fica registrada e não poderá ser alterada."
            rotuloEnviar="Enviar dedução"
            rotuloConfirmar="Confirmar envio"
            config={config}
            aoConfirmar={(acusacao) => agir("acusar", { acusacao })}
          />
        ) : (
          <p className="aviso">Você não enviou sua dedução.</p>
        )}
        <ListaJogadores sala={sala} comEntrega />
        {fase === "jogando" && eu.anfitriao && <EncerrarPartida sala={sala} agir={agir} />}
      </div>
    </div>
  );
}

function Resultado({ sala, aoSair }) {
  const { config, resultado } = sala;
  const vencedores = resultado.avaliados.filter((j) => j.venceu).map((j) => j.apelido);
  return (
    <div className="mesa mesa-unica">
      <section className="culpado" role="status">
        <h2>
          {vencedores.length === 0 ? "Ninguém acertou tudo" : vencedores.length === 1 ? "Venceu" : "Venceram"}
        </h2>
        {vencedores.length > 0 && <p className="vencedores">{vencedores.join(", ")}</p>}
        <p className="culpado-resultado">Foi <Trio config={config} trio={resultado.gabarito} /></p>
      </section>

      {resultado.avaliados.length > 0 && (
        <section className="deducoes" aria-labelledby="titulo-acusacoes">
          <h2 id="titulo-acusacoes">Deduções</h2>
          <ul>
            {resultado.avaliados.map((j) => (
              <li key={j.id} className="placar">
                <div className="placar-nome">
                  <strong>{j.apelido}{j.id === sala.eu.id && " (você)"}</strong>
                  <span>{j.total}/3{j.venceu && " · venceu"}</span>
                </div>
                <dl>
                  {CATEGORIAS.map(({ lista, item, singular }) => (
                    <div key={item} className={j.acertos[item] ? "acerto" : "erro"}>
                      <dt>{singular}</dt>
                      <dd>
                        <Marca value={j.acertos[item] ? 1 : -1} />
                        <span className="so-leitor">{j.acertos[item] ? "Acertou:" : "Errou:"} </span>
                        <span>{config[lista][j.acusacao[item]]}</span>
                      </dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
        </section>
      )}

      {resultado.naoEntregues.length > 0 && (
        <section className="deducoes" aria-labelledby="titulo-ausentes">
          <h2 id="titulo-ausentes">Não enviaram</h2>
          <ul>
            {resultado.naoEntregues.map((j) => (
              <li key={j.id}><div>{j.apelido}{j.id === sala.eu.id && " (você)"}</div></li>
            ))}
          </ul>
        </section>
      )}
      <div className="acoes">
        <button type="button" className="botao botao-principal" onClick={aoSair}>Jogar outro caso</button>
      </div>
    </div>
  );
}

function ExcluirSala({ sessao, aoExcluir }) {
  const [confirmando, setConfirmando] = useState(false);
  const { enviando, erro, enviar } = useEnvio();
  const { pin, tokenAnfitriao } = sessao;
  const excluir = async () => {
    try {
      await chamarApi({ token: tokenAnfitriao, corpo: { acao: "excluir", pin } });
    } catch (e) {
      if (e.codigo !== "sessao_invalida") throw e; // a sala já não existe: basta esquecê-la aqui
    }
    aoExcluir();
  };
  if (!confirmando) {
    return (
      <button type="button" className="botao botao-limpar excluir-sala" onClick={() => setConfirmando(true)}>
        Excluir sala {pin}
      </button>
    );
  }
  return (
    <section className="folha excluir-sala">
      <h2>Excluir a sala {pin}?</h2>
      <p>Ela será apagada para todos os jogadores, com as deduções e o resultado. Não dá para desfazer.</p>
      <Erro>{erro}</Erro>
      <div className="acoes">
        <button type="button" className="botao botao-limpar" disabled={enviando} onClick={() => enviar(excluir)}>
          {enviando ? "Excluindo…" : "Confirmar exclusão"}
        </button>
        <button type="button" className="botao botao-discreto" disabled={enviando} onClick={() => setConfirmando(false)}>
          Cancelar
        </button>
      </div>
    </section>
  );
}

function Sala({ sessao, aoExpirar, aoSair, aoExcluir }) {
  const { sala, semConexao, agir } = useSala(sessao, aoExpirar);
  return (
    <>
      {semConexao && <p className="faixa-conexao" role="status">Sem conexão com a sala. Tentando novamente…</p>}
      {!sala && <p className="carregando" role="status">Abrindo a sala {sessao.pin}…</p>}
      {sala?.fase === "lobby" && <Lobby sala={sala} agir={agir} />}
      {(sala?.fase === "jogando" || sala?.fase === "encerrada") && <Partida sala={sala} agir={agir} />}
      {sala?.fase === "revelada" && <Resultado sala={sala} aoSair={aoSair} />}
      {sala && sessao.tokenAnfitriao && <ExcluirSala sessao={sessao} aoExcluir={aoExcluir} />}
    </>
  );
}

export default function Familia() {
  const [pinLink, setPinLink] = useState(pinDoLink);
  const [sessao, setSessao] = useState(lerSessao);
  const [aviso, setAviso] = useState("");
  const [tela, setTela] = useState(() => {
    if (pinLink) return sessao?.pin === pinLink ? "sala" : "entrar";
    return sessao?.aberta ? "sala" : "menu";
  });

  useEffect(() => {
    marcarSalaAberta(tela === "sala");
    if (tela === "sala") limparLink();
  }, [tela, sessao]);

  const abrir = ({ pin, tokenJogador, tokenAnfitriao }) => {
    const nova = { pin, tokenJogador, tokenAnfitriao, aberta: true };
    gravarSessao(nova);
    setSessao(nova);
    setAviso("");
    setTela("sala");
  };
  const voltar = () => {
    limparLink();
    setPinLink("");
    setAviso("");
    setTela("menu");
  };
  const expirar = () => {
    gravarSessao(null);
    setSessao(null);
    setAviso("A sala não está mais disponível neste aparelho.");
    setTela(pinLink ? "entrar" : "menu");
  };

  const excluida = () => {
    gravarSessao(null);
    setSessao(null);
    voltar();
    setAviso("Sala excluída.");
  };

  return (
    <main className="familia">
      {aviso && <p className="aviso" role="status">{aviso}</p>}
      {tela === "menu" && (
        <section className="folha">
          <h2>Jogar em família</h2>
          <p>Cada pessoa investiga no próprio aparelho e envia sua dedução. O resultado sai para todos ao mesmo tempo.</p>
          <div className="menu">
            {sessao && (
              <button type="button" className="botao botao-principal" onClick={() => setTela("sala")}>
                Voltar à sala {sessao.pin}
              </button>
            )}
            <button type="button" className={`botao ${sessao ? "botao-contorno" : "botao-principal"}`} onClick={() => setTela("criar")}>
              Criar sala
            </button>
            <button type="button" className="botao botao-contorno" onClick={() => setTela("entrar")}>Entrar com PIN</button>
          </div>
          {sessao && <p className="dica">Criar ou entrar em outra sala substitui a sala {sessao.pin} neste aparelho.</p>}
        </section>
      )}
      {tela === "menu" && sessao?.tokenAnfitriao && <ExcluirSala sessao={sessao} aoExcluir={excluida} />}
      {tela === "criar" && <CriarSala aoEntrar={abrir} aoVoltar={voltar} />}
      {tela === "entrar" && <EntrarSala pinInicial={pinLink} aoEntrar={abrir} aoVoltar={voltar} />}
      {tela === "sala" && sessao && (
        <Sala key={sessao.tokenJogador} sessao={sessao} aoExpirar={expirar} aoSair={voltar} aoExcluir={excluida} />
      )}
    </main>
  );
}
