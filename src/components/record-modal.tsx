"use client";

/** Opens a record on top of the current screen. The record's own page stays for direct links. */
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { X } from "lucide-react";
import { viewRecordAction } from "@/app/actions";
import type { RecordView } from "@/lib/record-view";
import { RecordCard } from "./record-card";

// Documents keep their own page, with the file preview.
const RECORD = /^\/(?!documentos\/)([a-z-]+)\/([0-9a-f]{8}-[0-9a-f-]{27})$/;

export function RecordModal() {
  const [view, setView] = useState<RecordView | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    // Capture phase: runs before the link itself navigates.
    const open = async (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const link = (e.target as Element).closest?.("a[href]");
      const href = link?.getAttribute("href") ?? "";
      const match = href.match(RECORD);
      if (!match) return;
      e.preventDefault();
      const found = await viewRecordAction(match[1]!, match[2]!).catch(() => null);
      if (found) setView(found);
      else router.push(href);
    };
    document.addEventListener("click", open, true);
    return () => document.removeEventListener("click", open, true);
  }, [router]);

  useEffect(() => setView(null), [pathname]);
  useEffect(() => {
    if (view) dialog.current?.showModal();
  }, [view]);

  if (!view) return null;
  return (
    <dialog ref={dialog} aria-label={view.title} onClose={(e) => e.target === dialog.current && setView(null)}
      onClick={(e) => e.target === dialog.current && dialog.current?.close()}
      className="rise !w-[min(24rem,calc(100vw-2rem))] !rounded-[1.75rem] !border-[#c9a15f]/40 !p-0 shadow-2xl">
      <div className="relative">
        <button type="button" onClick={() => dialog.current?.close()} aria-label="Fechar" className="absolute right-3 top-3 grid size-8 place-items-center rounded-full bg-sage-soft"><X size={15} /></button>
        <RecordCard view={view} deleteTo={null} onDeleted={() => setView(null)} />
      </div>
    </dialog>
  );
}
