import type { NewEvent } from '@office/contracts';

/** [segundos de espera, evento] */
export const recording: [number, NewEvent][] = [
  [0, { agent: 'pm', state: 'lendo', text: 'Lendo o pedido', speech: 'Deixa eu ler o pedido', stage: 'plano' }],
  [5, { agent: 'pm', state: 'digitando', text: 'Escrevendo plano.json', speech: 'plano.json', file: '.office/plano.json' }],
  [7, { agent: 'pm', state: 'entregando', target: 'design', text: 'Passando o briefing', speech: 'Adalberto, é com você!', stage: 'design' }],
  [7, { agent: 'pm', state: 'cafe', text: 'Tomando um café' }],
  [0, { agent: 'design', state: 'desenhando', text: 'Desenhando as telas', speech: 'layout.html', file: '.office/design/layout.html' }],
  [8, { agent: 'design', state: 'entregando', target: 'dev1', text: 'Entregando o layout', speech: 'Layout pronto, Creusa!', stage: 'codigo' }],
  [7, { agent: 'design', state: 'cafe', text: 'Tomando um café' }],
  [0, { agent: 'dev1', state: 'digitando', text: 'Escrevendo Home.tsx', speech: 'Home.tsx', file: 'src/Home.tsx' }],
  [1, { agent: 'dev2', state: 'digitando', text: 'Modelando schema.prisma', speech: 'schema.prisma', file: 'prisma/schema.prisma' }],
  [9, { agent: 'dev1', state: 'entregando', target: 'qa', text: 'Mandando o front para os testes', speech: 'Testa pra mim?' }],
  [2, { agent: 'qa', state: 'testando', text: 'Rodando os testes', speech: 'Testes, sem dó!' }],
  [8, { agent: 'dev1', state: 'cafe', text: 'Tomando um café' }],
  [1, { agent: 'dev2', state: 'cafe', text: 'Tomando um café' }],
  [2, { agent: 'qa', state: 'entregando', target: 'rev', text: 'Testes passaram', speech: 'Passou tudo, Zu!', stage: 'revisao' }],
  [1, { agent: 'rev', state: 'revisando', text: 'Revisando o código', speech: 'Hmm, vejamos...' }],
  [6, { agent: 'qa', state: 'cafe', text: 'Tomando um café' }],
  [4, { agent: 'rev', state: 'aguardando', text: 'Código aprovado, pronto para o merge', speech: 'Prontinho!', stage: 'entrega' }],
  [5, { agent: 'pm', state: 'festa', text: 'Projeto entregue', stage: 'concluido' }],
  ...(['design', 'dev1', 'dev2', 'qa', 'rev'] as const).map((agent): [number, NewEvent] => [0, { agent, state: 'festa', text: 'Comemorando' }]),
  ...(['pm', 'design', 'dev1', 'dev2', 'qa', 'rev'] as const).map((agent, i): [number, NewEvent] => [i ? 0 : 12, { agent, state: 'cafe', text: 'Tomando um café' }]),
];
