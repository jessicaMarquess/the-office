'use client';
import { useState } from 'react';
import type { Project } from '../../../packages/contracts/src';
import type { useOfficeEvents } from '../src/office/useOfficeEvents';
import Chamado from './Chamado';
import NovoPedido from './NovoPedido';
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
            {projeto.runCommand && (
              <>
                <small>
                  Para ligar, cole no terminal do Ubuntu. O README do projeto
                  explica o resto:
                </small>
                <Pasta caminho={projeto.runCommand} />
              </>
            )}
            <Gasto projeto={projeto} />
          </section>
        )}
        <NovoPedido
          aviso={aviso}
          ocupado={ocupado}
          enviar={(prompt, repo, attachments) =>
            fazer(() => acoes.current.enviar(prompt, repo, attachments))
          }
        />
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
