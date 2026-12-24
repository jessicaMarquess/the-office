'use client';
import { useEffect, useRef, useState } from 'react';
import { buscarRepos } from '../src/office/useOfficeEvents';
import { MAX_ATTACHMENTS, MAX_IMAGE, MAX_TEXT, type Attachment } from '../../../packages/contracts/src';
import Ditado, { juntar } from './Ditado';
import { Retrato } from './partes';

const MAXIMO = 2000; // o mesmo limite do contrato

type Anexo = Attachment & { miniatura?: string; trecho?: string };

async function lerArquivo(file: File): Promise<Anexo> {
  const name = file.name;
  if (!file.size || file.size > MAX_IMAGE) throw new Error(`${name} está vazio ou passa de 5 MB.`);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const tipo = bytes[0] === 137 ? 'png' : bytes[0] === 255 ? 'jpeg' :
    new TextDecoder().decode(bytes.slice(8, 12)) === 'WEBP' ? 'webp' : null;
  if (!tipo && (!/\.(md|txt)$/i.test(name) || file.size > MAX_TEXT))
    throw new Error(`${name} precisa ser imagem ou texto .md ou .txt de até 100 KB.`);
  let dados = '';
  for (let i = 0; i < bytes.length; i += 32768)
    dados += String.fromCharCode(...bytes.subarray(i, i + 32768));
  const base64 = btoa(dados);
  if (tipo) return { name, base64, miniatura: `data:image/${tipo};base64,${base64}` };
  return { name, base64, trecho: new TextDecoder().decode(bytes.slice(0, 120)) };
}

/** O pedido nasce aqui: projeto do zero ou mudança em um que já existe. */
export default function NovoPedido({
  aviso,
  ocupado,
  enviar,
}: {
  aviso: string;
  ocupado: boolean;
  enviar: (prompt: string, repo?: string, attachments?: Attachment[]) => Promise<boolean>;
}) {
  const janela = useRef<HTMLDialogElement>(null);
  const [aberto, setAberto] = useState(false);
  const [repos, setRepos] = useState<string[]>([]);
  const [existente, setExistente] = useState(false);
  const [repo, setRepo] = useState('');
  const [texto, setTexto] = useState('');
  const seletor = useRef<HTMLInputElement>(null);
  const [anexos, setAnexos] = useState<Anexo[]>([]);
  const [lendo, setLendo] = useState(false);
  const [erroAnexo, setErroAnexo] = useState('');
  async function anexar(files: FileList) {
    if (lendo || ocupado || !files.length) return;
    if (anexos.length + files.length > MAX_ATTACHMENTS) {
      setErroAnexo('O pedido aceita até 5 anexos.');
      return;
    }
    setLendo(true);
    setErroAnexo('');
    try {
      const novos = await Promise.all(Array.from(files, lerArquivo));
      setAnexos((atuais) => [...atuais, ...novos]);
    } catch (err) {
      setErroAnexo(err instanceof Error ? err.message : 'Não consegui ler o arquivo.');
    } finally {
      setLendo(false);
    }
  }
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
        {pedido || anexos.length ? 'Continuar o pedido' : 'Novo projeto'}
      </button>
      <dialog
        id="pedido"
        className="modal"
        ref={janela}
        aria-labelledby="pedido-titulo"
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          void anexar(e.dataTransfer.files);
        }}
        onPaste={(e) => {
          if (!e.clipboardData.files.length || e.clipboardData.getData('text/plain').trim()) return;
          e.preventDefault();
          void anexar(e.clipboardData.files);
        }}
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
            const arquivos = anexos.map(({ name, base64 }) => ({ name, base64 }));
            if (!(await enviar(pedido, existente ? repo : undefined, arquivos)))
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
            <details className="alcance" open>
              <summary>O que a equipe consegue fazer?</summary>
              <p>
                <b>Consegue:</b> páginas simples e projetos Node com
                TypeScript, como React e NestJS. Diga a stack no pedido. Ela
                instala os pacotes que você aprovar e roda tipos, testes e
                build.
              </p>
              <p>
                <b>Não consegue:</b> abrir links, publicar, testar com o banco
                ligado nem usar outras linguagens. Projeto grande sai em
                etapas, uma por pedido.
              </p>
            </details>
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
                  O Waldisney roda os testes que o projeto já tem.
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
                rows={4}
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
            <section className="anexos" aria-label="Referências">
              <input hidden multiple type="file" ref={seletor} accept=".png,.jpg,.jpeg,.webp,.txt,.md"
                onChange={(e) => {
                  if (e.target.files) void anexar(e.target.files);
                  e.target.value = '';
                }}
              />
              <button type="button" disabled={lendo || ocupado || anexos.length >= MAX_ATTACHMENTS}
                onClick={() => seletor.current?.click()}>
                {lendo ? 'Lendo…' : `Anexar (${anexos.length}/5)`}
              </button>
              <small>Arraste ou cole com Ctrl+V. PNG, JPEG ou WebP até 5 MB e 8000 px por lado. TXT ou MD até 100 KB. Board grande? Envie uma imagem por área. Os anexos vão para a API da Anthropic.</small>
              {anexos.map(({ name, miniatura, trecho }, i) => (
                <div key={i}>
                  {miniatura ? <img src={miniatura} alt="" /> : <b>TXT</b>}
                  <span title={name}>{i + 1}. {name}{trecho && <small>{trecho}</small>}</span>
                  <button type="button" disabled={ocupado} aria-label={`Remover ${name}`}
                    onClick={() => {
                      setAnexos((lista) => lista.filter((_, j) => i !== j));
                      setErroAnexo('');
                    }}>Remover</button>
                </div>
              ))}
              {erroAnexo && <small role="alert">{erroAnexo}</small>}
              {!anexos.length && /(?:https?:\/\/|www\.|whimsical\.com\/)/i.test(pedido) &&
                <small role="status">A equipe não abre links. Anexe uma imagem ou o texto da referência.</small>}
            </section>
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
                lendo ||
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
