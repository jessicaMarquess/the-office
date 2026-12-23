import { setTimeout as sleep } from 'node:timers/promises';
import type { NewEvent, Plan } from '@office/contracts';
import { config } from '../config.js';
import { type AgentRunner, type RunContext, type RunInput, simulated } from './runner.js';

type Step = Pick<NewEvent, 'state' | 'text' | 'speech' | 'file'>;

/** Finge o trabalho com respostas fixas. Sai aos poucos: testes na T04, Claude na T05 e Codex na T06. */
export class FakeRunner implements AgentRunner {
  async run(input: RunInput, ctx: RunContext): Promise<unknown> {
    const steps: Step[] = STEPS[input.kind === 'codigo' ? input.agent : input.kind] ?? [];
    const sim = simulated(input.engine, input.kind);
    for (const step of steps) {
      await ctx.emit(sim ? { ...step, text: `${step.text} (simulado)` } : step);
      await sleep(config.fakeStepMs, undefined, { signal: ctx.signal });
    }
    const pass = sim || (config.fakeScript[`${input.kind}:${input.task.key}`]?.[input.round - 1] ?? true);
    switch (input.kind) {
      case 'plano':
        return plan(input);
      case 'testes':
        return { ok: pass, summary: pass ? sim ? 'Simulado' : 'Todos os testes passaram' : 'Um teste falhou: o botão não responde' };
      case 'revisao':
        return pass
          ? { approved: true, issues: [] }
          : { approved: false, issues: [{ file: 'src/api.ts', problem: process.env.FAKE_PROBLEM ?? 'Campo sem validação', fix: 'Validar o corpo do pedido' }] };
      default:
        return { summary: `${input.task.title}: pronto` };
    }
  }
}

const STEPS: Record<string, Step[]> = {
  plano: [{ state: 'digitando', text: 'Escrevendo o plano', speech: 'plano.json', file: '.office/plano.json' }],
  design: [{ state: 'desenhando', text: 'Desenhando as telas', speech: 'layout.html', file: '.office/design/layout.html' }],
  dev1: [
    { state: 'digitando', text: 'Escrevendo Home.tsx', speech: 'Home.tsx', file: 'src/web/Home.tsx' },
    { state: 'digitando', text: 'Escrevendo Card.tsx', speech: 'Card.tsx', file: 'src/web/Card.tsx' },
  ],
  dev2: [
    { state: 'digitando', text: 'Modelando schema.prisma', speech: 'schema.prisma', file: 'src/api/schema.prisma' },
    { state: 'digitando', text: 'Escrevendo a API', speech: 'api.ts', file: 'src/api/api.ts' },
  ],
  testes: [{ state: 'testando', text: 'Rodando os testes', speech: 'Testes, sem dó!' }],
  revisao: [{ state: 'revisando', text: 'Lendo o diff', speech: 'Hmm, vejamos...' }],
  entrega: [{ state: 'digitando', text: 'Juntando as branches', speech: 'git merge' }],
};

function plan({ prompt, feedback }: RunInput): Plan {
  return {
    summary: `Plano de exemplo para: ${prompt.slice(0, 200)}.` + (feedback ? ` Ajuste pedido: ${feedback.slice(0, 200)}` : ''),
    tasks: [
      { key: 'layout', agent: 'design', title: 'Layout e cores', acceptance: ['Funciona em celular e computador'], paths: ['.office/design/**'] },
      { key: 'telas', agent: 'dev1', title: 'Telas e componentes', acceptance: ['Segue o layout', 'Mostra erro e carregando'], paths: ['src/web/**'] },
      { key: 'api', agent: 'dev2', title: 'API e banco de dados', acceptance: ['Valida o que recebe', 'Tem testes'], paths: ['src/api/**'] },
    ],
  };
}
