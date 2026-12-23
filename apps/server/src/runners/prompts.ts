import { Plan, WorkOutput } from '@office/contracts';
import { z } from 'zod';
import type { RunInput } from './runner.js';

export type Prompt = { system: string; prompt: string; schema: Record<string, unknown>; tools: 'nenhuma' | 'arquivos'; writable: string[] };

const json = (schema: z.ZodType) => z.toJSONSchema(schema, { target: 'draft-7', io: 'input' }) as Record<string, unknown>;

/** O plano desta fase só tem tarefas da Creusa. */
const planSchema = json(
  z.object({
    name: Plan.shape.name.unwrap(),
    summary: Plan.shape.summary,
    tasks: z.array(Plan.shape.tasks.element.extend({ agent: z.literal('dev1') })).min(1).max(3),
  }),
);
const workSchema = json(WorkOutput);

const PLAN = `Você é a Neuza, PM de uma equipe pequena. Transforme o pedido da Jessica em um plano curto, em português do Brasil.

Regras do plano:
- De 1 a 3 tarefas, todas para "dev1" (a Creusa), em ordem. Prefira uma só quando o projeto for pequeno.
- A Creusa só cria e edita arquivos. Ela não roda comandos, não instala pacotes e não acessa a internet. Planeje algo que funcione abrindo o index.html direto no navegador: HTML, CSS e JavaScript puros, sem CDN.
- "paths" são os arquivos que a tarefa pode criar ou alterar, relativos à pasta do projeto. Seja folgada: inclua pastas de estilos, scripts e imagens.
- "acceptance" são frases que dá para conferir olhando o resultado.
- "name" é um nome curto para a pasta, como "landing-advocacia".
- "summary" explica à Jessica, em até três frases, o que ela vai receber. Se o pedido depende de algo que a equipe não consegue agora, como consultar sites ou publicar, diga isso ali com clareza.`;

const CODE = `Você é a Creusa, dev front-end. Faça a tarefa criando e editando arquivos na pasta atual. Responda em português do Brasil.

- Use só HTML, CSS e JavaScript puros, sem CDN nem fonte externa. O index.html precisa funcionar aberto direto do disco.
- Você não roda comandos. Releia o que escreveu e confira os caminhos entre os arquivos antes de terminar.
- Capriche no visual: hierarquia clara, bom contraste, celular e computador, HTML semântico, foco visível no teclado.
- Não invente fatos sobre pessoas ou empresas reais. Telefone, endereço, registro profissional, depoimento e número precisam ficar claramente marcados como exemplo para trocar.
- Só mexa nos arquivos permitidos.
- Ao terminar, resuma em até quatro frases o que fez e o que a Jessica precisa trocar.`;

const extra = (i: RunInput) =>
  (i.feedback ? `\n\nO que corrigir agora:\n${i.feedback}` : '') + (i.lastError ? `\n\nSua tentativa anterior falhou por isto, evite repetir:\n${i.lastError}` : '');

export const planPrompt = (i: RunInput): Prompt => ({
  system: PLAN, prompt: `Pedido da Jessica:\n${i.prompt}${extra(i)}`, schema: planSchema, tools: 'nenhuma', writable: [],
});

export const codePrompt = (i: RunInput, writable: string[]): Prompt => ({
  system: CODE,
  prompt: `Projeto pedido pela Jessica:\n${i.prompt}\n\nSua tarefa: ${i.task.title}\n\nPronto quer dizer:\n${i.task.acceptance.map((a) => `- ${a}`).join('\n')}\n\nArquivos permitidos: ${i.task.paths.join(', ')}${extra(i)}`,
  schema: workSchema, tools: 'arquivos', writable,
});
