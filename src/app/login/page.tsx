import Link from "next/link";
import { redirect } from "next/navigation";
import { loginAction, registerAction } from "@/app/actions";
import { Lotus, Mountain } from "@/components/art";
import { ActionForm, PasskeyLogin } from "@/components/client";
import { getDb } from "@/db";
import { passkeys, users } from "@/db/schema";
import { registrationOpen } from "@/lib/auth";
import { APP_NAME, today } from "@/lib/format";
import { currentUser, isMale } from "@/lib/session";

export const metadata = { title: "Entrar" };
export const dynamic = "force-dynamic";

export default async function Login({ searchParams }: { searchParams: Promise<{ registo?: string }> }) {
  if (await currentUser()) redirect("/dashboard");
  const open = await registrationOpen(await getDb());
  const noAccounts = (await (await getDb()).select({ id: users.id }).from(users).limit(1)).length === 0;
  const creating = open && (noAccounts || (await searchParams).registo === "1");
  const hasPasskey = (await (await getDb()).select({ id: passkeys.id }).from(passkeys).limit(1)).length > 0;
  const male = await isMale();
  const input = (name: string, label: string, type: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div>
      <label className="label" htmlFor={name}>{label}</label>
      <input id={name} name={name} type={type} required className="input" {...extra} />
    </div>
  );
  return (
    <main className="grid min-h-dvh place-items-center p-4" data-male={male}>
      <div className="rise w-full max-w-sm">
        <Lotus className="symbol-f mx-auto mb-2 h-12 w-20 text-gold-deep" />
        <Mountain className="symbol-m mx-auto mb-2 h-12 w-20 text-gold-deep" />
        <h1 className="text-center font-serif text-4xl font-medium text-gold-deep">{APP_NAME}</h1>
        <p className="mb-6 mt-2 text-center text-sm text-muted">{creating ? "Vamos preparar o teu espaço privado." : "O teu espaço privado."}</p>
        {creating ? (
          <ActionForm key="registo" action={registerAction} submit="Criar a minha conta" className="card grid gap-4">
            {input("name", "Como te chamas?", "text", { autoComplete: "name" })}
            <fieldset>
              <legend className="label">Sexo</legend>
              <div className="grid grid-cols-2 gap-2">
                {[["feminino", "Feminino"], ["masculino", "Masculino"]].map(([value, label]) => (
                  <label key={value} className="input flex cursor-pointer items-center justify-center gap-2 has-checked:border-sage-deep">
                    <input type="radio" name="sex" value={value} required className="accent-[var(--sage-deep)]" />{label}
                  </label>
                ))}
              </div>
            </fieldset>
            {input("birthDate", "Data de nascimento", "date", { autoComplete: "bday", min: "1900-01-01", max: today() })}
            {input("email", "Email", "email", { autoComplete: "email" })}
            {input("password", "Palavra-passe (mínimo 10 caracteres)", "password", { autoComplete: "new-password", minLength: 10 })}
            {input("photo", "Fotografia de perfil (opcional, até 10 MB)", "file", { required: false, accept: "image/png,image/jpeg,image/webp" })}
            <label className="flex gap-2 text-sm"><input type="checkbox" name="demo" defaultChecked className="mt-1 accent-[var(--sage-deep)]" />Começar com dados de demonstração fictícios, que podes remover depois.</label>
          </ActionForm>
        ) : (
          <div className="grid gap-3">
            {hasPasskey && <PasskeyLogin />}
            <ActionForm key="entrar" action={loginAction} submit="Entrar" className="card grid gap-4">
              {input("email", "Email", "email", { autoComplete: "username" })}
              {input("password", "Palavra-passe", "password", { autoComplete: "current-password" })}
            </ActionForm>
          </div>
        )}
        {open && !noAccounts && (
          <p className="mt-4 text-center text-sm">
            <Link href={creating ? "/login" : "/login?registo=1"} className="underline">{creating ? "Já tenho conta" : "Criar uma conta nova"}</Link>
          </p>
        )}
      </div>
    </main>
  );
}
