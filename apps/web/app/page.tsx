const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://127.0.0.1:4000';

// Provisório: a cena ainda é um HTML estático. A tarefa T02 a transforma em módulos TypeScript.
export default function Page() {
  return (
    <iframe
      title="Escritório dos agentes"
      src={`/escritorio/index.html?api=${encodeURIComponent(api)}`}
      style={{ display: 'block', width: '100%', height: '100dvh', border: 0 }}
    />
  );
}
