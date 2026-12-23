import { useEffect, useRef, useState, type RefObject } from 'react';
import { OfficeEvent, Project } from '../../../../packages/contracts/src';
import type { montar } from './scene';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:4000';
type Cena = ReturnType<typeof montar>;
export function useOfficeEvents(cena: RefObject<Cena | null>) {
  const [aviso, avisar] = useState('Mande um pedido para começar.');
  const enviar = useRef<(prompt: string) => void>(() => {});
  useEffect(() => {
    let fonte: EventSource | undefined;
    let pedido: AbortController | undefined;
    let projeto: string | undefined;
    let ultimo = 0;
    function ouvir(id: string) {
      fonte?.close();
      if (projeto !== id) ultimo = 0;
      projeto = id;
      const stream = new EventSource(api + '/projects/' + id + '/events');
      fonte = stream;
      stream.onopen = () =>
        avisar(
          'Ao vivo: os eventos vêm do servidor. Nesta fase eles são uma gravação, sem IA rodando.',
        );
      stream.onerror = () =>
        avisar('Sem conexão com o servidor. Tentando de novo...');
      stream.addEventListener('office', (m) => {
        let data: unknown;
        try {
          data = JSON.parse(m.data);
        } catch {
          return;
        }
        const resultado = OfficeEvent.safeParse(data);
        if (!resultado.success || stream !== fonte) return;
        const e = resultado.data;
        if (e.projectId !== id || e.seq <= ultimo) return;
        ultimo = e.seq;
        cena.current?.receber(e.event);
      });
    }
    try {
      const salvo = Project.shape.id.safeParse(localStorage.getItem('projeto'));
      if (salvo.success) ouvir(salvo.data);
    } catch {
      /* O navegador pode bloquear o armazenamento local. */
    }
    enviar.current = async (prompt) => {
      pedido?.abort();
      pedido = new AbortController();
      const { signal } = pedido;
      try {
        const resposta = await fetch(api + '/projects', {
          method: 'POST',
          signal,
          headers: {
            'content-type': 'application/json',
            'idempotency-key': crypto.randomUUID(),
          },
          body: JSON.stringify({ prompt }),
        });
        if (!resposta.ok) throw new Error();
        const { id } = Project.pick({ id: true }).parse(await resposta.json());
        if (signal.aborted) return;
        cena.current?.novo(prompt);
        ouvir(id);
        try {
          localStorage.setItem('projeto', id);
        } catch {
          /* Continua sem retomada. */
        }
        const replay = await fetch(api + '/projects/' + id + '/replay', {
          method: 'POST',
          signal,
        });
        if (!replay.ok) throw new Error();
      } catch {
        if (!signal.aborted)
          avisar(
            'Não consegui iniciar o projeto em ' +
              api +
              '. O servidor está rodando?',
          );
      }
    };
    function sair() {
      pedido?.abort();
      fonte?.close();
      fonte = undefined;
    }
    function voltar(e: PageTransitionEvent) {
      if (e.persisted && projeto) ouvir(projeto);
    }
    window.addEventListener('pagehide', sair);
    window.addEventListener('pageshow', voltar);
    return () => {
      window.removeEventListener('pagehide', sair);
      window.removeEventListener('pageshow', voltar);
      sair();
    };
  }, [cena]);
  return { aviso, enviar };
}
