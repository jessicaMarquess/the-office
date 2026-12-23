# Jesga's Office

Precisa de Node 22+, pnpm e Docker, tudo dentro do WSL.

```bash
pnpm setup:tudo   # instala, compila, sobe o banco e cria as tabelas
pnpm dev          # abra http://127.0.0.1:3000
pnpm check        # compila e testa (banco ligado)
```

Por padrão (`ENGINE=fake`) o trabalho dos agentes é fingido e nada é cobrado.
Os testes criam e apagam um banco próprio, sem tocar no seu.

## IA de verdade

A Neuza planeja e a Creusa escreve o código com o Claude. Testes e revisão ainda são simulados, e a tela avisa.

1. Copie `apps/agent-claude/.env.example` para `apps/agent-claude/.env` e coloque a chave de API ali. Ela é cobrada por uso.
2. Rode `pnpm agentes:ligar`. Repita sempre que trocar a chave ou o código em `apps/agent-claude`.
3. Em `apps/server/.env`, coloque `ENGINE=claude` e reinicie o app.

Cada projeto vira uma pasta com Git em `../jesgas-entregas`. A pasta `.trabalho` é só para olhar: é refeita a cada ajuste.

**Gasto:** `PROJECT_BUDGET_USD` limita o projeto e `RUN_BUDGET_USD`, cada etapa. O valor é uma estimativa e pode passar um pouco, então coloque também um limite de gasto no Console da Anthropic. Se o app for desligado no meio de uma etapa, o teto dela inteiro conta como gasto.

**Isolamento:** cada etapa roda em um container sem internet, que só enxerga a pasta do projeto. A chave fica em outro container, o repassador.

## Claude e Codex no mesmo projeto

```bash
pnpm agente revisar codex  T01
pnpm agente fazer   codex  T02
pnpm agente revisar claude T02
git merge --no-ff tarefa/T02   # só depois de você olhar o diff
```

Cada tarefa roda em `../jesgas-office-T00`, em uma branch própria. A divisão está em `docs/plano.md`.
