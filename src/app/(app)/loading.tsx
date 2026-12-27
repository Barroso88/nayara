export default function Loading() {
  return (
    <div aria-busy="true" aria-label="A carregar" className="space-y-4">
      <div className="skeleton h-12 w-64" />
      <div className="grid gap-4 md:grid-cols-2"><div className="skeleton h-48" /><div className="skeleton h-48" /><div className="skeleton h-48" /><div className="skeleton h-48" /></div>
    </div>
  );
}
