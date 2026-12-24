import { z } from 'zod';

export const AgentId = z.enum(['pm', 'design', 'dev1', 'dev2', 'qa', 'rev']);
export const AgentState = z.enum([
  'lendo', 'digitando', 'desenhando', 'testando', 'revisando', 'aguardando', 'entregando', 'cafe', 'festa',
]);
export const Stage = z.enum(['plano', 'design', 'codigo', 'revisao', 'entrega', 'concluido']);
export const ProjectStatus = z.enum(['rodando', 'aguardando', 'concluido', 'cancelado']);
export const RunKind = z.enum(['plano', 'design', 'codigo', 'testes', 'revisao', 'entrega']);
export const Gate = z.enum(['plano', 'merge', 'ajuda']);
/** Quem trabalha no projeto: ninguém de verdade, ou o Claude. */
export const Engine = z.enum(['fake', 'claude']);
export const DevId = z.enum(['dev1', 'dev2']);

/** O que um motor (Claude, Codex, testes) emite. `seq` e `at` só existem depois de gravar. */
export const NewEvent = z
  .object({
    agent: AgentId,
    state: AgentState,
    text: z.string().max(300).default(''),
    speech: z.string().max(60).optional(),
    file: z.string().max(500).optional(),
    target: AgentId.optional(),
    stage: Stage.optional(),
    /** Presente quando o projeto muda de situação: é o aviso para a tela buscar o projeto de novo. */
    status: ProjectStatus.optional(),
  })
  .refine((e) => e.state !== 'entregando' || (e.target && e.target !== e.agent), {
    message: 'entregando precisa de target, e ele não pode ser o próprio agente',
    path: ['target'],
  });

/** Aviso do projeto inteiro, sem personagem. */
export const Notice = z.object({ notice: z.enum(['pausado', 'retomado']) });

export const OfficeEvent = z.object({
  seq: z.number().int().positive(),
  projectId: z.uuid(),
  at: z.iso.datetime(),
  event: z.union([Notice, NewEvent]),
});

export const MAX_IMAGE = 5 * 1024 * 1024;
export const MAX_TEXT = 100 * 1024;
export const MAX_ATTACHMENTS = 5;
export const Attachment = z.object({
  name: z.string().min(1).max(300),
  base64: z.string().min(4).max(4 * Math.ceil(MAX_IMAGE / 3)).pipe(z.base64()),
});
export type Attachment = z.infer<typeof Attachment>;

export const CreateProject = z.object({
  attachments: z.array(Attachment).max(MAX_ATTACHMENTS).optional(),
  prompt: z.string().trim().min(1).max(2000),
  /** Nome de um projeto existente, exatamente como veio em `GET /repos`. */
  repo: z.string().min(1).max(300).optional(),
});
export const Repos = z.array(z.string());

