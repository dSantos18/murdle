// Repositório em memória, só para testes. Guarda texto para isolar as cópias, como o banco.
export function criarRepositorioMemoria() {
  const salas = new Map();
  const contadores = new Map();
  const pausa = () => new Promise((ok) => setImmediate(ok)); // abre espaço para intercalar requisições
  return {
    salas,
    async criar(pin, sala) {
      await pausa();
      if (salas.has(pin)) return false;
      salas.set(pin, JSON.stringify(sala));
      return true;
    },
    async obter(pin) {
      await pausa();
      return salas.has(pin) ? JSON.parse(salas.get(pin)) : null;
    },
    async trocar(pin, versao, sala) {
      await pausa();
      if (!salas.has(pin)) return "ausente";
      if (JSON.parse(salas.get(pin)).versao !== versao) return "conflito";
      salas.set(pin, JSON.stringify(sala));
      return "ok";
    },
    async excluir(pin) {
      await pausa();
      salas.delete(pin);
    },
    async contar(chave) {
      contadores.set(chave, (contadores.get(chave) ?? 0) + 1);
      return contadores.get(chave);
    },
  };
}
