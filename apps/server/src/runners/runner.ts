import type { Engine, AgentId, Check, NewEvent, NewPackage, RunKind } from '@office/contracts';

/** Nome na lista, commit de partida e a branch que a entrega vai criar. */
export type Repo = { name: string; base: string; branch: string };

export type RunInput = {
  attachments: { position: number; extension: string; content: Uint8Array }[];
  runId: string;
  projectId: string;
  kind: RunKind;
  engine: Engine;
  /** Pasta do projeto, só com IA. Em projeto novo, existe depois do plano aprovado. */
  folder: string | null;
  /** Projeto que já existia. */
  repo: Repo | null;
  /** Quanto esta execução pode gastar. Zero quando não usa IA. */
  budgetUsd: number;
  agent: AgentId;
  prompt: string;
  round: number;
  task: { key: string; title: string; acceptance: string[]; paths: string[] };
  /** O que corrigir nesta volta: pedido da Jessica, teste que falhou ou revisão. */
  feedback: string | null;
  /** Guia do Adalberto, se houve design. */
  guide: string | null;
  /** Pacotes novos que a Jessica aprovou no plano, com a versão. */
  packages: NewPackage[];
  /** O que o Waldisney rodou por último nesta tarefa. */
  checks: Check[];
  /** Falhas exatas (`Check.failure`) que a Jessica mandou seguir assim mesmo. */
  accepted: string[];
  /** Erro da tentativa anterior desta mesma execução. */
  lastError: string | null;
  /** Sessão do motor, se esta execução já tinha começado. */
  sessionId: string | null;
};

export type RunContext = {
  signal: AbortSignal;
  emit(event: Pick<NewEvent, 'state' | 'text' | 'speech' | 'file'>): Promise<void>;
  saveSession(id: string): Promise<void>;
  /** Troca a reserva pelo gasto informado. Chame assim que souber, antes de qualquer outra coisa. */
  saveCost(usd: number): Promise<void>;
  /** Reserva de novo, para mais uma chamada na mesma execução. */
  reserve(usd: number): Promise<void>;
};

/** Devolve a saída da etapa. O executor valida com RunOutput[kind]; erro lançado conta como falha. */
export interface AgentRunner {
  /** Ao ligar o servidor: limpa o que sobrou de uma queda. */
  start?(): Promise<void>;
  run(input: RunInput, ctx: RunContext): Promise<unknown>;
}

export const RUNNERS = Symbol('RUNNERS');
export type Runners = Record<Engine, Record<RunKind, AgentRunner>>;

/** Testes e entrega não usam IA. */
export const paid = (engine: string, kind: RunKind) => engine === 'claude' && kind !== 'testes' && kind !== 'entrega';
