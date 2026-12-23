import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  OfficeEvent,
  Project,
  Repos,
  type Attachment,
  type Decision,
} from '../../../../packages/contracts/src';
import type { montar } from './scene';

const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:4000';
type Cena = ReturnType<typeof montar>;
type Acoes = {
  enviar(prompt: string, repo?: string, attachments?: Attachment[]): Promise<boolean>;
  decidir(decisao: Decision): Promise<boolean>;
  mudar(acao: 'pause' | 'resume' | 'cancel'): Promise<boolean>;
};
const nada = async () => false;

/** Projetos que já existem. Vazia no modo simulado; `null` quando não deu para saber. */
export async function buscarRepos(): Promise<string[] | null> {
  try {
    const resposta = await fetch(api + '/repos');
    return resposta.ok ? Repos.parse(await resposta.json()) : null;
  } catch {
    return null;
  }
}
const AO_VIVO = {
  fake: 'Ao vivo. As etapas e aprovações são reais, mas o trabalho ainda é de mentira: nenhuma IA está rodando.',
  claude:
    'Ao vivo. Neuza e Creusa usam o Claude de verdade. Testes e revisão ainda são simulados.',
};

export function useOfficeEvents(cena: RefObject<Cena | null>) {
  const [aviso, avisar] = useState('Mande um pedido para começar.');
  const [projeto, setProjeto] = useState<Project | null>(null);
  const acoes = useRef<Acoes>({ enviar: nada, decidir: nada, mudar: nada });
  // O aviso de "ao vivo" muda conforme o projeto usa IA ou não.
  const [aoVivo, setAoVivo] = useState(false);
  useEffect(() => {
    let fonte: EventSource | undefined;
    let atual: Project | null = null;
    let ouvindo: string | undefined;
    let ultimo = 0;
    let vivo = true;
    let leitura = 0;

    function mostrar(p: Project | null) {
      if (!vivo) return;
      atual = p;
      setProjeto(p);
    }
    async function pedir(caminho: string, corpo?: unknown, chave?: string) {
      const resposta = await fetch(api + caminho, {
        method: corpo === undefined ? 'GET' : 'POST',
        headers: {
          'content-type': 'application/json',
          ...(chave ? { 'idempotency-key': chave } : {}),
        },
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
      });
      const dados: unknown = await resposta.json().catch(() => null);
      if (resposta.ok) return Project.parse(dados);
      throw new Falha(resposta.status, dados);
    }
    /** Só a leitura mais nova vale: uma resposta atrasada não desfaz a tela. */
    async function atualizar(id: string) {
      const n = ++leitura;
      try {
        const p = await pedir('/projects/' + id);
        if (n === leitura) mostrar(p);
      } catch (e) {
        if (n === leitura && e instanceof Falha && e.status === 404) {
          fonte?.close();
          mostrar(null);
          setAoVivo(false);
          avisar('Mande um pedido para começar.');
        }
      }
    }
    function ouvir(id: string) {
      fonte?.close();
      if (ouvindo !== id) ultimo = 0;
      ouvindo = id;
      const stream = new EventSource(api + '/projects/' + id + '/events');
      fonte = stream;
      stream.onopen = () => {
        setAoVivo(true);
        void atualizar(id);
      };
      stream.onerror = () => {
        setAoVivo(false);
        avisar('Sem conexão com o servidor. Tentando de novo...');
      };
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
        if ('notice' in e.event) {
          void atualizar(id);
          return;
        }
        cena.current?.receber(e.event);
        // Em `entregando` uma etapa acabou: é quando o gasto muda.
        if (e.event.status || e.event.state === 'entregando') void atualizar(id);
      });
    }
    function lembrar(id: string) {
      try {
        localStorage.setItem('projeto', id);
      } catch {
        /* Continua sem retomada. */
      }
      ouvir(id);
    }
    async function tentar(acao: () => Promise<Project>) {
      try {
        const p = await acao();
        leitura++;
        mostrar(p);
        return true;
      } catch (e) {
        if (atual) void atualizar(atual.id);
        setAoVivo(false);
        avisar(
          e instanceof Falha
            ? e.message
            : 'Não consegui falar com o servidor em ' + api + '. Ele está rodando?',
        );
        return false;
      }
    }

    acoes.current = {
      enviar: (prompt, repo, attachments) =>
        tentar(async () => {
          try {
            const p = await pedir('/projects', { prompt, repo, attachments }, crypto.randomUUID());
            cena.current?.novo(prompt);
            lembrar(p.id);
            return p;
          } catch (e) {
            // Já há um projeto andando, talvez aberto em outra aba: mostra ele.
            if (!(e instanceof Falha) || !e.projeto) throw e;
            const p = await pedir('/projects/' + e.projeto);
            cena.current?.novo(p.prompt);
            lembrar(p.id);
            return p;
          }
        }),
      decidir: async (decisao) => {
        const id = atual?.approval?.id;
        return id
          ? tentar(() => pedir('/approvals/' + id + '/decision', decisao))
          : false;
      },
      mudar: async (acao) => {
        const id = atual?.id;
        return id ? tentar(() => pedir('/projects/' + id + '/' + acao, {})) : false;
      },
    };

    try {
      const salvo = Project.shape.id.safeParse(localStorage.getItem('projeto'));
      if (salvo.success) ouvir(salvo.data);
    } catch {
      /* O navegador pode bloquear o armazenamento local. */
    }
    function sair() {
      fonte?.close();
      fonte = undefined;
    }
    function voltar(e: PageTransitionEvent) {
      if (e.persisted && ouvindo) ouvir(ouvindo);
    }
    window.addEventListener('pagehide', sair);
    window.addEventListener('pageshow', voltar);
    return () => {
      vivo = false;
      window.removeEventListener('pagehide', sair);
      window.removeEventListener('pageshow', voltar);
      sair();
    };
  }, [cena]);
  return {
    aviso: aoVivo && projeto ? AO_VIVO[projeto.engine] : aviso,
    projeto,
    acoes,
  };
}

class Falha extends Error {
  readonly projeto?: string;
  constructor(
    readonly status: number,
    dados: unknown,
  ) {
    const d = (dados ?? {}) as { message?: unknown; projectId?: unknown };
    super(
      Array.isArray(d.message)
        ? d.message.join('. ')
        : typeof d.message === 'string'
          ? d.message
          : 'O servidor recusou o pedido.',
    );
    if (typeof d.projectId === 'string') this.projeto = d.projectId;
  }
}
