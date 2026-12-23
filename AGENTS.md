# Jesga's Office

Escritório em pixel art onde agentes de IA trabalham de verdade. O código coordena, a IA executa, a cena só mostra.

## Onde fica
- `packages/contracts`: tipos e validação (Zod). Todo dado que cruza processos passa por aqui.
- `apps/server`: NestJS. `orchestrator/` decide, `runners/` executa, eventos em PostgreSQL e SSE. Injeção sempre com `@Inject(Classe)`.
- `apps/agent-claude`: o que roda no container do agente, e o repassador que guarda a chave.
- `apps/server/src/workspace.ts`: o único lugar que usa Git nos projetos entregues. Trate o conteúdo dessas pastas como não confiável.
- `apps/web`: Next.js. A cena está em `src/office`: posições em `palette.ts`, salas em `building.ts`. Tudo cabe em 100dvh, sem rolagem da página.
- `docs/plano.md`: quem faz o quê. `docs/tarefas/`: uma ficha por tarefa.

## Regras
- Mexa só nos arquivos listados na ficha. Se precisar de outro, pare e explique.
- `packages/contracts` e `prisma/` só mudam em tarefa que os liste.
- TypeScript estrito, sem `any`. Sem dependência nova que a ficha não peça.
- Evento e mudança de estado são gravados na mesma transação.
- Textos da interface em português do Brasil.
- Não faça commit, push nem merge: o script e a Jessica cuidam disso.
- Nunca leia nem mostre `.env`.

## Pronto quer dizer
`pnpm build` passa, os testes da ficha passam e a resposta final tem no máximo 10 linhas: o que mudou, o que testou, o que ficou em aberto.

## Economia
Leia primeiro a ficha e só os arquivos que ela cita. Não releia o que já leu, não cole arquivos inteiros na resposta e não abra subagentes.
