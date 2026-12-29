import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { Download } from "lucide-react";
import { credentialsAction, deleteAccountAction, demoAction, memberAction, removeMemberAction, passkeyRemoveAction, profileAction, restoreAction, revokeSessionAction, settingsAction } from "@/app/actions";
import { ActionButton, ActionForm, PasskeyActivate, ThemePicker } from "@/components/client";
import { Card, PageHeader } from "@/components/ui";
import { family, ROLES } from "@/lib/family";
import { auditLogs, passkeys, sessions } from "@/db/schema";
import { PushSettings } from "@/components/push";
import { vapidKeys } from "@/lib/push";
import { COMMON_THEMES, FEMALE_THEMES, MALE_THEMES } from "@/lib/format";
import { REMINDER_TYPES } from "@/lib/reminders";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Definições" };

export default async function SettingsPage() {
  const { db, user, settings, profile } = await requireUser();
  const [active, audit, keys] = await Promise.all([
    db.select().from(sessions).where(eq(sessions.userId, user.id)).orderBy(desc(sessions.lastSeenAt)),
    db.select().from(auditLogs).where(eq(auditLogs.userId, user.id)).orderBy(desc(auditLogs.createdAt)).limit(30),
    db.select().from(passkeys).where(eq(passkeys.userId, user.id)).orderBy(desc(passkeys.createdAt)),
  ]);
  const offeredThemes = [
    ...(profile.sex !== "masculino" ? FEMALE_THEMES : []),
    ...(profile.sex !== "feminino" ? MALE_THEMES : []),
    ...COMMON_THEMES,
  ];
  const muted = new Set(settings.mutedReminders ?? []);
  const input = (name: string, label: string, type: string, value?: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label className="label" htmlFor={`s-${name}`}>{label}</label>
      <input id={`s-${name}`} name={name} type={type} defaultValue={value} className="input" {...extra} />
    </div>
  );
  const choose = (name: string, label: string, value: string, options: [string, string][]) => (
    <div>
      <label className="label" htmlFor={`s-${name}`}>{label}</label>
      <select id={`s-${name}`} name={name} defaultValue={value} className="input">{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
    </div>
  );

  const members = await family(db);
  const memberFields = (uid: string, name: string, role: string) => (
    <>
      <label className="label !mb-0" htmlFor={`m-${uid}-n`}>Nome</label>
      <input id={`m-${uid}-n`} name="name" defaultValue={name} required maxLength={80} className="input" />
      <label className="label !mb-0" htmlFor={`m-${uid}-f`}>Função</label>
      <input id={`m-${uid}-f`} name="role" defaultValue={role} list="funcoes" maxLength={40} placeholder="Pai, Mãe, Filha, Cadela…" className="input" />
    </>
  );
  return (
    <>
      <PageHeader title="Definições" intro="A aplicação à tua maneira. Idioma: Português (Portugal).">
        <Link href="/dashboard?editar=1" className="btn">Configurar o dashboard</Link>
      </PageHeader>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <Card title="Perfil">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {profile.photo && <img src={`/api/ficheiros/foto?v=${profile.updatedAt.getTime()}`} alt="A tua fotografia" className="mb-3 size-20 rounded-full object-cover" />}
          <ActionForm action={profileAction} className="grid gap-3">
            {input("name", "Nome", "text", user.name)}
            {choose("sex", "Sexo", profile.sex ?? "", [["", "Por indicar"], ["feminino", "Feminino"], ["masculino", "Masculino"]])}
            {input("birthDate", "Data de nascimento", "date", profile.birthDate ?? "")}
            {input("phone", "Telefone", "tel", profile.phone ?? "")}
            {input("photo", "Fotografia (até 10 MB)", "file", undefined, { accept: "image/png,image/jpeg,image/webp" })}
            {profile.photo && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="removePhoto" className="size-4 accent-[var(--sage-deep)]" />Remover a fotografia atual</label>}
          </ActionForm>
        </Card>

        <Card title="A minha família">
          <ul>
            {members.map((m) => (
              <li key={m.id} className="border-b border-line last:border-0">
                <details>
                  <summary className="flex cursor-pointer items-center justify-between gap-2 py-2 text-sm">
                    <span><strong>{m.name}</strong>{m.role && <span className="text-muted"> · {m.role}</span>}</span>
                    <span className="text-xs text-muted">{m.userId ? "tem conta · " : ""}editar</span>
                  </summary>
                  <ActionForm action={memberAction.bind(null, m.id)} className="grid gap-2 pb-2">
                    {memberFields(m.id, m.name, m.role)}
                  </ActionForm>
                  {!m.userId && <ActionButton className="btn btn-sm btn-danger mb-3" confirm={`Remover ${m.name} da família? Os registos ficam, sem essa indicação.`} action={removeMemberAction.bind(null, m.id)}>Remover</ActionButton>}
                </details>
              </li>
            ))}
          </ul>
          <details className="mt-3">
            <summary className="btn btn-sm cursor-pointer">+ Adicionar membro</summary>
            <ActionForm action={memberAction.bind(null, null)} submit="Adicionar" className="mt-2 grid gap-2">
              {memberFields("novo", "", "")}
            </ActionForm>
          </details>
          <datalist id="funcoes">{ROLES.map((r) => <option key={r} value={r} />)}</datalist>
          <p className="mt-3 text-xs text-muted">A família é comum a todas as contas desta aplicação.</p>
        </Card>

        <Card title="Preferências">
          <ActionForm action={settingsAction} className="grid gap-3 sm:grid-cols-2">
            <ThemePicker key={settings.theme} value={settings.theme ?? "claro"} offered={offeredThemes} />
            {choose("dateFormat", "Formato de data", settings.dateFormat ?? "longo", [["longo", "27 dez. 2026"], ["curto", "27/12/2026"], ["iso", "2026-12-27"]])}
            {choose("weightUnit", "Peso", settings.weightUnit ?? "kg", [["kg", "Quilogramas"], ["lb", "Libras"]])}
            {choose("temperatureUnit", "Temperatura", settings.temperatureUnit ?? "C", [["C", "Celsius"], ["F", "Fahrenheit"]])}
            {choose("glucoseUnit", "Glicemia", settings.glucoseUnit ?? "mg/dL", [["mg/dL", "mg/dL"], ["mmol/L", "mmol/L"]])}
            <span />
            {input("leadDays", "Avisar com quantos dias de antecedência", "number", String(settings.leadDays ?? 7), { min: 0, max: 90 })}
            {input("auditMonths", "Guardar registo de atividade (meses)", "number", String(settings.auditMonths ?? 12), { min: 1, max: 120 })}
            <fieldset id="notificacoes" className="col-span-full">
              <legend className="label">Notificações ativas</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {Object.entries(REMINDER_TYPES).map(([key, label]) => (
                  <label key={key} className="flex items-center gap-2 text-sm"><input type="checkbox" name={`notify-${key}`} defaultChecked={!muted.has(key)} className="size-4 accent-[var(--sage-deep)]" />{label}</label>
                ))}
              </div>
            </fieldset>
          </ActionForm>
        </Card>

        <Card title="Os teus dados">
          <div className="flex flex-wrap gap-2">
            <a className="btn" href="/api/exportar"><Download size={14} />Exportar tudo (.json)</a>
            <ActionButton action={demoAction.bind(null, true)} confirm="Carregar dados de demonstração fictícios? Os teus registos mantêm-se." confirmLabel="Carregar">Carregar demonstração</ActionButton>
            <ActionButton action={demoAction.bind(null, false)} confirm="Remover todos os dados de demonstração?" confirmLabel="Remover">Remover demonstração</ActionButton>
          </div>
          <p className="my-3 text-xs text-muted">O ficheiro exportado contém os teus dados legíveis. Guarda-o num local seguro. A aplicação guarda também uma cópia cifrada diária no servidor (as últimas 14).</p>
          <ActionForm action={restoreAction} submit="Restaurar cópia" danger className="grid gap-3">
            {input("backup", "Restaurar a partir de um ficheiro exportado (substitui os registos atuais)", "file", undefined, { accept: "application/json", required: true })}
          </ActionForm>
        </Card>

        <Card title="Credenciais">
          <ActionForm action={credentialsAction} submit="Atualizar" className="grid gap-3">
            {input("email", "Email", "email", user.email, { required: true })}
            {input("next", "Nova palavra-passe (opcional)", "password", "", { autoComplete: "new-password" })}
            {input("current", "Palavra-passe atual", "password", "", { autoComplete: "current-password", required: true })}
          </ActionForm>
        </Card>

        <Card title="Notificações">
          <p className="mb-3 text-sm text-muted">Avisos de medicação à hora da toma, e dos restantes lembretes a partir das 09:00. O conteúdo vai cifrado até ao teu telemóvel.</p>
          <PushSettings userId={user.id} publicKey={vapidKeys().publicKey} details={settings.pushDetails !== false} />
        </Card>

        <Card title="Face ID">
          <p className="mb-3 text-sm text-muted">Entra sem escrever a palavra-passe. A tua cara nunca sai do telemóvel: o servidor guarda apenas uma chave pública.</p>
          {keys.length > 0 && <ul className="mb-3">{keys.map((k) => (
            <li key={k.id} className="flex items-center gap-2 border-b border-line py-2 text-sm last:border-0">
              <span className="min-w-0 flex-1">
                <span className="block truncate">{k.name} · {k.rpId}</span>
                <span className="text-xs text-muted">{k.lastUsedAt ? `Usado em ${k.lastUsedAt.toLocaleString("pt-PT")}` : "Ainda não usado"}</span>
              </span>
              <ActionButton className="btn btn-sm" action={passkeyRemoveAction.bind(null, k.id)} confirm="Remover este acesso por Face ID?" confirmLabel="Remover">Remover</ActionButton>
            </li>
          ))}</ul>}
          <PasskeyActivate />
        </Card>

        <Card title="Sessões ativas">
          <ul>{active.filter((s) => s.expiresAt > new Date()).map((s) => (
            <li key={s.id} className="flex items-center gap-2 border-b border-line py-2 text-sm last:border-0">
              <span className="min-w-0 flex-1">
                <span className="block truncate">{s.userAgent ?? "Dispositivo desconhecido"}</span>
                <span className="text-xs text-muted">Última atividade: {s.lastSeenAt.toLocaleString("pt-PT")}</span>
              </span>
              {s.id === user.sessionId ? <span className="chip">esta sessão</span>
                : <ActionButton className="btn btn-sm" action={revokeSessionAction.bind(null, s.id)}>Terminar</ActionButton>}
            </li>
          ))}</ul>
        </Card>

        <Card title="Registo de atividade">
          <ul className="max-h-60 overflow-y-auto text-xs">{audit.map((a) => (
            <li key={a.id} className="flex justify-between gap-2 border-b border-line py-1.5 last:border-0"><span>{a.action}{a.detail && ` · ${a.detail}`}</span><span className="text-muted">{a.createdAt.toLocaleString("pt-PT")}</span></li>
          ))}</ul>
        </Card>

        <Card title="Eliminar conta" className="lg:col-span-2">
          <p className="mb-3 text-sm text-muted">Apaga definitivamente a conta e todos os registos e documentos. Não é possível anular. As cópias diárias cifradas ficam na pasta <code>data/backups</code> do servidor até as apagares.</p>
          <ActionForm action={deleteAccountAction} submit="Eliminar conta e dados" danger className="grid max-w-sm gap-3">
            {input("password", "Confirma com a tua palavra-passe", "password", "", { required: true, autoComplete: "current-password" })}
          </ActionForm>
        </Card>
      </div>
    </>
  );
}
