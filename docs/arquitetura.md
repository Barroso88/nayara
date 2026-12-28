# A Minha Agenda — Arquitetura

## Abordagens consideradas
1. **Next.js full-stack + Drizzle + PostgreSQL (PGlite em local)** — escolhida. Um só processo, sem instalar base de dados, mesmo código em qualquer alojamento.
2. Next.js + serviço gerido (ex.: Supabase) — menos código de autenticação, mas os dados de saúde passam por terceiros desde o desenvolvimento.
3. SPA + API separada — mais peças para manter, sem benefício para uma única utilizadora.

## Camadas
- `src/db` — esquema relacional e ligação (`DATABASE_URL` ou PGlite em `data/pg`).
- `src/lib` — domínio puro e testável: cifra, autenticação, registos, agenda, lembretes.
- `src/lib/resources.ts` — definição declarativa de cada tipo de registo; listas, formulários, validação, pesquisa e filtros derivam daqui.
- `src/app` — ecrãs (Server Components) e Server Actions.

## Segurança
- Passwords com scrypt; sessões opacas guardadas em hash; cookie `httpOnly`, `SameSite=Lax`, `Secure` em produção.
- Todas as leituras e escritas filtram por `userId`.
- Ficheiros e campos sensíveis cifrados com AES-256-GCM (`APP_KEY`).
- CSP com nonce, verificação de origem das Server Actions, limite de tentativas, registo de auditoria.

## Decisões
- A filtragem e a pesquisa são feitas em memória depois de decifrar: adequado ao volume de uma pessoa.
- Os ficheiros ficam na base de dados (cifrados), para que um único backup contenha tudo.
- Alojamento em produção: por decidir.
