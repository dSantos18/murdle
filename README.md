# Murdle - Quadro Lógico de Dedução

Quadro lógico para resolver puzzles do tipo **Murdle**, com 3 suspeitos, 3 armas e 3 locais. Tem modo solo e modo em família.

## Solo

- Três grids: Suspeitos × Armas, Suspeitos × Locais, Armas × Locais
- Toque para alternar: vazio → ✕ → ✓ → vazio (marcação livre)
- Nomes editáveis, desfazer e detecção de puzzle resolvido
- Funciona sem a API

## Jogar em família

1. O anfitrião informa apelido e nomes do caso; o app gera PIN de 6 dígitos e QR code com o link.
2. Os demais entram pelo link ou PIN, até o início da partida (2 a 12 jogadores).
3. Cada pessoa marca a própria grade, que fica só no aparelho dela, e, com a grade completa (9 confirmações), envia sua dedução, que fica registrada e não muda.
4. O anfitrião encerra e todos veem as deduções. Ele clica em quem acertou (ou informa a solução, se ninguém acertou) e o resultado aparece para todos. Vence quem acerta os três itens.
5. "Jogar de novo" abre outra rodada na mesma sala, com os mesmos jogadores e os nomes do novo caso.

A sessão e a grade ficam no `localStorage`: recarregar a página volta para a sala. Há uma sessão por navegador. A sala expira 24 horas após a última alteração. O anfitrião pode excluí-la antes, em qualquer fase, pelo botão "Excluir sala" na própria sala ou no menu; ela some para todos.

### Servidor

| Arquivo | Papel |
|---|---|
| `api/sala.js` | Vercel Function (`GET` consulta, `POST` ações) |
| `server/http.js` | Entrada HTTP, limite de tentativas e erros |
| `server/sala.js` | Regras, autorização e transições |
| `server/neon-room-store.js` | Armazenamento: criação exclusiva, troca atômica por versão e expiração |

- O PIN só permite entrar. Cada jogador tem um token, e o anfitrião tem um segundo token para gerir a sala. O banco guarda apenas o hash.
- Acusações alheias só saem do servidor depois do encerramento, quando ninguém mais pode enviar.
- Limite por IP a cada 10 minutos: 10 criações e 40 entradas.

## Configuração

`DATABASE_URL` (Neon Postgres), conforme `.env.example`. As tabelas são criadas no primeiro uso. Sem a variável, a API responde 503.

## Desenvolvimento local

```bash
npm install
npm run dev          # interface; a API não é servida pelo Vite
npm run dev:memoria  # interface + API com salas em memória, só para teste
npm test
```

Para usar o banco real localmente: `vercel dev` com `DATABASE_URL` em `.env.local`.

## Deploy no Vercel

Framework Preset **Vite**, com `DATABASE_URL` definida no projeto.

## Stack

React 18, Vite 6, Vercel Functions, Neon Postgres, `qrcode-generator` (QR gerado no navegador).
