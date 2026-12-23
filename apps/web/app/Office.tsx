'use client';
import { useEffect, useRef, useState } from 'react';
import { equipe, ids, sprites } from '../src/office/characters';
import { R } from '../src/office/palette';
import { inicial, montar } from '../src/office/scene';
import { useOfficeEvents } from '../src/office/useOfficeEvents';

const etapas = ['Plano', 'Design', 'Código', 'Revisão', 'Entrega'];
const falantes = [...ids, 'gertrude', 'robisvaldo'];
export default function Office() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const time = useRef<HTMLDivElement>(null);
  const baloes = useRef(new Map<string, HTMLDivElement>());
  const cena = useRef<ReturnType<typeof montar> | null>(null);
  const [painel, publicar] = useState(inicial);
  const [falas, setFalas] = useState<
    Record<string, { texto: string; pede: boolean }>
  >({});
  const { aviso, enviar } = useOfficeEvents(cena);
  useEffect(() => {
    const { boneco, carimba } = sprites();
    time.current?.querySelectorAll('canvas').forEach((cv, i) => {
      const c = cv.getContext('2d')!;
      R(c, 0, 0, 26, 26, '#8ed8f2');
      boneco(equipe[ids[i]], 'para', 0);
      carimba(c, 13, 37);
    });
    const atual = montar(
      canvas.current!,
      baloes.current,
      publicar,
      (id, texto, pede) => setFalas((f) => ({ ...f, [id]: { texto, pede } })),
    );
    cena.current = atual;
    return () => {
      atual.desmontar();
      cena.current = null;
    };
  }, []);
  return (
    <>
      <link
        rel="stylesheet"
        href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;600;700&family=Pixelify+Sans:wght@500;700&display=swap"
      />
      <section id="palco" aria-label="Prédio dos agentes em corte lateral">
        <canvas
          id="cena"
          ref={canvas}
          role="img"
          aria-label="Agentes trabalhando em um prédio de três andares"
        />
        <div id="topo">
          <h1>Escritório dos agentes</h1>
          <div>
            <button id="pausa" onClick={() => cena.current?.pausa()}>
              {painel.parado ? 'Continuar' : 'Pausar'}
            </button>
            <button
              id="veloc"
              aria-label="Velocidade da animação"
              onClick={() => cena.current?.velocidade()}
            >
              {painel.vel}x
            </button>
          </div>
        </div>
        {falantes.map((id) => (
          <div
            key={id}
            ref={(d) => {
              if (d) baloes.current.set(id, d);
              else baloes.current.delete(id);
            }}
            hidden={!falas[id]?.texto}
            className={falas[id]?.pede ? 'fala pede' : 'fala'}
          >
            {falas[id]?.texto}
          </div>
        ))}
      </section>
      <main>
        <form
          id="ordem"
          onSubmit={(e) => {
            e.preventDefault();
            const prompt = String(
              new FormData(e.currentTarget).get('prompt') ?? '',
            ).trim();
            if (!prompt) return;
            enviar.current(prompt);
            e.currentTarget.reset();
          }}
        >
          <label className="px" htmlFor="projeto">
            O que a equipe vai construir?
          </label>
          <input
            id="projeto"
            name="prompt"
            maxLength={80}
            autoComplete="off"
            placeholder="Ex.: landing page de uma cafeteria"
            required
          />
          <button className="go">Mandar fazer</button>
        </form>
        <ol id="etapas">
          {etapas.map((nome, i) => (
            <li
              key={nome}
              className={
                i < painel.etapa ? 'ok' : i === painel.etapa ? 'on' : ''
              }
              aria-current={i === painel.etapa ? 'step' : undefined}
            >
              {nome}
            </li>
          ))}
        </ol>
        <p id="nota">{aviso}</p>
        <div id="baixo">
          <section id="equipe">
            <h2>Equipe</h2>
            <div id="time" ref={time}>
              {ids.map((id, i) => {
                const a = equipe[id];
                return (
                  <button
                    key={id}
                    id={'c-' + id}
                    aria-pressed={painel.sel === id}
                    onClick={() => cena.current?.escolhe(id)}
                  >
                    <canvas width={26} height={26} />
                    <div>
                      <b>
                        {a.nome}
                        <i>, {a.papel}</i>
                      </b>
                      <span>
                        {a.tipo[0].toUpperCase() + a.tipo.slice(1)}. Motor:{' '}
                        {a.motor}
                      </span>
                      <em>{painel.textos[i]}</em>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>
          <section id="diario">
            <h2>Diário do projeto</h2>
            <ol id="log" tabIndex={0} aria-label="Diário do projeto">
              {painel.log.map(({ nome, texto }, i) => (
                <li key={i}>
                  {nome && <b>{nome}: </b>}
                  {texto}
                </li>
              ))}
            </ol>
          </section>
        </div>
      </main>
    </>
  );
}
