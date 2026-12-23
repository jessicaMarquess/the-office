'use client';
import { useEffect, useState, type RefObject } from 'react';
import type { Project } from '../../../packages/contracts/src';
import {
  buscarRepos,
  type useOfficeEvents,
} from '../src/office/useOfficeEvents';
import Chamado from './Chamado';
import { dolar, Pasta } from './partes';

type Acoes = ReturnType<typeof useOfficeEvents>['acoes'];

/** Pedido novo, projeto andando ou decisão pendente: sempre no mesmo lugar do painel. */
export default function Pedido({
  projeto,
  aviso,
  acoes,
}: {
  projeto: Project | null;
  aviso: string;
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
        <Chamado
          key={projeto.approval.id}
          aprovacao={projeto.approval}
          projeto={projeto}
          aviso={aviso}
          ocupado={ocupado}
          decidir={(d) => fazer(() => acoes.current.decidir(d))}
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

function Gasto({ projeto: p }: { projeto: Project }) {
  if (p.engine === 'fake') return null;
  return (
    <p className="gasto">
      Gasto estimado: {dolar(p.spentUsd)} de {dolar(p.budgetUsd)}
    </p>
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
