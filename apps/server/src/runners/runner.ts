import type { AgentId, NewEvent, RunKind } from '@office/contracts';

export type RunInput = {
  runId: string;
  projectId: string;
  kind: RunKind;
  agent: AgentId;
  prompt: string;
  round: number;
  task: { key: string; title: string; acceptance: string[]; paths: string[] };
  /** O que corrigir nesta volta: pedido da Jessica, teste que falhou ou revisão. */
  feedback: string | null;
  /** Erro da tentativa anterior desta mesma execução. */
  lastError: string | null;
  /** Sessão do motor, se esta execução já tinha começado. */
  sessionId: string | null;
};

export type RunContext = {
  signal: AbortSignal;
  emit(event: Pick<NewEvent, 'state' | 'text' | 'speech' | 'file'>): Promise<void>;
  saveSession(id: string): Promise<void>;
};

/** Devolve a saída da etapa. O executor valida com RunOutput[kind]; erro lançado conta como falha. */
export interface AgentRunner {
  run(input: RunInput, ctx: RunContext): Promise<unknown>;
}

export const RUNNERS = Symbol('RUNNERS');
export type Runners = Record<RunKind, AgentRunner>;
