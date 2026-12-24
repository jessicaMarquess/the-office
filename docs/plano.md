# Plano

| Tarefa | Quem faz | Quem revisa | Depende de | Situação |
|---|---|---|---|---|
| T01 Base: contrato, servidor, stream e cena ao vivo | Claude | Codex | | revisada pelo Codex, 4 pontos corrigidos |
| T02 Cena em módulos TypeScript | Codex | Claude | T01 | pronta, revisada pelo Claude |
| T03 Orquestrador e aprovações | Claude | Codex | T01 | revisada pelo Codex, 5 pontos corrigidos |
| T04 TestRunner (Waldisney) | Codex | Claude | T01 | pronta, revisada pelo Claude, 3 pontos corrigidos |
| T05 Primeira entrega real (Neuza e Creusa com Claude) | Claude | Codex | T03 | revisada pelo Codex, 6 pontos corrigidos, testada com a API real |
| T06 CodexRunner (Genivaldo) | Codex, depois da prova feita pelo Claude | Claude | T07 com o teste real, T11 | ficha pronta, prova do login montada e esperando a Jessica entrar |
| T07 Testes, revisão e design reais (Waldisney, Zuleide e Adalberto) | Claude | Codex | T04, T05, T08, T09 | revisada pelo Codex, 6 pontos corrigidos, falta o teste com a API real |
| T08 Projetos existentes | Claude | Codex | T05 com o teste real | revisada pelo Codex, 7 pontos corrigidos, testada com a API real |
| T09 Referências no pedido (Whimsical, prints e textos) | Codex | Claude | T08 | pronta, revisada pelo Claude, testada com imagens reais do Projeto XYZ |
| T10 Pedido em modal e ditado por voz | Claude | Codex | T08 | revisada pelo Codex, 1 ponto corrigido, falta testar com o microfone |
| T11 Projeto novo com a stack pedida | Claude | Codex | T07 | implementada, falta a revisão e o teste real |

Ordem sugerida: T11, prova da T06 e T06. Falta o teste da Jessica com o microfone (T10).

## Por que essa divisão
O Claude fica com o que atravessa o sistema. O Codex fica com tarefas fechadas, em pastas próprias. Quem escreve não revisa.
