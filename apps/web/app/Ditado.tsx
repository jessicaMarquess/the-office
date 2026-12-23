'use client';
import { useEffect, useRef, useState } from 'react';

/** O pedaço da Web Speech API que usamos; o TypeScript não traz esses tipos. */
interface Reconhecedor {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: { resultIndex: number; results: SpeechRecognitionResultList }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type Janela = Window & {
  SpeechRecognition?: new () => Reconhecedor;
  webkitSpeechRecognition?: new () => Reconhecedor;
};
const motor = () => {
  const w = window as Janela;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
};

const ERROS: Record<string, string> = {
  'not-allowed': 'O microfone está bloqueado. Libere no cadeado ao lado do endereço.',
  'service-not-allowed': 'O navegador não deixou transcrever aqui. Tente no Chrome ou no Edge.',
  'audio-capture': 'Não achei nenhum microfone.',
  network: 'A transcrição do navegador não respondeu. Confira a internet ou tente no Chrome ou no Edge.',
  'no-speech': 'Não ouvi nada. Toque em Falar para tentar de novo.',
};

/** Junta a fala no fim do que já estava escrito. */
export const juntar = (antes: string, fala: string) =>
  [antes.trimEnd(), fala.trim()].filter(Boolean).join(' ');

/** Fala vira texto. Quem transcreve é o navegador, então não gasta crédito. */
export default function Ditado({
  aberto,
  ouvindo,
  mudou,
  aoFalar,
}: {
  aberto: boolean;
  ouvindo: boolean;
  mudou: (ouvindo: boolean) => void;
  aoFalar: (texto: string) => void;
}) {
  const [existe, setExiste] = useState(false);
  const [parcial, setParcial] = useState('');
  const [erro, setErro] = useState('');
  const atual = useRef<Reconhecedor | null>(null);
  const falar = useRef(aoFalar);
  useEffect(() => {
    falar.current = aoFalar;
  });
  useEffect(() => {
    setExiste(!!motor());
    return () => atual.current?.abort();
  }, []);
  // Modal fechado não pode deixar o microfone ligado.
  useEffect(() => {
    if (!aberto) atual.current?.stop();
  }, [aberto]);

  function comecar() {
    const Motor = motor();
    if (!Motor || atual.current) return;
    const r = new Motor();
    r.lang = 'pt-BR';
    r.continuous = true;
    r.interimResults = true;
    r.onresult = (e) => {
      let pronto = '';
      let ainda = '';
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const fala = e.results[i][0].transcript;
        if (e.results[i].isFinal) pronto = juntar(pronto, fala);
        else ainda = juntar(ainda, fala);
      }
      if (pronto) falar.current(pronto);
      setParcial(ainda);
    };
    r.onerror = (e) => {
      if (e.error !== 'aborted')
        setErro(ERROS[e.error] ?? 'Não consegui transcrever. Tente de novo.');
    };
    r.onend = () => {
      atual.current = null;
      setParcial('');
      mudou(false);
    };
    setErro('');
    atual.current = r;
    try {
      r.start();
      mudou(true);
    } catch {
      atual.current = null;
      setErro('Não consegui ligar o microfone. Tente de novo.');
    }
  }

  if (!existe)
    return (
      <small className="ditado">Para falar em vez de escrever, abra no Chrome ou no Edge.</small>
    );
  return (
    <div className="ditado">
      <button
        type="button"
        className={ouvindo ? 'gravando' : ''}
        aria-pressed={ouvindo}
        onClick={() => (ouvindo ? atual.current?.stop() : comecar())}
      >
        <i aria-hidden />
        {ouvindo ? 'Parar' : 'Falar'}
      </button>
      <small aria-live="polite">
        {erro ||
          (ouvindo
            ? parcial || 'Ouvindo... pode falar.'
            : 'Quem transcreve é o navegador. No Chrome, o áudio vai para o Google.')}
      </small>
    </div>
  );
}
