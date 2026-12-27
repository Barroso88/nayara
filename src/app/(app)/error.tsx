"use client";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="card mx-auto max-w-md text-center">
      <h1 className="mb-2 text-2xl">Algo não correu bem</h1>
      <p className="mb-4 text-sm text-muted">Os teus dados estão seguros. Tenta carregar a página de novo.</p>
      <button className="btn btn-primary" onClick={reset}>Tentar novamente</button>
    </div>
  );
}
