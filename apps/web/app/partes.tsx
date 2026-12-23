'use client';
import { useEffect, useRef, useState } from 'react';
import type { AgentId } from '../../../packages/contracts/src';
import { equipe, sprites } from '../src/office/characters';
import { R } from '../src/office/palette';

export const dolar = (n: number) =>
  'US$ ' +
  n.toLocaleString('pt-BR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export function Pasta({ caminho }: { caminho: string }) {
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

/** O personagem de perto, no mesmo desenho da cena. */
export function Retrato({
  quem,
  pose = 'mao',
}: {
  quem: AgentId;
  pose?: 'mao' | 'para';
}) {
  const tela = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = tela.current?.getContext('2d');
    if (!c) return;
    const { boneco, carimba } = sprites();
    R(c, 0, 0, 40, 48, '#8ed8f2');
    boneco(equipe[quem], pose, 0);
    carimba(c, 20, 45);
  }, [quem, pose]);
  return (
    <canvas className="retrato" ref={tela} width={40} height={48} aria-hidden />
  );
}
