'use client';
import { useEffect, useState, type RefObject } from 'react';
import type { Changes, Decision, Project } from '../../../packages/contracts/src';
import { equipe } from '../src/office/characters';
import {
  buscarRepos,
  type useOfficeEvents,
} from '../src/office/useOfficeEvents';

type Acoes = ReturnType<typeof useOfficeEvents>['acoes'];

/** Pedido novo, projeto andando ou decisão pendente: sempre no mesmo lugar do painel. */
export default function Pedido({
  projeto,
  acoes,
}: {
  projeto: Project | null;
  acoes: Acoes;
}) {
  const [ocupado, setOcupado] = useState(false);
  async function fazer(acao: () => Promise<boolean>) {
    if (ocupado) return false;
    setOcupado(true);
    try {
      return await acao();
    } finally {
      setOcupado(false);
    }
  }
  const ativo =
    projeto?.status === 'rodando' || projeto?.status === 'aguardando';
  if (!projeto || !ativo)
    return (
      <>
        {projeto?.status === 'concluido' && projeto.folder && (
          <section id="entrega" aria-label="Projeto entregue">
            <h2>Projeto entregue</h2>
            <Pasta caminho={projeto.folder} />
            {projeto.branch && (
              <>
                <small>
                  Está na branch {projeto.branch}. Para juntar na branch
                  aberta:
                </small>
                <Pasta caminho={`git merge ${projeto.branch}`} />
              </>
            )}
            <Gasto projeto={projeto} />
          </section>
        )}
        <Novo acoes={acoes} fazer={fazer} ocupado={ocupado} />
      </>
    );
  return (
    <>
      {projeto.approval && (
        <Decisao
          key={projeto.approval.id}
          aprovacao={projeto.approval}
          projeto={projeto}
          acoes={acoes}
          fazer={fazer}
          ocupado={ocupado}
        />
      )}
      <section id="andamento" aria-label="Projeto em andamento">
        <p>
          <b>{projeto.paused ? 'Equipe pausada: ' : 'Fazendo: '}</b>
          {projeto.prompt}
          {projeto.repo && ` (em ${projeto.repo})`}
        </p>
        {projeto.skipped > 0 && (
          <small>
            {projeto.skipped === 1
              ? '1 mudança sem commit ficou de fora da cópia.'
              : `${projeto.skipped} mudanças sem commit ficaram de fora da cópia.`}
          </small>
        )}
        <Gasto projeto={projeto} />
        <div>
          <button
            disabled={ocupado}
            onClick={() =>
              fazer(() =>
                acoes.current.mudar(projeto.paused ? 'resume' : 'pause'),
              )
            }
          >
            {projeto.paused ? 'Continuar projeto' : 'Pausar projeto'}
          </button>
          <Cancelar
            ocupado={ocupado}
            cancelar={() => fazer(() => acoes.current.mudar('cancel'))}
          />
        </div>
      </section>
    </>
  );
}

type Comum = {
  acoes: RefObject<Acoes['current']>;
  fazer: (acao: () => Promise<boolean>) => Promise<boolean>;
  ocupado: boolean;
};

function Novo({ acoes, fazer, ocupado }: Comum) {
  const [repos, setRepos] = useState<string[]>([]);
  const [repo, setRepo] = useState('');
  useEffect(() => {
    let vivo = true;
    const ler = () =>
      void buscarRepos().then((lista) => {
        if (vivo && lista) setRepos(lista);
      });
    ler();
    window.addEventListener('focus', ler);
    return () => {
      vivo = false;
      window.removeEventListener('focus', ler);
    };
  }, []);
  // A escolha nunca muda sozinha: se o projeto sumiu, o servidor recusa o pedido.
  const opcoes = repo && !repos.includes(repo) ? [repo, ...repos] : repos;
  return (
    <form
      id="ordem"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const prompt = String(new FormData(form).get('prompt') ?? '').trim();
        if (prompt && (await fazer(() => acoes.current.enviar(prompt, repo || undefined))))
          form.reset();
      }}
    >
      <label className="px" htmlFor="projeto">
        {repo
          ? `O que a equipe vai mudar em ${repo}?`
          : 'O que a equipe vai construir?'}
      </label>
      {opcoes.length > 0 && (
        <select
          id="onde"
          aria-label="Em qual projeto"
          value={repo}
          onChange={(e) => setRepo(e.target.value)}
        >
          <option value="">Projeto novo</option>
          {opcoes.map((r) => (
            <option key={r}>{r}</option>
          ))}
        </select>
      )}
      <input
        id="projeto"
        name="prompt"
        maxLength={2000}
        autoComplete="off"
        placeholder={
          repo
            ? 'Ex.: adicionar um filtro por data na lista'
            : 'Ex.: landing page de uma cafeteria'
        }
        required
      />
      <button className="go" disabled={ocupado}>
        Mandar fazer
      </button>
      {repo && (
        <small className="cuidado">
          O código lido vai para a API da Anthropic e gasta crédito. Ninguém
          roda nem testa o projeto: confira antes de juntar.
        </small>
      )}
    </form>
  );
}