/* ---------- o que cada etapa devolve ---------- */
const short = z.string().trim().min(1).max(200);
/** Só caminhos dentro do projeto, e nunca o `.git`. */
const safePath = short.refine(
  (p) => !/^[/~]|\\|^[a-z]:/i.test(p) && !p.split('/').some((x) => x === '..' || x.toLowerCase() === '.git'),
  'caminho fora do projeto',
);
export const PlanTask = z.object({
  key: z.string().regex(/^[a-z][a-z0-9-]{0,30}$/),
  agent: z.enum(['design', 'dev1', 'dev2']),
  title: short,
  acceptance: z.array(short).min(1).max(8),
  paths: z.array(safePath).min(1).max(20),
});
/** Pacote novo no projeto. A versão é anotada pelo servidor, depois de conferir no npm. */
export const NewPackage = z.object({
  name: z.string().max(214).regex(/^(@[a-z0-9][a-z0-9._-]*\/)?[a-z0-9][a-z0-9._-]*$/),
  reason: short,
  version: z.string().max(60).optional(),
});
const inside = (a: string, b: string) => a === b || a.startsWith(b.replace(/[/*]+$/, '') + '/');
export const Plan = z
  .object({
    /** Vira o nome da pasta. */
    name: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(40).optional(),
    summary: z.string().trim().min(1).max(600),
    attachmentNotes: z.array(z.string().trim().min(1).max(600)).min(1).max(MAX_ATTACHMENTS).optional(),
    tasks: z.array(PlanTask).min(1).max(8),
    /** Aprovar o plano aprova só estes. */
    packages: z.array(NewPackage).max(40).optional(),
    /** O que ficou para pedidos seguintes. */
    nextSteps: z.array(short).max(8).optional(),
  })
  .superRefine(({ tasks }, ctx) => {
    if (new Set(tasks.map((t) => t.key)).size < tasks.length) ctx.addIssue('duas tarefas com a mesma key');
    if (!tasks.some((t) => t.agent !== 'design')) ctx.addIssue('o plano precisa de pelo menos uma tarefa de dev');
    if (tasks.filter((t) => t.agent === 'design').length > 1) ctx.addIssue('só uma tarefa de design');
    for (const a of tasks.filter((t) => t.agent === 'dev1'))
      for (const b of tasks.filter((t) => t.agent === 'dev2'))
        for (const x of a.paths)
          for (const y of b.paths)
            if (inside(x, y) || inside(y, x)) ctx.addIssue(`${a.key} e ${b.key} disputam ${x}`);
  });
export const WorkOutput = z.object({ summary: z.string().max(2000) });
/** O que mudou desde o começo do projeto. Arquivo binário não tem contagem de linhas. */
export const Changes = z.object({
  total: z.number().int().nonnegative(),
  files: z.array(z.object({ path: z.string(), added: z.number().int().nullable(), removed: z.number().int().nullable() })).max(100),
});
export const CodeOutput = WorkOutput.extend({ changes: Changes.optional() });
/** `branch`: onde o trabalho ficou, quando o projeto já existia. */
export const DeliveryOutput = WorkOutput.extend({ branch: z.string().optional() });
/** `ja-falhava`: o mesmo passo também falha no commit de partida, então a culpa não é da mudança. */
export const Check = z.object({
  name: z.string().max(60),
  status: z.enum(['passou', 'falhou', 'ja-falhava', 'nao-verificado']),
  detail: z.string().max(300).optional(),
  /** Resumo da saída que falhou: aceitar esta falha não aceita outra do mesmo passo. */
  failure: z.string().max(64).optional(),
});
export const TestOutput = z.object({ ok: z.boolean(), summary: z.string().max(2000), checks: z.array(Check).max(10).optional() });
/** O guia vai para a Creusa e a Zuleide pelo pedido: nunca vira arquivo do projeto. */
export const DesignOutput = WorkOutput.extend({ guide: z.string().trim().min(1).max(6000).optional() });
export const ReviewIssues = z.object({
  issues: z.array(z.object({ file: z.string().max(500), problem: z.string().max(500), fix: z.string().max(500) })).max(8),
});
export const ReviewOutput = ReviewIssues.extend({ approved: z.boolean() }).refine(
  (r) => r.approved === (r.issues.length === 0),
  'aprovar exige zero problemas; reprovar exige pelo menos um',
);
export const RunOutput = {
  plano: Plan,
  design: DesignOutput,
  codigo: CodeOutput,
  testes: TestOutput,
  revisao: ReviewOutput,
  entrega: DeliveryOutput,
} as const;

/* ---------- decisões da Jessica ---------- */
export const Approval = z.object({
  id: z.uuid(),
  gate: Gate,
  title: z.string(),
  summary: z.string(),
  plan: Plan.optional(),
  changes: Changes.optional(),
  /** No merge: o que o Waldisney rodou por último e os problemas que a Jessica aceitou. */
  checks: z.array(Check).optional(),
  warnings: z.array(z.string()).optional(),
  /** Pedido de ajuda que aceita "Seguir assim mesmo". */
  canAccept: z.boolean().optional(),
});
export const Decision = z.discriminatedUnion('decision', [
  z.object({ decision: z.literal('aprovado') }),
  z.object({
    decision: z.literal('ajustar'),
    feedback: z.string().trim().min(1).max(1000),
    /** No merge, quem corrige. */
    agent: DevId.optional(),
  }),
]);

export const Project = z.object({
  id: z.uuid(),
  prompt: z.string(),
  stage: Stage,
  status: ProjectStatus,
  paused: z.boolean(),
  approval: Approval.nullable(),
  engine: Engine,
  /** Onde abrir os arquivos: a pasta de trabalho até a entrega, depois a definitiva. */
  folder: z.string().nullable(),
  /** Projeto que já existia, a branch criada nele na entrega e quantos arquivos sem commit ficaram de fora. */
  repo: z.string().nullable(),
  branch: z.string().nullable(),
  /** Como rodar no computador, quando a entrega é um projeto novo com pacotes. */
  runCommand: z.string().nullable(),
  skipped: z.number().int().nonnegative(),
  spentUsd: z.number(),
  budgetUsd: z.number(),
  createdAt: z.iso.datetime(),
});

export type AgentId = z.infer<typeof AgentId>;
export type AgentState = z.infer<typeof AgentState>;
export type Stage = z.infer<typeof Stage>;
export type NewEvent = z.infer<typeof NewEvent>;
export type OfficeEvent = z.infer<typeof OfficeEvent>;
export type CreateProject = z.infer<typeof CreateProject>;
export type Project = z.infer<typeof Project>;
export type ProjectStatus = z.infer<typeof ProjectStatus>;
export type RunKind = z.infer<typeof RunKind>;
export type Gate = z.infer<typeof Gate>;
export type Plan = z.infer<typeof Plan>;
export type NewPackage = z.infer<typeof NewPackage>;
export type PlanTask = z.infer<typeof PlanTask>;
export type Approval = z.infer<typeof Approval>;
export type Decision = z.infer<typeof Decision>;
export type Engine = z.infer<typeof Engine>;
export type Notice = z.infer<typeof Notice>;
export type Check = z.infer<typeof Check>;
export type Changes = z.infer<typeof Changes>;
