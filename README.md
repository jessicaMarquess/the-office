# Jesga's Office

Um escritório em pixel art onde agentes de IA trabalham de verdade. Você faz um pedido, a equipe planeja, escreve o código e só te chama nas decisões que importam. O resultado é uma pasta com Git na sua máquina ou uma branch em um projeto que você já tem.

> **O código coordena, a IA executa, a cena só mostra.**

## A equipe

| Personagem | Papel | Com `ENGINE=claude` |
|---|---|---|
| Neuza | PM: transforma o pedido em plano, tarefas e critérios de aceite | Claude |
| Adalberto | Design | Claude: guia visual, só quando o pedido cria ou refaz telas |
| Creusa | Dev front-end | Claude |
| Genivaldo | Dev back-end | ainda não participa (será o Codex) |
| Waldisney | Testes | sem IA: roda lint, tipos, testes e build em container |
| Zuleide | Revisão e entrega | Claude na revisão, Git na entrega |

Gertrude e Robisvaldo, os cachorros, cuidam da moral da equipe.

Por padrão (`ENGINE=fake`) todo o trabalho é simulado e nada é cobrado. Só as etapas, aprovações e eventos são reais.

## Como rodar

Precisa de Node 22+, pnpm e Docker. No Windows, tudo dentro do WSL.

```bash
pnpm setup:tudo   # instala, compila, sobe o banco e cria as tabelas
pnpm dev          # abra http://127.0.0.1:3000
pnpm check        # compila e testa (banco ligado)
```

Os testes criam e apagam um banco próprio e sempre usam o modo simulado.

### Com IA de verdade

1. Copie `apps/agent-claude/.env.example` para `apps/agent-claude/.env` e coloque ali a chave da API da Anthropic. Ela é cobrada por uso.
2. Rode `pnpm agentes:ligar`. Repita sempre que trocar a chave ou o código em `apps/agent-claude`.
3. Copie `apps/server/.env.example` para `apps/server/.env`, coloque `ENGINE=claude` e reinicie o app.

Cada projeto novo vira uma pasta em `../jesgas-entregas`. A subpasta `.trabalho` é só para olhar: ela é refeita a cada ajuste.

## Como usar

1. Clique em **Novo projeto**. No modal, escolha entre começar do zero ou mexer em um projeto que já existe e conte o que você quer, escrevendo ou falando.
   Use **Anexar**, arraste os arquivos ou cole uma imagem com **Ctrl+V**. São até 5 arquivos por pedido. Cada PNG, JPEG ou WebP pode ter até 5 MB e 8000 px por lado. Cada `.md` ou `.txt` em UTF-8 pode ter até 100 KB. **Os anexos vão para a API da Anthropic.** A equipe não abre links. Exporte o board do Whimsical em PNG e divida boards grandes por área.
2. A Neuza apresenta o plano em um modal. Confira as tarefas, os critérios de aceite, os arquivos que podem mudar e o que ela entendeu de cada anexo. Se algo ficou em dúvida, peça um ajuste antes de aprovar.
3. No fim, o modal volta com o resultado dos testes, os arquivos que mudaram e a pasta para conferir. Só depois da sua aprovação a entrega acontece.

Fechar o modal não decide nada nem apaga o texto ou os anexos, e um aviso no painel deixa voltar. Recarregar a página apaga o texto e os anexos do rascunho. A equipe faz um pedido de cada vez.

### Falar em vez de escrever

O botão **Falar** transcreve em português para o campo de texto, no pedido e nos ajustes. Quem transcreve é o navegador (Web Speech API), então use o Chrome ou o Edge. Não gasta crédito da Anthropic e o app não guarda o áudio, mas **no Chrome a voz é enviada ao Google**. O microfone desliga quando o modal fecha.

### Em um projeto que já existe

Precisa de `ENGINE=claude`. Aparecem os repositórios Git que estão ao lado da pasta do escritório e os que a equipe já entregou.

- A equipe trabalha em uma cópia do último commit. Mudanças sem commit ficam de fora.
- Aprovar cria a branch `escritorio/<nome>` no projeto original. A branch aberta e os seus arquivos não mudam: você junta quando quiser.
- Links, submódulos e arquivos com cara de segredo (`.env`, `*.pem`, `*.key`) não aparecem para os agentes. Um segredo escrito em um arquivo comum aparece.
- O código lido vai para a API da Anthropic. Em projeto de empresa ou de cliente, peça autorização antes.

### Projeto novo com stack

Diga a stack no pedido ou nos anexos. Sem isso, página simples sai em HTML, CSS e JavaScript puros.

