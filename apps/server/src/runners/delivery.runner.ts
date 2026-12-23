import { deliver } from '../workspace.js';
import type { AgentRunner, RunContext, RunInput } from './runner.js';

/** A entrega é só Git: não usa IA nem gasta. */
export class DeliveryRunner implements AgentRunner {
  async run({ folder }: RunInput, ctx: RunContext): Promise<unknown> {
    if (!folder) throw new Error('Projeto sem pasta');
    await ctx.emit({ state: 'digitando', text: 'Juntando na main', speech: 'git merge' });
    return { summary: `Arquivos em ${await deliver(folder)}` };
  }
}
