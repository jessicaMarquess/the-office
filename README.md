# Jesga's Office

Precisa de Node 22+, pnpm e Docker, tudo dentro do WSL.

```bash
pnpm setup:tudo   # instala, compila, sobe o banco e cria as tabelas
pnpm dev          # abra http://127.0.0.1:3000
pnpm check        # compila e testa (banco ligado)
```

Etapas, aprovações, pausa e retomada são reais. O trabalho dos agentes ainda é fingido: nenhuma IA roda dentro do app.
Os testes criam e apagam um banco próprio, sem tocar no seu.

## Claude e Codex no mesmo projeto

```bash
pnpm agente revisar codex  T01
pnpm agente fazer   codex  T02
pnpm agente revisar claude T02
git merge --no-ff tarefa/T02   # só depois de você olhar o diff
```

Cada tarefa roda em `../jesgas-office-T00`, em uma branch própria. A divisão está em `docs/plano.md`.