- **O que dá:** projeto Node com TypeScript, inclusive com várias partes (`pnpm workspaces`), como React, NestJS e Prisma.
- **Pacotes:** o plano lista cada um, com a versão que o servidor conferiu no npm e o motivo. Aprovar o plano aprova só esses.
- **Uma etapa por vez:** o plano cobre a primeira e lista as próximas. Depois da entrega, peça a seguinte em **Um que já existe**.
- **Na entrega:** a tela mostra o comando para ligar o projeto. A equipe não o roda por você, e o banco só é testado aí.
- **Não dá:** outras linguagens, publicar e pacotes que dependem de script de instalação.

### O que o Waldisney testa

- **Projeto Node:** precisa de `package.json` e `package-lock.json` ou `pnpm-lock.yaml` na raiz, com commit. Ele roda, se existirem, `lint`, `typecheck`, `check`, `test` e `build`.
- **Projeto novo com pacotes:** faltar `typecheck`, `test` ou `build` reprova.
- **Página estática:** confere o `index.html`, os caminhos locais e a sintaxe dos arquivos JavaScript.
- **Falhou?** Em projeto existente, ele roda o mesmo passo no commit de partida. Se lá já falhava, avisa e não culpa a Creusa.
- **Fora do alcance:** outras linguagens e testes que precisam de internet, banco ou navegador. Também não roda scripts de instalação dos pacotes. O que não deu para testar aparece como "não verificado", nunca como aprovado.

Se as voltas de correção acabarem, dá para escolher **Seguir assim mesmo**. O problema volta a aparecer antes da entrega. Se ele veio dos testes, a Zuleide ainda revisa o código.

## Arquitetura

```mermaid
flowchart TB
  voce([Você]) --> web["<b>Web: Next.js</b><br/>painel e cena em pixel art"]

  subgraph servidor["Servidor: NestJS"]
    api["API REST e stream SSE"]
    orq["Orquestrador<br/>máquina de estados"]
    exe["Executor e runners<br/>simulado, Claude, testes, entrega"]
    ws["Workspace<br/>único que usa Git"]
    api --> orq
    orq <-- fila --> exe
    exe --> ws
  end

  subgraph docker["Docker"]
    agente["Container do agente<br/>Claude Agent SDK, sem internet"]
    rele["Repassador<br/>guarda a chave"]
    agente --> rele
    testes["Container de teste<br/>código do projeto, sem rede"]
  end

  web -- comandos --> api
  api -- "eventos ao vivo" --> web
  orq --> db[("PostgreSQL<br/>estado, fila e eventos")]
  ws --> entregas[("jesgas-entregas<br/>um repositório por projeto")]
  exe --> agente
  exe --> testes
  rele --> claude["API da Anthropic"]
```

| Pasta | O que faz |
|---|---|
| `packages/contracts` | Tipos e validação com Zod. Todo dado que cruza processos passa por aqui |
| `apps/server/src/orchestrator` | Decide o que acontece depois de cada etapa e tira execuções da fila |
| `apps/server/src/runners` | Um motor por tipo de trabalho, todos com a mesma interface |
| `apps/server/src/workspace.ts` | Único lugar que usa Git nos projetos entregues |
| `apps/agent-claude` | O que roda no container do agente, e o repassador |
| `apps/web/app` | O painel e os modais de pedido e de aprovação, com o ditado por voz |
| `apps/web/src/office` | A cena: prédio, personagens, movimento e leitura dos eventos |
| `docs` | Plano e uma ficha por tarefa |

## Do pedido à entrega

```mermaid
flowchart TD
  pedido([Você faz o pedido]) --> plano["Neuza escreve o plano"]
  plano --> ok1{"Você aprova<br/>o plano?"}
  ok1 -- ajustar --> plano
  ok1 -- sim --> design["Adalberto faz o design<br/>se estiver no plano"]
  design --> codigo["Creusa e Genivaldo codam"]
  codigo -- "uma tarefa por vez" --> testes{"Waldisney:<br/>testes passaram?"}
  testes -- sim --> revisao{"Zuleide:<br/>revisão aprovada?"}
  testes -- não --> volta["Volta com o motivo"]
  revisao -- não --> volta
  volta -- "até 3 voltas" --> codigo
  volta -- "passou do limite" --> ajuda["A equipe para<br/>e chama você"]
  ajuda -- "você orienta" --> codigo
  ajuda -- "seguir assim mesmo" --> revisao
  revisao -- sim --> ok2{"Você aprova<br/>o merge?"}
  ok2 -- ajustar --> codigo
  ok2 -- sim --> entrega([Entrega e festa])
```

