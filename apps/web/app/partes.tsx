'use client';
import { useState } from 'react';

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
