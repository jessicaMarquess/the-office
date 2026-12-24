// Roda uma etapa dentro do container: pedido em JSON pela entrada, uma mensagem JSON por linha na saída.
import { relative, resolve } from 'node:path';
import { text } from 'node:stream/consumers';
import { type HookCallback, query } from '@anthropic-ai/claude-agent-sdk';

type Input = {
  system: string;
  prompt: string;
  schema: Record<string, unknown>;
  references: string[];
  /** Tem `/pacotes` para consultar. */
  library: boolean;
  tools: 'nenhuma' | 'referencias' | 'leitura' | 'arquivos';
  /** Expressões regulares dos arquivos que pode alterar. */
  writable: string[];
  model: string;
  maxBudgetUsd: number;
};

const ROOT = '/trabalho';
const say = (message: unknown) => process.stdout.write(JSON.stringify(message) + '\n');
const input = JSON.parse(await text(process.stdin)) as Input;
// Se o servidor sumir, o agente não fica gastando sozinho.
setTimeout(() => process.exit(3), Number(process.env.TEMPO_LIMITE_MS ?? 600_000)).unref();

const TOOLS: Record<Input['tools'], string[]> = {
  nenhuma: [],
  referencias: ['Read'],
  leitura: ['Read', 'Glob', 'Grep'],
  arquivos: ['Read', 'Write', 'Edit', 'Glob', 'Grep'],
};
const tools = TOOLS[input.tools];
const writable = input.writable.map((source) => new RegExp(source));

function target(args: unknown): string | undefined {
  const { file_path, path } = (args ?? {}) as { file_path?: unknown; path?: unknown };
  const value = file_path ?? path;
  return typeof value === 'string' ? relative(ROOT, resolve(ROOT, value)) : undefined;
}

/** O servidor recusa estes: lockfile, o que manda no instalador e segredo. */
const RESERVED = /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock|bun\.lockb?|\.npmrc|\.pnpmfile\.[cm]?js|\.env(?!\.example$)[^/]*)$/i;

/** Barra na hora o que o servidor recusaria depois, para não gastar à toa. */
const guard: HookCallback = async (event) => {
  if (event.hook_event_name !== 'PreToolUse') return {};
  // O SDK também usa uma ferramenta interna para devolver o plano JSON.
  if (event.tool_name === 'StructuredOutput') return {};
  const file = target(event.tool_input);
  const writes = event.tool_name === 'Write' || event.tool_name === 'Edit';
  const inside = file === undefined || !(file === '..' || file.startsWith('../'));
  const reference = event.tool_name === 'Read' && input.references.some((name) => file === `../referencias/${name}`);
  const library = input.library && !writes && /^\.\.\/pacotes(\/|$)/.test(file ?? '');
  const canWrite = file !== undefined && !RESERVED.test(file) && !/(^|\/)\.git(\/|$)/i.test(file) && writable.some((r) => r.test(file));
  const ok = reference || library || (input.tools !== 'referencias' && inside && (!writes || canWrite));
  if (ok) return {};
  return {
    hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: 'Fora dos arquivos permitidos nesta tarefa. Lockfile, .npmrc e .env nunca são permitidos' },
  };
};

let finished = false;
try {
  for await (const message of query({
    prompt: input.prompt,
    options: {
      cwd: ROOT,
      additionalDirectories: [...(input.references.length ? ['/referencias'] : []), ...(input.library ? ['/pacotes'] : [])],
      model: input.model,
      systemPrompt: input.system,
      tools,
      allowedTools: tools,
      permissionMode: 'dontAsk',
      permissionPrompts: 'none',
      settingSources: [],
      strictMcpConfig: true,
      persistSession: false,
      maxTurns: 60,
      maxBudgetUsd: input.maxBudgetUsd,
      outputFormat: { type: 'json_schema', schema: input.schema },
      hooks: { PreToolUse: [{ hooks: [guard] }] },
      env: {
        PATH: process.env.PATH,
        HOME: '/tmp',
        ANTHROPIC_BASE_URL: process.env.ANTHROPIC_BASE_URL,
        ANTHROPIC_API_KEY: 'a-chave-fica-no-repassador',
        CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: '1',
      },
    },
  })) {
    if (message.type === 'assistant')
      for (const block of message.message.content)
        if (block.type === 'tool_use' && tools.includes(block.name)) say({ type: 'tool', tool: block.name, file: target(block.input)?.slice(0, 500) });
    if (message.type !== 'result' || finished) continue;
    finished = true;
    const costUsd = message.total_cost_usd;
    if (message.subtype === 'success' && !message.is_error && message.structured_output !== undefined)
      say({ type: 'result', ok: true, output: message.structured_output, costUsd });
    else {
      const reason = message.subtype === 'error_max_budget_usd' ? 'orcamento' : message.subtype === 'error_max_turns' ? 'voltas' : 'erro';
      const detail = message.subtype === 'success' ? message.result : message.errors.join('; ');
      say({ type: 'result', ok: false, reason, message: (detail || message.subtype).slice(0, 2000), costUsd });
    }
  }
} catch (err) {
  // O SDK também lança depois de entregar um resultado de erro.
  if (!finished) say({ type: 'result', ok: false, reason: 'erro', message: String(err).slice(0, 2000), costUsd: null });
}
process.exit(0);