A entrega de um projeto novo é o merge na `main` da pasta dele. Em um projeto que já existe, é uma branch `escritorio/<nome>`.

Existem três momentos em que a equipe espera você: **plano**, **merge** e **ajuda**. O teste vem antes da revisão para não gastar IA com código quebrado. Cada dev só recebe a próxima tarefa quando a anterior é aprovada. Hoje, com IA de verdade, o plano só tem tarefas do Adalberto e da Creusa.

### O caminho de um evento

```mermaid
sequenceDiagram
  actor V as Você
  participant W as Web
  participant S as Servidor
  participant B as PostgreSQL
  participant A as Container do agente

  V->>W: manda o pedido
  W->>S: POST /projects
  S->>B: projeto, tarefa e execução na fila
  W->>S: GET /projects/:id/events (SSE)
  S->>A: executa a Neuza
  A-->>S: plano em JSON
  S->>S: valida com Zod
  S->>B: aprovação pendente e evento
  S-->>W: Neuza levanta a mão
  V->>W: aprova
  W->>S: POST /approvals/:id/decision
  S->>A: executa a Creusa na pasta de trabalho
  A-->>S: Write index.html
  S->>B: grava o evento
  S-->>W: Creusa digita index.html
```

- O estado e o evento são gravados na mesma transação: se o servidor cair, ou tudo valeu ou nada valeu.
- O `seq` do banco define a ordem. O aviso em memória só diz "tem novidade".
- Se a tela cair, ela reconecta com `Last-Event-ID` e recebe o que perdeu.

## Fila e recuperação

A tabela `Run` também é a fila, então não há Redis nem outro serviço para manter.

```mermaid
stateDiagram-v2
  [*] --> fila
  fila --> executando: começa
  executando --> concluida: saída validada
  executando --> fila: 1ª falha ou sem sinal
  executando --> falhou: 2ª falha ou ajuda
  fila --> cancelada: cancelar
  executando --> cancelada: cancelar
  concluida --> [*]
  falhou --> [*]
  cancelada --> [*]
```

- Quem executa renova um sinal de vida. Sem sinal por 15 segundos, a execução volta para a fila com o mesmo id.
- Uma execução que falha de vez abre um pedido de ajuda para você.
- Cada commit da Creusa leva o id da execução. Se o servidor cair logo depois do commit, o trabalho é aproveitado em vez de refeito.
- Ao ligar, o servidor remove containers que sobraram de uma queda.

## Dados

```mermaid
erDiagram
  Project ||--o{ Task : tem
  Project ||--o{ Run : tem
  Project ||--o{ Approval : pede
  Project ||--o{ Event : registra
  Task ||--o{ Run : gera

  Project {
    uuid id PK
    string prompt
    string stage
    string status
    string engine
    string folder
    string repo
    string branch
  }
  Task {
    uuid id PK
    string agent
    json acceptance
    json paths
    int round
    int tries
  }
  Run {
    uuid id PK
    string kind
    string status
    int attempt
    int costMicros
    int reservedMicros
    datetime heartbeatAt
  }
  Approval {
    uuid id PK
    string gate
    string decision
    string feedback
  }
  Event {
    bigint seq PK
    json payload
    datetime at
  }
```

O diagrama mostra os campos principais. O modelo completo está em `apps/server/prisma/schema.prisma`.

## API

| Rota | Uso |
|---|---|
| `GET /repos` | Projetos existentes que podem ser escolhidos |
| `POST /projects` | Cria o projeto, novo ou em um existente (`repo`). Aceita `Idempotency-Key`. Só um projeto ativo por vez |
| `GET /projects/:id` | Estado atual, aprovação pendente, pasta e gasto |
| `GET /projects/:id/events` | Eventos ao vivo por SSE |
| `POST /projects/:id/pause` e `/resume` | Para de iniciar novas etapas, ou volta |
| `POST /projects/:id/cancel` | Cancela e interrompe o que estiver rodando |
| `POST /approvals/:id/decision` | Aprova ou pede ajuste. Clique repetido não decide duas vezes |

A API não tem login: ela foi feita para uso local, por uma pessoa.

## Segurança

O que um agente escreve é tratado como não confiável.

