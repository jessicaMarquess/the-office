import { z } from 'zod';

export const AgentId = z.enum(['pm', 'design', 'dev1', 'dev2', 'qa', 'rev']);
export const AgentState = z.enum([
  'lendo', 'digitando', 'desenhando', 'testando', 'revisando', 'aguardando', 'entregando', 'cafe', 'festa',
]);
export const Stage = z.enum(['plano', 'design', 'codigo', 'revisao', 'entrega', 'concluido']);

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
  })
  .refine((e) => e.state !== 'entregando' || (e.target && e.target !== e.agent), {
    message: 'entregando precisa de target, e ele não pode ser o próprio agente',
    path: ['target'],
  });

export const OfficeEvent = z.object({
  seq: z.number().int().positive(),
  projectId: z.uuid(),
  at: z.iso.datetime(),
  event: NewEvent,
});

export const CreateProject = z.object({ prompt: z.string().trim().min(1).max(2000) });
export const Project = z.object({
  id: z.uuid(),
  prompt: z.string(),
  stage: Stage,
  createdAt: z.iso.datetime(),
});

export type AgentId = z.infer<typeof AgentId>;
export type AgentState = z.infer<typeof AgentState>;
export type Stage = z.infer<typeof Stage>;
export type NewEvent = z.infer<typeof NewEvent>;
export type OfficeEvent = z.infer<typeof OfficeEvent>;
export type CreateProject = z.infer<typeof CreateProject>;
export type Project = z.infer<typeof Project>;
