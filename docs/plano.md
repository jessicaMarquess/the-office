# Plano

| Tarefa | Quem faz | Quem revisa | Depende de | Situação |
|---|---|---|---|---|
| T01 Base: contrato, servidor, stream e cena ao vivo | Claude | Codex | | revisada pelo Codex, 4 pontos corrigidos |
| T02 Cena em módulos TypeScript | Codex | Claude | T01 | pronta, revisada pelo Claude |
| T03 Orquestrador e aprovações | Claude | Codex | T01 | revisada pelo Codex, 5 pontos corrigidos |
| T04 TestRunner (Waldisney) | Codex | Claude | T01 | pronta, revisada pelo Claude, 3 pontos corrigidos. Na T07, rodar dentro de um container |
| T05 Primeira entrega real (Neuza e Creusa com Claude) | Claude | Codex | T03 | revisada pelo Codex, 6 pontos corrigidos, testada com a API real |
| T06 CodexRunner (Genivaldo) | Codex | Claude | T05 | ficha a escrever |
| T07 Testes, revisão e design reais (Waldisney, Zuleide e Adalberto) | a definir | a definir | T04, T05 | ficha a escrever |
| T08 Projetos existentes | Claude | Codex | T05 com o teste real | revisada pelo Codex, 7 pontos corrigidos, testada com a API real |
| T09 Referências no pedido (Whimsical, prints e textos) | Codex | Claude | T08 | implementada, falta teste real com o Whimsical |
| T10 Pedido em modal e ditado por voz | Claude | Codex | T08 | revisada pelo Codex, 1 ponto corrigido, falta testar com o microfone |

Ordem sugerida: teste real da T05, T04, parte de testes da T07, T08 e T09. A T08 pode vir antes da T07, porque entrega em uma branch separada, mas sem testes de verdade.

## Por que essa divisão
O Claude fica com o que atravessa o sistema. O Codex fica com tarefas fechadas, em pastas próprias. Quem escreve não revisa.
