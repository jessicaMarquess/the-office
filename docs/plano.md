# Plano

| Tarefa | Quem faz | Quem revisa | Depende de | Situação |
|---|---|---|---|---|
| T01 Base: contrato, servidor, stream e cena ao vivo | Claude | Codex | | revisada pelo Codex, 4 pontos corrigidos |
| T02 Cena em módulos TypeScript | Codex | Claude | T01 | pronta, revisada pelo Claude |
| T03 Orquestrador e aprovações | Claude | Codex | T01 | revisada pelo Codex, 5 pontos corrigidos |
| T04 TestRunner (Waldisney) | Codex | Claude | T01 | a fazer |
| T05 ClaudeRunner em worktree e container (Creusa) | Claude | Codex | T03 | ficha a escrever |
| T06 CodexRunner (Genivaldo) | Codex | Claude | T05 | ficha a escrever |

T02, T03 e T04 não disputam arquivos e podem rodar ao mesmo tempo.

## Por que essa divisão
O Claude fica com o que atravessa o sistema. O Codex fica com tarefas fechadas, em pastas próprias. Quem escreve não revisa.
