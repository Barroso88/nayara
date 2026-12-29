# A Minha Agenda

Aplicação web privada para saúde, bem-estar e organização pessoal. Interface em português de Portugal. Cada pessoa vê a aplicação com o seu próprio nome e fotografia (no registo ou em Definições). A arquitetura e as decisões estão em [docs/arquitetura.md](docs/arquitetura.md).

## Cofre de Saúde

Análises, receitas, relatórios, exames, atestados e certificados de vacinação, cada um associado à consulta, exame, vacina, medicamento, registo clínico ou evento a que pertence. Os ficheiros são cifrados. Eliminar um acontecimento não elimina os documentos: passam a "Por associar".

## Ciclo & Saúde Feminina

Módulo opcional: só recolhe dados depois de ativado. Calendário de períodos, registo diário de sintomas, análises, histórico e registos ginecológicos (rastreios, citologias, ecografias, contraceção, notas e, se ativada, gravidez).

- Períodos e registos diários são guardados cifrados, datas incluídas. Nos registos ginecológicos, o título, o resultado e as notas são cifrados.
- Próximo período: a partir de 1 ciclo completo. Ovulação (14 dias antes do período seguinte), janela fértil e fases: a partir de 3. São médias dos últimos 6 ciclos; intervalos fora de 15–90 dias são tratados como registos em falta.
- As estimativas não são método contracetivo nem diagnóstico.
- Exportação em `/api/exportar?formato=ciclo` e eliminação total no próprio módulo. A agenda em `.ics` nunca inclui dados do ciclo.

## Família

Em **Definições → A minha família** criam-se os membros (nome e função), com ou sem conta; a família é comum a todas as contas. Cada registo pode indicar **Para quem** é (nenhum escolhido = geral), um registo para quem não tem conta (filhos, animais) passa a estar, sincronizado e com os lembretes, em todas as contas, e o que for para um adulto também na dele; as listas filtram por pessoa e as medições de cada um ficam em gráficos separados.

## Importar o boletim de vacinas

Em **Vacinação → Importar boletim** lê-se o PDF do Boletim de Vacinas do SNS 24, dentro da aplicação. Antes de gravar mostra-se a lista para confirmar; repetir a importação só acrescenta o que falta.

## A dois

Espaço privado entre duas contas: só abre depois de um convite aceite, e qualquer um o pode fechar, apagando tudo. No "Hoje apetece-me" a outra pessoa é avisada e responde; se aceitar, sorteia-se um local e uma posição das listas do casal, onde cada um pode retirar o que não quer e juntar imagens suas (cifradas). Os desejos só são revelados quando coincidem. Os textos são cifrados, os avisos não dizem o que está lá dentro e a exportação de dados inclui apenas o que a própria conta escreveu ou respondeu (não é reposto pelas cópias de segurança).

## Despesas

O separador **Despesas** é comum a todas as contas da aplicação. Cada categoria tem a sua pergunta (qual supermercado, a que se refere a despesa da casa) e opções que se podem acrescentar. "Pago por" aceita uma pessoa ou ambos. As despesas a dividir (por omissão, as da Casa) mostram a parte de cada um e quem deve a quem nesse mês. Há orçamento mensal opcional e despesas que se repetem todos os meses.

## Criar para várias contas

Ao criar uma consulta, exame, evento, tarefa, vacina, medicamento ou data importante, pode escolher-se **Criar também para** as outras contas da app, sem convite; num registo já existente, ao editar, **Partilhar com**. Os registos ficam ligados: alterar, concluir, apagar ou registar uma toma numa conta muda também na outra (os documentos anexados não são partilhados). Quem tiver conta consegue acrescentar registos às outras, por isso limita quem entra, por exemplo com o Cloudflare Access.

## Notificações

Em **Definições → Notificações** ligam-se avisos no telemóvel: medicação na hora seguinte à toma marcada, os restantes lembretes a partir das 09:00. Precisam de HTTPS; no iPhone, só com a app instalada no ecrã principal.

Cada aviso diz o tipo e o detalhe do lembrete (no máximo três de cada vez, mais um resumo). O conteúdo vai cifrado, mas vê-se no ecrã bloqueado: em Definições pode desligar-se "Mostrar detalhes". A entrega passa pelo serviço de notificações do fabricante (Apple, Google, Mozilla ou Microsoft), que recebe o endereço do dispositivo, a hora e o domínio da app, mas não consegue ler o texto. Terminar a sessão deixa de enviar avisos para esse dispositivo até voltares a entrar. A identidade do servidor é derivada da `APP_KEY`.

## Face ID

Em **Definições → Face ID** ativa-se a entrada sem palavra-passe (passkeys). Só funciona através de um domínio com HTTPS e fica presa a esse domínio. `npm run db:password` remove também os acessos por Face ID.

## Esqueci-me da palavra-passe

Com a aplicação parada, no computador onde ela corre:

```bash
npm run db:password -- o-teu@email.pt
```

Pede a nova palavra-passe duas vezes, sem a mostrar, e termina todas as sessões dessa conta. Para a base de demonstração, acrescenta `PGLITE_DIR=data/demo` antes do comando.

## Requisitos

- Node.js 22.12 ou superior e npm
- Em desenvolvimento não é preciso instalar uma base de dados (usa PGlite, um PostgreSQL embebido)

## Instalação

```bash
npm install
```

```bash
npm run dev
```

Abre `http://localhost:3000`. No primeiro acesso é criada a tua conta (palavra-passe com pelo menos 10 caracteres). Depois disso o registo fica fechado.

## Dados de demonstração

Todos fictícios. Com a aplicação parada:

```bash
npm run db:seed
```

```bash
PGLITE_DIR=data/demo npm run dev
```

