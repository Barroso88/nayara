"use client";

import { useEffect, useState } from "react";
import { pushDetailsAction, pushSubscribeAction, pushTestAction, pushUnsubscribeAction } from "@/app/actions";

/** Which account turned notifications on in this browser, so another one is never enrolled by itself. */
const OWNER = "push-user";

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

async function current() {
  return (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription() ?? null;
}

/** Signing in again starts a new session; this links the device to it. */
export function PushSync({ userId }: { userId: string }) {
  useEffect(() => {
    if (!supported() || Notification.permission !== "granted" || localStorage.getItem(OWNER) !== userId) return;
    void current().then((sub) => sub && pushSubscribeAction(sub.toJSON()));
  }, [userId]);
  return null;
}

export function PushSettings({ userId, publicKey, details }: { userId: string; publicKey: string; details: boolean }) {
  const [showDetails, setShowDetails] = useState(details);
  const [state, setState] = useState<"a ver" | "sem suporte" | "desligadas" | "ligadas">("a ver");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      if (!supported()) return setState("sem suporte");
      setState(localStorage.getItem(OWNER) === userId && (await current()) ? "ligadas" : "desligadas");
    })();
  }, [userId]);

  const attempt = async (work: () => Promise<string>) => {
    setBusy(true);
    try { setMessage(await work()); } catch { setMessage("Não foi possível. Tenta novamente."); }
    setBusy(false);
  };

  const enable = () => attempt(async () => {
    if ((await Notification.requestPermission()) !== "granted") return "O telemóvel não autorizou. Ativa nas definições do sistema.";
    await navigator.serviceWorker.register("/sw.js");
    const registration = await navigator.serviceWorker.ready;
    const key = Uint8Array.from(atob(publicKey.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
    const sub = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    const result = await pushSubscribeAction(sub.toJSON());
    if (!result.ok) return result.message;
    localStorage.setItem(OWNER, userId);
    setState("ligadas");
    return "Notificações ligadas neste dispositivo.";
  });

  const disable = () => attempt(async () => {
    const sub = await current();
    if (sub) {
      await pushUnsubscribeAction(sub.endpoint);
      await sub.unsubscribe();
    }
    localStorage.removeItem(OWNER);
    setState("desligadas");
    return "Notificações desligadas neste dispositivo.";
  });

  const test = () => attempt(async () => {
    const sub = await current();
    const result = await pushTestAction(sub?.endpoint ?? "");
    return result.message;
  });

  if (state === "a ver") return null;
  if (state === "sem suporte")
    return <p className="text-sm">Este navegador não permite notificações. No iPhone, adiciona primeiro a app ao ecrã principal e abre-a a partir do ícone.</p>;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {state === "ligadas" ? (
        <>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={test}>Enviar um teste</button>
          <button type="button" className="btn" disabled={busy} onClick={disable}>Desligar</button>
        </>
      ) : <button type="button" className="btn btn-primary" disabled={busy} onClick={enable}>Ligar notificações</button>}
      <label className="mt-1 flex w-full items-start gap-2 text-sm">
        <input type="checkbox" className="mt-0.5 size-4 accent-sage-deep" checked={showDetails} disabled={busy}
          onChange={(e) => {
            const show = e.target.checked;
            setShowDetails(show);
            void attempt(async () => (await pushDetailsAction(show)).message);
          }} />
        <span>Mostrar detalhes<span className="block text-muted">Ficam visíveis no ecrã bloqueado. Vale para todos os teus dispositivos.</span></span>
      </label>
      {message && <p role="status" className="w-full text-sm text-muted">{message}</p>}
    </div>
  );
}