const dolar = (n: number) =>
  'US$ ' +
  n.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

function Gasto({ projeto: p }: { projeto: Project }) {
  if (p.engine === 'fake') return null;
  return (
    <p className="gasto">
      Gasto estimado: {dolar(p.spentUsd)} de {dolar(p.budgetUsd)}
    </p>
  );
}

function Pasta({ caminho }: { caminho: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="pasta">
      <code>{caminho}</code>
      <button
        type="button"
        onClick={() =>
          navigator.clipboard.writeText(caminho).then(
            () => setCopiado(true),
            () => setCopiado(false),
          )
        }
      >
        {copiado ? 'Copiado' : 'Copiar'}
      </button>
    </div>
  );
}

function Mudancas({ mudancas: m }: { mudancas: Changes }) {
  if (!m.total) return <p>Nenhum arquivo mudou.</p>;
  return (
    <details className="mudancas">
      <summary>
        {m.total === 1 ? '1 arquivo mudou' : `${m.total} arquivos mudaram`}
      </summary>
      <ul>
        {m.files.map((f) => (
          <li key={f.path}>
            <code>{f.path}</code>{' '}
            <small>
              {f.added === null
                ? 'binário'
                : `+${f.added} −${f.removed ?? 0}`}
            </small>
          </li>
        ))}
      </ul>
      {m.total > m.files.length && (
        <small>Mostrando os {m.files.length} primeiros.</small>
      )}
    </details>
  );
}

function Decisao({
  aprovacao: a,
  projeto,
  acoes,
  fazer,
  ocupado,
}: Comum & {
  aprovacao: NonNullable<Project['approval']>;
  projeto: Project;
}) {
  const [texto, setTexto] = useState('');
  const [quem, setQuem] = useState<'dev1' | 'dev2'>('dev1');
  const decidir = (d: Decision) => fazer(() => acoes.current.decidir(d));
  return (
    <section id="pedido" aria-live="polite">
      <h2>{a.title}</h2>
      <p>{a.summary}</p>
      {a.changes && <Mudancas mudancas={a.changes} />}
      {a.gate === 'merge' && projeto.folder && (
        <>
          <Pasta caminho={projeto.folder} />
          <small>Só para olhar: o que você mudar aqui se perde no ajuste.</small>
        </>
      )}
      {a.plan && (
        <ul>
          {a.plan.tasks.map((t) => (
            <li key={t.key}>
              <b>{equipe[t.agent].nome}:</b> {t.title}
              <small>{t.acceptance.join('. ')}</small>
            </li>
          ))}
        </ul>
      )}
      {a.gate !== 'ajuda' && (
        <button
          className="sim"
          disabled={ocupado}
          onClick={() => decidir({ decision: 'aprovado' })}
        >
          {a.gate === 'plano'
            ? 'Aprovar o plano'
            : projeto.repo
              ? 'Aprovar e criar a branch'
              : 'Aprovar o merge'}
        </button>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const feedback = texto.trim();
          if (feedback)
            void decidir({
              decision: 'ajustar',
              feedback,
              ...(a.gate === 'merge' ? { agent: quem } : {}),
            });
        }}
      >
        {a.gate === 'merge' && projeto.engine === 'fake' && (
          <select
            id="quem"
            aria-label="Quem faz o ajuste"
            value={quem}
            onChange={(e) =>
              setQuem(e.target.value === 'dev2' ? 'dev2' : 'dev1')
            }
          >
            <option value="dev1">{equipe.dev1.nome} faz o ajuste</option>
            <option value="dev2">{equipe.dev2.nome} faz o ajuste</option>
          </select>
        )}
        <input
          id="ajuste"
          value={texto}
          maxLength={1000}
          autoComplete="off"
          aria-label={a.gate === 'ajuda' ? 'O que a equipe deve fazer' : 'O que você quer mudar'}
          placeholder={a.gate === 'ajuda' ? 'O que fazer?' : 'O que mudar?'}
          onChange={(e) => setTexto(e.target.value)}
        />
        <button disabled={ocupado || !texto.trim()}>
          {a.gate === 'ajuda' ? 'Tentar de novo' : 'Pedir ajuste'}
        </button>
      </form>
    </section>
  );
}

function Cancelar({
  cancelar,
  ocupado,
}: {
  cancelar: () => Promise<boolean>;
  ocupado: boolean;
}) {
  const [certeza, setCerteza] = useState(false);
  return (
    <button
      disabled={ocupado}
      onBlur={() => setCerteza(false)}
      onClick={() => (certeza ? void cancelar() : setCerteza(true))}
    >
      {certeza ? 'Cancelar mesmo?' : 'Cancelar projeto'}
    </button>
  );
}
