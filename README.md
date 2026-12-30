# Sâmera Braga Treinos

App Android/iOS da consultoria Sâmera Braga. A base usa Expo, React Native, TypeScript e Expo Router.

## Estado atual

O app mantém demonstrações com dados fictícios separadas das áreas privadas protegidas por sessão e perfil. A autenticação inclui callback web/nativo, recuperação de senha, sessão por senha para a equipe, com MFA opcional e convite de aluno por RPC idempotente, confirmação de e-mail e vínculo no banco.

As telas privadas incluem painel e menu da consultoria, lista de alunos, catálogo, editor e publicação versionada de rotinas, execução offline em SQLite, histórico/frequência, feedback, configurações, ajuda, finanças, equipe, privacidade, avaliações, arquivos privados, avisos e faturas do aluno. O banco de produção `uddzljltlszvhkhnxxpz` tinha 22 versões de migration na auditoria de 30/12/2026. A autenticação aceita senha; papéis, permissões e vínculos continuam sendo verificados no banco. A revisão local contém uma migration adicional para encerrar inícios abandonados, ainda não aplicada em produção. A reprodução de mídia e a retomada offline precisam de verificação em Android e iPhone.

As capturas atuais das páginas estão em [artifacts/previews/revisao-2026-12-05](artifacts/previews/revisao-2026-12-05/README.md). Elas foram feitas com dados fictícios; as rotas privadas sem sessão mostram o login.

O registro de etapas, evidências e pendências está em [PROGRESSO.md](PROGRESSO.md). A lista de rotas, ações, permissões e verificações está em [MATRIZ_ACOES_PRIVADAS.md](MATRIZ_ACOES_PRIVADAS.md). A especificação do produto e o plano integral estão na pasta-pai deste repositório.

## Ambiente local

Requisitos escolhidos no diagnóstico: Node 24.16.0 e npm 11.13.0. Instale as dependências com o lockfile:

```sh
npm ci
npm run start
```

Para abrir o protótipo web:

```sh
npm run start:web
```

Para o banco e Auth local, é preciso ter Docker Desktop iniciado e a Supabase CLI disponível:

```sh
npx --yes supabase@^3.5.0 start
npx --yes supabase@^3.5.0 test db
npx --yes supabase@^3.5.0 stop
```

O painel local de e-mails de teste fica em `http://127.0.0.1:54324`. Confirmação de e-mail e MFA TOTP estão ativos na configuração local. As URLs de callback de desenvolvimento estão limitadas ao Expo Web em `localhost`/`127.0.0.1:8081` e ao esquema nativo `samerabragatreinos://`. Configure `.env.local` com os valores exibidos por `npx --yes supabase@^3.5.0 status`.

Para Android local, use um development build e um emulador ou aparelho com depuração autorizada:

```sh
npm run android
```

O iOS é compilado em ambiente macOS/EAS. A validação por TestFlight depende da conta Apple e de um iPhone disponível.

## Verificações

```sh
npm run lint
npm run typecheck
npm test
```

## Ambientes

Copie `.env.example` para `.env.local` e preencha somente valores locais. Não coloque chaves privilegiadas no app. Identificadores e projeto EAS ainda são provisórios e devem ser confirmados pela titular antes de builds externos.

Os perfis EAS estão em `eas.json`: `development`, `preview`, `production-apk`, `production` e `ios-testflight`. Builds remotos e submissões não foram iniciados.

## Revisão de 30/12/2026

O treino salva o início no aparelho antes da chamada ao servidor. A fila tenta enviar ao abrir ou retomar Treinos e ao reconectar; conflitos ficam disponíveis para revisão. O aceite em aparelhos físicos e a entrega de push continuam pendentes. A homologação consultada estava na revisão antiga `eb41b4d` e exigiu acesso Vercel; falta um banco de teste separado para gravar os cenários fictícios.