- **Container por execução:** sem privilégios, sistema de arquivos só leitura e limites de memória, CPU, processos e tempo. A Neuza e a Creusa também podem ler os anexos em `/referencias`, fora do projeto e só durante a execução.
- **Sem internet:** a rede do agente só alcança o repassador, que só encaminha duas rotas da API da Anthropic.
- **Chave isolada:** ela fica no repassador. O agente nunca a recebe.
- **Sem terminal:** a Creusa só pode ler, buscar, criar e editar arquivos, e só escreve nos caminhos combinados na tarefa. O servidor confere de novo antes do commit.
- **Testes sem rede:** o código do projeto roda em um container sem nenhuma rede, em uma cópia descartável sem segredos. As dependências são baixadas antes, em outro container, que recebe só os `package.json` e o lockfile e não executa scripts.
- **Pacotes com aprovação:** só entram os do plano aprovado, do registro do npm e na versão mostrada. O servidor gera o lockfile e recusa script de instalação, `.npmrc`, `.pnpmfile.cjs` e troca de versão. A Creusa consulta os pacotes em `/pacotes`, só para leitura.
- **Git só no servidor:** a pasta do agente não tem `.git`. Links simbólicos ou um `.git` plantado são recusados, e os hooks ficam desligados. Ao olhar um projeto que já existe, os filtros configurados nele também não rodam.
- **Sem surpresa nas suas pastas:** o app nunca reaproveita uma pasta que já existe, e a entrega para se houver mudanças suas nela.

## Gasto

Antes de cada etapa com IA, o servidor reserva o valor máximo dela. Quando ela termina, a reserva vira o custo informado pelo SDK. Sem saldo, a equipe para e chama você.

- `PROJECT_BUDGET_USD` limita o projeto e `RUN_BUDGET_USD`, cada etapa.
- O valor é uma **estimativa** e pode passar um pouco. Coloque também um limite no Console da Anthropic.
- Se o app cair no meio de uma etapa, a reserva inteira conta como gasto.

## Configuração

Em `apps/server/.env`, tudo opcional:

| Variável | Padrão | Uso |
|---|---|---|
| `ENGINE` | `fake` | `fake` ou `claude`. Vale para projetos novos |
| `CLAUDE_MODEL` | `claude-sonnet-5-6` | Modelo de toda a equipe com IA |
| `PROJECT_BUDGET_USD` | `2` | Limite por projeto |
| `RUN_BUDGET_USD` | `0.75` | Limite por etapa |
| `RUN_TIMEOUT_MS` | `600000` | Tempo máximo de uma etapa |
| `TEST_TIMEOUT_MS` | `300000` | Tempo máximo de cada passo do Waldisney |
| `MAX_TRIES` | `3` | Voltas de correção antes de pedir ajuda |
| `PROJETOS_DIR` | a pasta que contém o escritório | Onde procurar projetos existentes |
| `ENTREGAS_DIR` | `../jesgas-entregas` | Onde ficam os projetos. Use um caminho completo, fora deste repositório |

## Decisões

| Decisão | Escolha | Por quê |
|---|---|---|
| Quem coordena | Máquina de estados em TypeScript | Previsível, testável e retomável, ao contrário de um agente chefe |
| Tempo real | SSE para eventos, REST para comandos | Quase tudo vai do servidor para a tela, e o SSE retoma de onde parou |
| Fila | Tabela no próprio PostgreSQL | Muda na mesma transação que o estado |
| Onde roda | Local, com Docker | O código fica na sua máquina, e o agente, isolado |
| Voz | Transcrição do navegador | Sem custo de API nem dependência nova, e você confere o texto antes de mandar |
| Quem revisa | Nunca quem escreveu | Quem não escreveu enxerga o que o autor deixou passar |

## Como este projeto é construído

Claude e Codex dividem as tarefas, e quem escreve não revisa. Cada tarefa tem uma ficha e roda em uma pasta e uma branch próprias:

```bash
pnpm agente fazer   codex  T04
pnpm agente revisar claude T04
git merge --no-ff tarefa/T04   # só depois de olhar o diff
```

As regras para os agentes estão em `AGENTS.md`, e a divisão, em `docs/plano.md`.

## Situação

- [x] Contrato, servidor, stream e cena ao vivo
- [x] Orquestrador e aprovações
- [x] Neuza e Creusa com Claude, em container isolado
- [x] Primeiro projeto completo com a API real
- [x] Trabalhar em projetos que já existem
- [x] Pedido e aprovações em modal, com ditado por voz (falta testar com o microfone)
- [x] Testes, revisão e design de verdade, com Waldisney, Zuleide e Adalberto (falta testar com a API real)
- [x] Projeto novo com a stack pedida e pacotes aprovados (falta testar com a API real)
- [ ] Genivaldo com Codex
- [x] Anexar imagens e textos ao pedido (falta validar um board do Whimsical com a API real)
