/*
 * Armazenamento das salas no Neon (Postgres via HTTP). A interface está descrita em sala.js.
 * Cada sala é um documento JSON; o campo `versao` do documento controla a concorrência.
 * Falhas de banco viram um erro neutro: a mensagem original pode conter dados da conexão ou da sala.
 */
import { neon } from "@neondatabase/serverless";

const TTL_SEGUNDOS = 24 * 60 * 60; // renovado a cada escrita
const TRAVA_ESQUEMA = 718293401; // identificador arbitrário

// Compartilhados entre requisições: o repositório é recriado a cada uma
let sql;
let esquemaPronto;

/** Cria as tabelas uma vez por instância; em caso de falha, a próxima chamada tenta de novo. */
function garantirEsquema(db) {
  // IF NOT EXISTS não é seguro entre conexões simultâneas; a trava evita a corrida
  esquemaPronto ??= db
    .transaction([
      db`SELECT pg_advisory_xact_lock(${TRAVA_ESQUEMA}::bigint)`,
      db`CREATE TABLE IF NOT EXISTS murdle_salas (
        pin text PRIMARY KEY,
        documento jsonb NOT NULL,
        expira_em timestamptz NOT NULL
      )`,
      db`CREATE INDEX IF NOT EXISTS murdle_salas_expira_em_idx ON murdle_salas (expira_em)`,
      db`CREATE TABLE IF NOT EXISTS murdle_limites (
        chave text PRIMARY KEY,
        total integer NOT NULL,
        expira_em timestamptz NOT NULL
      )`,
      db`CREATE INDEX IF NOT EXISTS murdle_limites_expira_em_idx ON murdle_limites (expira_em)`,
    ])
    .catch((erro) => {
      esquemaPronto = undefined;
      throw erro;
    });
  return esquemaPronto;
}

/** Registra só o SQLSTATE, sem a mensagem original. */
function registrarFalha(operacao, erro) {
  const estado = /^[0-9A-Z]{5}$/.test(erro?.code) ? erro.code : "n/d";
  console.error(`[neon] falha em ${operacao} (SQLSTATE: ${estado})`);
}

async function executar(operacao, consultar) {
  try {
    sql ??= neon(process.env.DATABASE_URL);
    await garantirEsquema(sql);
    return await consultar(sql);
  } catch (erro) {
    registrarFalha(operacao, erro);
    throw new Error(`Neon falhou em ${operacao}`);
  }
}

/** Falha na limpeza não invalida a operação principal, já gravada. */
async function limpar(consulta) {
  try {
    await consulta;
  } catch (erro) {
    registrarFalha("limpeza", erro);
  }
}

export function criarRepositorioNeon() {
  if (!process.env.DATABASE_URL) throw new Error("Defina DATABASE_URL.");

  return {
    // Reaproveita o PIN somente se a sala anterior já expirou
    criar(pin, sala) {
      return executar("criar", async (db) => {
        const linhas = await db`
          INSERT INTO murdle_salas AS s (pin, documento, expira_em)
          VALUES (${pin}, ${JSON.stringify(sala)}::jsonb, now() + ${TTL_SEGUNDOS}::integer * interval '1 second')
          ON CONFLICT (pin) DO UPDATE
            SET documento = EXCLUDED.documento, expira_em = EXCLUDED.expira_em
            WHERE s.expira_em <= now()
          RETURNING pin`;
        await limpar(db`
          DELETE FROM murdle_salas
          WHERE expira_em <= now() AND pin IN (
            SELECT pin FROM murdle_salas WHERE expira_em <= now()
            ORDER BY expira_em LIMIT 100 FOR UPDATE SKIP LOCKED
          )`);
        return linhas.length === 1;
      });
    },

    obter(pin) {
      return executar("obter", async (db) => {
        const [linha] = await db`
          SELECT documento FROM murdle_salas WHERE pin = ${pin} AND expira_em > now()`;
        return linha?.documento ?? null;
      });
    },

    // Comparação e gravação no mesmo UPDATE: a trava da linha garante um único vencedor por versão
    trocar(pin, versao, sala) {
      return executar("trocar", async (db) => {
        const [{ gravou, existe }] = await db`
          WITH gravada AS (
            UPDATE murdle_salas
            SET documento = ${JSON.stringify(sala)}::jsonb,
                expira_em = now() + ${TTL_SEGUNDOS}::integer * interval '1 second'
            WHERE pin = ${pin}
              AND (documento->>'versao')::integer = ${versao}::integer
              AND expira_em > now()
            RETURNING pin
          )
          SELECT EXISTS (SELECT 1 FROM gravada) AS gravou,
                 EXISTS (SELECT 1 FROM murdle_salas WHERE pin = ${pin} AND expira_em > now()) AS existe`;
        if (gravou) return "ok";
        return existe ? "conflito" : "ausente";
      });
    },

    excluir(pin) {
      return executar("excluir", (db) => db`DELETE FROM murdle_salas WHERE pin = ${pin}`);
    },

    // Contador por janela, usado no limite de tentativas; o prazo conta da primeira tentativa
    contar(chave, janelaSegundos) {
      return executar("contar", async (db) => {
        const [{ total }] = await db`
          INSERT INTO murdle_limites AS l (chave, total, expira_em)
          VALUES (${chave}, 1, now() + ${janelaSegundos}::integer * interval '1 second')
          ON CONFLICT (chave) DO UPDATE
            SET total = CASE WHEN l.expira_em <= now() THEN 1 ELSE l.total + 1 END,
                expira_em = CASE WHEN l.expira_em <= now() THEN EXCLUDED.expira_em ELSE l.expira_em END
          RETURNING total`;
        // Só ao abrir uma janela, para não somar uma consulta a cada tentativa
        if (total === 1) {
          await limpar(db`
            DELETE FROM murdle_limites
            WHERE expira_em <= now() AND chave IN (
              SELECT chave FROM murdle_limites WHERE expira_em <= now()
              ORDER BY expira_em LIMIT 100 FOR UPDATE SKIP LOCKED
            )`);
        }
        return total;
      });
    },
  };
}
