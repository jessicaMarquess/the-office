'use client';
import { useEffect, useRef, useState } from 'react';
import { buscarRepos } from '../src/office/useOfficeEvents';
import Ditado, { juntar } from './Ditado';
import { Retrato } from './partes';

const MAXIMO = 2000; // o mesmo limite do contrato

/** O pedido nasce aqui: projeto do zero ou mudança em um que já existe. */
export default function NovoPedido({
  aviso,
  ocupado,
  enviar,
}: {
  aviso: string;
  ocupado: boolean;
  enviar: (prompt: string, repo?: string) => Promise<boolean>;
}) {
  const janela = useRef<HTMLDialogElement>(null);
  const [aberto, setAberto] = useState(false);
  const [repos, setRepos] = useState<string[]>([]);
  const [existente, setExistente] = useState(false);
  const [repo, setRepo] = useState('');
  const [texto, setTexto] = useState('');
  const [ouvindo, setOuvindo] = useState(false);
  const [falhou, setFalhou] = useState(false);
  useEffect(() => {
    if (!aberto) return;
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
  }, [aberto]);
  // A escolha nunca muda sozinha: se o projeto sumiu, o servidor recusa o pedido.
  const opcoes = repo && !repos.includes(repo) ? [repo, ...repos] : repos;
  const pedido = texto.trim();
  const sobra = MAXIMO - pedido.length;
  return (
    <>
      <button
        id="novo"
        className="go"
        onClick={() => {
          janela.current?.showModal();
          setAberto(true);
        }}
      >
        {pedido ? 'Continuar o pedido' : 'Novo projeto'}
      </button>
      <dialog
        id="pedido"
        className="modal"
        ref={janela}
        aria-labelledby="pedido-titulo"
        onClose={() => setAberto(false)}
      >
        <header>
          <Retrato quem="pm" pose="para" />
          <div>
            <span className="diz">Conta pra mim, chefe!</span>
            <h2 id="pedido-titulo">O que vamos fazer?</h2>
          </div>
          <button type="button" onClick={() => janela.current?.close()}>
            Fechar
          </button>
        </header>
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            setFalhou(false);
            if (!(await enviar(pedido, existente ? repo : undefined)))
              setFalhou(true);
          }}
        >
          <div className="corpo">
            <fieldset>
              <legend>Onde a equipe vai trabalhar?</legend>
              <label>
                <input
                  type="radio"
                  name="tipo"
                  checked={!existente}
                  onChange={() => setExistente(false)}
                />
                <span>
                  <b>Projeto novo</b>
                  <small>Começa do zero, em uma pasta só dele.</small>
                </span>
              </label>
              <label>
                <input
                  type="radio"
                  name="tipo"
                  checked={existente}
                  disabled={!opcoes.length}
                  onChange={() => setExistente(true)}
                />
                <span>
                  <b>Um que já existe</b>
                  <small>
                    {opcoes.length
                      ? 'O trabalho volta em uma branch separada.'
                      : 'Nenhum projeto na lista agora.'}
                  </small>
                </span>
              </label>
            </fieldset>
            {existente && (
              <div className="qual">
                <label htmlFor="onde">Qual projeto?</label>
                <select
                  id="onde"
                  required
                  value={repo}
                  onChange={(e) => setRepo(e.target.value)}
                >
                  <option value="">Escolha na lista</option>
                  {opcoes.map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
                <small>
                  O código lido vai para a API da Anthropic e gasta crédito.
                  Ninguém roda nem testa o projeto: confira antes de juntar.
                </small>
              </div>
            )}
            <div className="qual">
              <label htmlFor="projeto">
                {existente ? 'O que mudar?' : 'O que construir?'}
              </label>
              <Ditado
                aberto={aberto}
                ouvindo={ouvindo}
                mudou={setOuvindo}
                aoFalar={(fala) => setTexto((t) => juntar(t, fala))}
              />
              <textarea
                id="projeto"
                autoFocus
                rows={6}
                value={texto}
                placeholder={
                  existente
                    ? 'Ex.: adicionar um filtro por data na lista, sem mudar as cores.'
                    : 'Ex.: landing page de uma cafeteria, com cardápio, fotos ilustradas e botão para o WhatsApp.'
                }
                onChange={(e) => {
                  setTexto(e.target.value);
                  setFalhou(false);
                }}
              />
            </div>
          </div>
          <footer>
            {falhou && <p role="alert">Não deu certo. {aviso}</p>}
            {sobra < 0 && (
              <p role="alert">
                O pedido passou {-sobra} caracteres do limite. Corte um pouco.
              </p>
            )}
            <small>
              {ouvindo
                ? 'Pare a gravação para conferir o texto e mandar.'
                : `${pedido.length} de ${MAXIMO} caracteres`}
            </small>
            <button
              className="sim"
              disabled={
                ocupado ||
                ouvindo ||
                !pedido ||
                sobra < 0 ||
                (existente && !repo)
              }
            >
              Mandar fazer
            </button>
          </footer>
        </form>
      </dialog>
    </>
  );
}
