# Jesga's Office

Precisa de Node 22+, pnpm e Docker, tudo dentro do WSL.

```bash
pnpm setup:tudo   # instala, compila, sobe o banco e cria as tabelas
pnpm dev          # abra http://127.0.0.1:3000
pnpm check        # compila e testa (banco ligado)
```

Hoje os eventos são uma gravação tocada pelo servidor. Nenhuma IA roda dentro do app ainda.

## Claude e Codex no mesmo projeto

```bash
pnpm agente revisar codex  T01
pnpm agente fazer   codex  T02
pnpm agente revisar claude T02
git merge --no-ff tarefa/T02   # só depois de você olhar o diff
```

Cada tarefa roda em `../jesgas-office-T00`, em uma branch própria. A divisão está em `docs/plano.md`.
