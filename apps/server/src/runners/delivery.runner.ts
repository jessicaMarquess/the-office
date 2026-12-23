import { deliver, deliverToRepo } from '../workspace.js';
import type { AgentRunner, RunContext, RunInput } from './runner.js';

/** A entrega é só Git: não usa IA nem gasta. */
export class DeliveryRunner implements AgentRunner {
  async run({ folder, repo }: RunInput, ctx: RunContext): Promise<unknown> {
    if (!folder) throw new Error('Projeto sem pasta');
    if (repo) {
      await ctx.emit({ state: 'digitando', text: `Criando a branch em ${repo.name}`, speech: 'git branch' });
      const branch = await deliverToRepo(folder, repo);
      return { summary: `Branch ${branch} em ${repo.name}`, branch };
    }
    await ctx.emit({ state: 'digitando', text: 'Juntando na main', speech: 'git merge' });
    return { summary: `Arquivos em ${await deliver(folder)}` };
  }
}
