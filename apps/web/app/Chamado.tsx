'use client';
import { useEffect, useRef, useState } from 'react';
import type {
  AgentId,
  Changes,
  Decision,
  Project,
} from '../../../packages/contracts/src';
import { equipe, ids } from '../src/office/characters';
import Ditado, { juntar } from './Ditado';
import { dolar, Pasta, Retrato } from './partes';

type Aprovacao = NonNullable<Project['approval']>;

/** Quem levantou a mão. No pedido de ajuda, o título começa pelo nome. */
function quemChama(a: Aprovacao): AgentId {
  if (a.gate === 'plano') return 'pm';
  return ids.find((id) => a.title.startsWith(equipe[id].nome)) ?? 'rev';
}
const FALA = {
  plano: 'Chefe, aprova?',
  merge: 'Dá uma olhada, chefe?',
  ajuda: 'Travei aqui, chefe',
};

/** A decisão ocupa o centro da tela. Fechar só guarda: o que foi escrito continua lá. */
export default function Chamado({
  aprovacao: a,
  projeto,
  aviso,
  ocupado,
  decidir,
}: {
  aprovacao: Aprovacao;
  projeto: Project;
  aviso: string;
  ocupado: boolean;
  decidir: (d: Decision) => Promise<boolean>;
}) {
  const janela = useRef<HTMLDialogElement>(null);
  const titulo = useRef<HTMLHeadingElement>(null);
  const [aberto, setAberto] = useState(true);
  const [texto, setTexto] = useState('');
  const [dev, setDev] = useState<'dev1' | 'dev2'>('dev1');
  const [ouvindo, setOuvindo] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const quem = quemChama(a);
  useEffect(() => {
    if (!aberto || janela.current?.open) return;
    janela.current?.showModal();
    // No título, e não no botão: um Enter distraído não aprova nada.
    titulo.current?.focus();
  }, [aberto]);

  async function enviar(d: Decision) {
    setFalhou(false);
    if (!(await decidir(d))) setFalhou(true);
  }
  const ajuda = a.gate === 'ajuda';
  return (
    <>
      <section id="chamando" aria-live="polite">
        <Retrato quem={quem} />
        <p>
          <b>{a.title}</b>
          <small>Esperando a sua decisão</small>
        </p>
        <button className="go" onClick={() => setAberto(true)}>
          Abrir
        </button>
      </section>
      <dialog
        id="chamado"
        className="modal"
        ref={janela}
        aria-labelledby="chamado-titulo"
        onClose={() => setAberto(false)}
      >
        <header>
          <Retrato quem={quem} />
          <div>
            <span className="diz">{FALA[a.gate]}</span>
            <h2 id="chamado-titulo" ref={titulo} tabIndex={-1}>
              {a.title}
            </h2>
            {projeto.engine === 'claude' && (
              <small>
                Gasto até agora: {dolar(projeto.spentUsd)} de{' '}
                {dolar(projeto.budgetUsd)}
              </small>
            )}
          </div>
          <button type="button" onClick={() => janela.current?.close()}>
            Ver depois
          </button>
        </header>

        <div className="corpo" tabIndex={0} role="group" aria-label="Detalhes">
          <p className="resumo">{a.summary}</p>
          {a.plan?.attachmentNotes?.map((note, i) => (
            <p className="resumo" key={i}><strong>Anexo {i + 1}</strong> — {note}</p>
          ))}
          {a.plan?.tasks.map((t, i) => (
            <article key={t.key}>
              <h3>
                {i + 1}. {t.title}
              </h3>
              <small>Quem faz: {equipe[t.agent].nome}</small>
              <h4>Pronto quer dizer</h4>
              <ul className="criterios">
                {t.acceptance.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
              <h4>Arquivos que pode criar ou mudar</h4>
              <p className="arquivos">
                {t.paths.map((p) => (
                  <code key={p}>{p}</code>
                ))}
              </p>
            </article>
          ))}
          {a.changes && <Mudancas mudancas={a.changes} />}
          {a.gate === 'merge' && projeto.folder && (
            <article>
              <h3>Abra e veja antes de aprovar</h3>
              <Pasta caminho={projeto.folder} />
              <small>
                Só para olhar: o que você mudar nessa pasta se perde no ajuste.
              </small>
            </article>
          )}
        </div>

        <footer>
          {falhou && <p role="alert">Não deu certo. {aviso}</p>}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const feedback = texto.trim();
              if (feedback)
                void enviar({
                  decision: 'ajustar',
                  feedback,
                  ...(a.gate === 'merge' ? { agent: dev } : {}),
                });
            }}
          >
            {a.gate === 'merge' && projeto.engine === 'fake' && (
              <select
                id="quem"
                aria-label="Quem faz o ajuste"
                value={dev}
                onChange={(e) =>
                  setDev(e.target.value === 'dev2' ? 'dev2' : 'dev1')
                }
              >
                <option value="dev1">{equipe.dev1.nome} faz o ajuste</option>
                <option value="dev2">{equipe.dev2.nome} faz o ajuste</option>
              </select>
            )}
            <label htmlFor="ajuste">
              {ajuda ? 'O que a equipe deve fazer?' : 'Quer mudar alguma coisa?'}
            </label>
            <textarea
              id="ajuste"
              rows={2}
              value={texto}
              maxLength={1000}
              placeholder={
                ajuda
                  ? 'Ex.: tente de novo com menos seções'
                  : 'Ex.: tire o carrossel e use tons de verde'
              }
              onChange={(e) => setTexto(e.target.value)}
            />
            <Ditado
              aberto={aberto}
              ouvindo={ouvindo}
              mudou={setOuvindo}
              aoFalar={(fala) => setTexto((t) => juntar(t, fala))}
            />
            {texto.length > 1000 && (
              <small role="alert">
                Passou {texto.length - 1000} caracteres do limite. Corte um pouco.
              </small>
            )}
            <button
              className={ajuda ? 'sim' : ''}
              disabled={
                ocupado || ouvindo || !texto.trim() || texto.length > 1000
              }
            >
              {ajuda ? 'Tentar de novo' : 'Pedir ajuste'}
            </button>
            {!ajuda && (
              <button
                type="button"
                className="sim"
                // Com um ajuste escrito, aprovar jogaria o texto fora.
                disabled={ocupado || ouvindo || !!texto.trim()}
                onClick={() => enviar({ decision: 'aprovado' })}
              >
                {a.gate === 'plano'
                  ? 'Aprovar o plano'
                  : projeto.repo
                    ? 'Aprovar e criar a branch'
                    : 'Aprovar o merge'}
              </button>
            )}
          </form>
          {!ajuda && texto.trim() && (
            <small>Para aprovar, apague o ajuste que você escreveu.</small>
          )}
        </footer>
      </dialog>
    </>
  );
}

function Mudancas({ mudancas: m }: { mudancas: Changes }) {
  return (
    <article>
      <h3>
        {m.total === 0
          ? 'Nenhum arquivo mudou'
          : m.total === 1
            ? '1 arquivo mudou'
            : `${m.total} arquivos mudaram`}
      </h3>
      <ul className="mudancas">
        {m.files.map((f) => (
          <li key={f.path}>
            <code>{f.path}</code>
            {f.added === null ? (
              <span>binário</span>
            ) : (
              <span>
                <ins>+{f.added}</ins> <del>−{f.removed ?? 0}</del>
              </span>
            )}
          </li>
        ))}
      </ul>
      {m.total > m.files.length && (
        <small>Mostrando os {m.files.length} primeiros.</small>
      )}
    </article>
  );
}