A conta de demonstração é `demo@example.test`; a palavra-passe está em `scripts/seed.ts`. O seed recusa correr em produção ou com `DATABASE_URL` definida. Os dados de demonstração podem ser removidos no Dashboard.

## Variáveis de ambiente

Copia `.env.example` para `.env`. Nunca guardes `.env` no controlo de versões.

| Variável | Obrigatória | Para que serve |
|---|---|---|
| `APP_KEY` | Em produção | Chave de 32 bytes em base64 que cifra ficheiros, campos sensíveis e cópias. Gerar com `openssl rand -base64 32`. |
| `DATABASE_URL` | Não | Ligação PostgreSQL. Vazia: PGlite local. |
| `PGLITE_DIR` | Não | Pasta do PGlite (por omissão `data/pg`). |
| `ALLOW_REGISTRATION` | Não | O registo está sempre aberto. `false` fecha-o depois da primeira conta. |
| `ALLOW_HTTP` | Não | `true` permite iniciar sessão por `http://` numa rede doméstica. A palavra-passe e a sessão viajam sem cifra: não expor à Internet. |
| `PUID` / `PGID` | Não | Só no Docker: dono dos ficheiros em `/app/data` (por omissão 99/100, como no Unraid). |
| `ALLOW_LOCAL_KEY` | Não | Só para experimentar a versão de produção neste computador sem `APP_KEY`. Não usar num servidor. |
| `TZ` | Não | Fuso horário de "hoje" e dos lembretes (por omissão `Europe/Lisbon`). |

Sem `APP_KEY`, o desenvolvimento gera uma chave em `data/.key`. **Se perderes a chave, os dados cifrados não se recuperam.** Guarda uma cópia fora do servidor.

## Produção

```bash
npm run build
```

```bash
npm start
```

- Usa um servidor com **disco persistente** (as cópias diárias são escritas em `data/backups`).
- Coloca a aplicação atrás de um proxy com **HTTPS**, que envie `X-Forwarded-Proto`.
- Define `APP_KEY` e, de preferência, `DATABASE_URL`. As migrações da pasta `drizzle/` são aplicadas automaticamente.
- A encriptação do disco e das cópias da base de dados fica a cargo do alojamento.

## Docker e Unraid

Cada envio para `main` testa o código, arranca o contentor para confirmar que responde e publica `ghcr.io/barroso88/nayara:latest`.

No Unraid, em **Docker → Add Container**:

| Campo | Valor |
|---|---|
| Repository | `ghcr.io/barroso88/nayara:latest` |
| Port | `3000` (contentor) → porta livre à escolha |
| Path | `/app/data` → `/mnt/user/appdata/nayara` |
| Icon URL | `http://IP-DO-UNRAID:PORTA/icon-512.png` |
| Variable `APP_KEY` | resultado de `openssl rand -base64 32` |
| Variable `ALLOW_HTTP` | `true`, só se acederes por `http://IP:porta` |

Guarda a `APP_KEY` fora do servidor: sem ela os dados cifrados não se recuperam.

Para repor a palavra-passe, para o contentor e corre no terminal do Unraid:

```bash
docker run --rm -it -v /mnt/user/appdata/nayara:/app/data ghcr.io/barroso88/nayara:latest npm run db:password -- o-teu@email.pt
```

## Cópias de segurança e restauro

- **Automáticas:** uma cópia cifrada por conta e por dia em `data/backups/<conta>/AAAA-MM-DD.copia`; ficam as últimas 14. Copia essa pasta para outro local.
- **Manuais:** em Definições podes exportar os teus dados em JSON (sem cifra: guarda-o com cuidado) e a agenda em `.ics`.
- **Restauro de um JSON:** em Definições (até cerca de 12 MB).
- **Restauro de uma cópia diária ou de um JSON grande**, com a aplicação parada e a mesma `APP_KEY`:

```bash
npm run db:restore -- data/backups/<conta>/<data>.copia o-teu@email.pt
```

O restauro substitui os dados dessa conta. Para a base de demonstração, junta `PGLITE_DIR=data/demo` antes do comando.

## Segurança e privacidade

- Palavras-passe com scrypt; sessões com token opaco (guardado apenas o hash), cookie `httpOnly`, 30 dias, revogáveis em Definições.
- Limite de tentativas de início de sessão e registo de auditoria das operações sensíveis (retenção configurável).
- Todas as leituras e escritas são filtradas pela utilizadora autenticada; validação no servidor.
- AES-256-GCM nos ficheiros e em **alguns** campos de texto sensíveis. Os restantes dados (datas, valores, títulos) não são cifrados pela aplicação.
- Content-Security-Policy com nonce, proteção CSRF das Server Actions, consultas parametrizadas.
- Uploads: apenas PDF, PNG, JPEG ou WebP, verificados pelo conteúdo, até 10 MB.
- Sem analytics, publicidade ou IA. O único serviço externo é o de notificações, e só para quem as ligar.
- Eliminar a conta apaga os registos; as cópias em `data/backups` ficam até as apagares.

A aplicação não faz diagnósticos, não recomenda medicação e não substitui o acompanhamento profissional.

## Testes e desenvolvimento

```bash
npm test
```

```bash
npm run typecheck
```

Depois de alterar `src/db/schema.ts`, corre `npm run db:generate`.

`npm audit` indica 4 vulnerabilidades moderadas no `esbuild` usado pelo `drizzle-kit`, uma ferramenta de desenvolvimento.

## Limitações atuais

- Os lembretes aparecem dentro da aplicação; não há envio push, Telegram ou email.
- Google/Apple Calendar: apenas exportação `.ics`, sem sincronização.
- Apenas português de Portugal.
- Conversão de unidades só para peso, temperatura e glicemia.
