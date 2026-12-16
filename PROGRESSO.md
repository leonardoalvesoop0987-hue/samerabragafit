# Progresso do Sâmera Braga Treinos

Atualizado em 12/12/2026. Revisão-base histórica `44c0a42`, branch `main`; o commit `1e47616` com a configuração de lint está em `origin/main`. O workflow desse commit passou.

## Estado

| Etapa | Estado | Evidência e pendências |
| --- | --- | --- |
| E00 · Diagnóstico e ambientes | parcial | Revisão-base `eb41b4d` em `main`; PR PWA #1 está em rascunho na branch `codex/pwa-pilot-2026-12-12`. Supabase ativo `uddzljltlszvhkhnxxpz`; 12 migrations aparecem no histórico remoto e seus nomes correspondem aos arquivos, mas os números de versão divergem e a reconciliação aguarda ensaio isolado. Auth ainda não tem titular, workspace ou usuários; não há conta EAS/Apple/Google, SDK Android ou aparelho disponível. |
| E01 · Base, marca e interface | parcial | Rotas privadas, telas de consultoria/aluno e áreas demonstrativas. O Preview do piloto está publicado em HTTPS na revisão `fa04af3`; a URL fixa anterior continua em uma versão de 11/12. O acesso de homologação usa link compartilhável temporário. Instalação e teste físico no iPhone seguem pendentes. |
| E02 · Acesso e alunos | parcial | Login por sessão/perfil, MFA TOTP, convites, aceite atômico, lista privada e tentativas idempotentes têm migrations hospedadas. Convites e isolamento passaram em pgTAP; configuração de Auth/SMTP e fluxo com contas persistentes seguem pendentes. |
| C03 · Catálogo e prescrição | parcial | Catálogo, revisão de direitos, rotinas versionadas, publicação e players YouTube/MP4 têm código e migrations hospedadas. 17 casos pgTAP passaram; acervo final e prova nos aparelhos aguardam validação. |
| C04 · Execução e acompanhamento | parcial | Sessões offline em SQLite, fila idempotente, retomada e conflitos; histórico, frequência e feedback. 29 casos pgTAP e testes unitários passaram; piloto com telefone real pendente. |
| C05–C06 · Consultoria e acompanhamento | parcial | Configurações, ajuda, equipe, finanças/faturas, avaliações, arquivos privados, avisos e solicitações de privacidade estão nas telas e migrations. `account_modules.test.sql` passou 48 verificações no Supabase remoto. Conta da titular, canais de suporte, SMTP, regra de retenção e smoke autenticado pendentes. |
| C07 · Distribuição | parcial | A revisão PWA `fa04af3` está em um Vercel Preview por HTTPS, com share link temporário; o alias fixo ainda aponta para a publicação de 11/12. APK/AAB/iOS, assinatura, lojas e instalação dependem de projeto EAS, contas Android/Apple, SDKs e aparelhos. Nenhum build nativo foi feito. |
| C08 · Paridade após o lançamento | aguardando escopo | Agenda, retenção, contratação, assistente, pontos/desafios, portal web e protocolos avançados de avaliação requerem decisões da titular registradas no plano de conclusão. |

## Decisões provisórias

- Identificadores locais usam `br.com.samerabraga.treinos` com sufixos de ambiente fora de produção. A titular deve confirmar o identificador final antes de builds públicos.
- O protótipo usa apenas exemplos fictícios. Nenhum convite, cadastro ou dado real foi criado.
- Ícone de demonstração derivado do símbolo criado em `assets/images/app-icon.png`; revisar em Android e iOS quando houver build nativo.
- Catálogo, vídeos, acessos Expo/Apple/Google, projeto Supabase e conteúdo aprovado seguem como dependências externas do plano.

## Evidências desta etapa

- `npm run lint`, `npx tsc --noEmit`, `npm test -- --ci` (7 suítes, 33 casos), `npx expo install --check`, `npx supabase config validate`, `git diff --check` e `npx expo export --platform web`: passaram.
- O export web produziu 50 bundles de rota e 173 ativos. Navegação pública e abas da consultoria de demonstração foram verificadas no navegador; a rota privada de Finanças pediu login sem sessão.
- 127 casos pgTAP passaram no Supabase remoto em transações revertidas: isolamento RLS (6), convites (14), convite atômico (23), rotinas (17), sessões (29) e módulos de conta (38).
- As migrations locais e remotas correspondem, incluindo RLS, convites, catálogo/rotinas, sessões/feedbacks, configurações/finanças, equipe, avaliações/arquivos/avisos, isolamento de funções internas e pgTAP.
- `.env.local` aponta para o projeto confirmado e é ignorado pelo Git. A chave usada no app é publicável; nenhum segredo privilegiado foi incluído em arquivos versionados.
- `npm audit --omit=dev` listou 20 alertas moderados em transitivos de teste/build. `npm audit fix --dry-run` mostrou que a correção forçada rebaixa o Expo/Jest de versão; não apliquei downgrade incompatível.
- As capturas em `artifacts/previews/` e `PLANO_AJUSTES_VISUAIS_MOBILE.md` foram preservadas fora da publicação pública.

## Próxima ação

Preparar a revisão seletiva e o primeiro push em `main`; configurar Auth, e-mail e conta de titular no Supabase; depois executar o smoke test autenticado com duas contas fictícias. Antes de distribuição, confirmar decisões C08, política de retenção e contato oficial, obter assinatura e lojas e validar em Android/iPhone.


## Atualização de execução · 02/12/2026

- E01 segue em execução: após a restauração por npm ci, o bundle web foi corrigido com @expo/metro-runtime; retorna HTTP 200. Capturas Chrome web 1440×1000 em artifacts/previews/.
- E02 segue em execução: cliente Supabase, login por papel e recuperação de senha estão no app. Migration e teste pgTAP aguardam runtime local; supabase test db não alcança PostgreSQL porque o serviço Docker Desktop não está ativo.
- O plano adicional registrou que o teste Playwright em 320, 390 e 1.440 px não reproduziu o corte horizontal da captura anterior. Nenhum build nativo foi feito.
- Verificações: npm run lint, npm run typecheck, npm test -- --ci (2 suítes, 4 testes) e npx expo config --type public passaram. npm ci restaurou 1.146 pacotes; npm reportou 20 achados moderados.
- Dependências de ambiente: Android SDK/aparelho, Docker/PostgreSQL local e contas EAS/Apple seguem indisponíveis.

## Atualização de execução · 02/12/2026 · Plano adicional

- C01: rotas de demonstração separadas das áreas privadas; `/routine` foi para Stack; CTAs de exemplo têm destinos. Pelo navegador, a busca `Paula` retornou um item e “Nova rotina” abriu `/demo/routine`.
- C02: adicionadas migration de escrita via RPC, MFA nas rotas da equipe, lista de alunos lida do Supabase, criação e compartilhamento de convite, aceite por token e testes pgTAP de isolamento e convite. Fluxos com contas isoladas ainda não foram exercitados.
- Checagem web responsiva: navegador em 320, 390 e 1.440 px, `document.documentElement.scrollWidth` igual à largura útil nos três tamanhos. Busca e destino do CTA do editor também foram verificados no browser.
- Capturas desktop atuais: `artifacts/previews/coach-students-fresh.png`, `student-training-desktop.png` e `routine-editor-fresh.png`. As capturas mobile foram exibidas na conferência do navegador; o corte visto na primeira imagem de Chrome headless veio da diferença entre viewport e janela.
- Configuração local do Auth exige confirmação de e-mail, habilita MFA TOTP e define senha mínima de 10 caracteres. A seção do serviço de e-mail local foi alinhada ao CLI v3.
- `npm run typecheck`, `npm run lint` e `npm test -- --ci`: passaram; Jest, 2 suítes e 4 testes.
- CLI Supabase v3 validou `supabase/config.toml` sem avisos. `supabase test db` chega ao alvo local e recebe conexão recusada em `127.0.0.1:54322`; o PostgreSQL/Docker continua inativo, então o pgTAP não rodou.
- Não foram encontrados remote Git, projeto Sâmera entre os projetos conectados, Docker, Android SDK ou aparelho. Nenhuma migração remota, build nativo ou deploy foi executado.

## Próxima ação

Iniciar Docker e executar `npx --yes supabase@^3.5.0 start` e `test db`; corrigir o esquema a partir dos resultados e validar convites com contas de teste isoladas. Para E01, instalar Android SDK e conectar aparelho/emulador antes do development build. iOS depende de conta Apple, EAS e iPhone. Retomar E03–E12 pela ordem das dependências.

## Atualização de execução · 05/12/2026 · Plano de conclusão

- **C01:** o servidor web local respondeu HTTP 200 nas rotas conferidas. Playwright gerou dez PNGs em `artifacts/previews/revisao-2026-12-05/`, com índice e viewport. As capturas cobrem entrada, lista fictícia de alunos, editor de rotina, treino do aluno, login privado sem sessão, além de 320 px e 390 px. `document.documentElement.scrollWidth` e `document.body.scrollWidth` coincidiram com o viewport nos dois tamanhos. As rotas `/feedbacks` e `/training` redirecionaram para login sem sessão. O corte visto em capturas anteriores foi causado pelo método Chrome headless, não pelo layout; as imagens atuais foram geradas com viewport controlado.
- **C02:** a criação de ficha e convite agora usa RPC transacional com chave de idempotência por tentativa; reenvio intencional tem ação separada e revoga o link anterior. A tela atualiza o papel após o aceite. Testes unitários cobrem a chamada idempotente e a reemissão; banco/Auth reais seguem sem prova.
- **C03:** foram adicionados catálogo, aprovação de mídia após confirmação de direitos, editor e publicação versionada, leitura privada do plano e players YouTube/MP4. Exercícios e rotinas de demonstração são fictícios. Sem banco, acervo licenciado e aparelho, não há comprovação de publicação ou reprodução real.
- **C04:** sessões e séries são gravadas localmente em SQLite, entram numa fila idempotente, recuperam o rascunho após reinício e preservam as duas cópias quando há conflito. O histórico do aluno calcula frequência e mostra esforço/cargas; a caixa da personal filtra feedback novo/resolvido e permite responder, resolver e reabrir por RPC com `sessions.manage`. O pgTAP foi ampliado de 23 para 29 verificações, ainda sem execução.
- **Configuração:** `npx expo install --check` passou com as versões alinhadas ao Expo SDK 58; `npx expo config --type public` e `supabase config validate` passaram. `metro.config.js` adiciona o suporte WASM de SQLite no web; a configuração Expo inclui os cabeçalhos COOP/COEP exigidos pelo runtime web.
- **Verificações locais:** `npm run typecheck` passou após as últimas alterações. `npm run lint` passou sem avisos. `npm test -- --ci` passou, 6 suítes e 27 testes. `npx expo install --check`, `npx expo config --type public`, `supabase config validate` e `git diff --check` também passaram.
- **Relatório npm:** `npm audit --omit=dev` listou 20 avisos moderados, sem severidade alta/crítica. A opção forçada sugerida pelo npm rebaixa o Expo para SDK 52; nenhuma alteração forçada foi aplicada, para manter o SDK 58 compatível. O relatório fica pendente de atualização segura dos transitivos e nova triagem.
- **Banco local:** a CLI Supabase v3.5.0 reconhece a configuração; `supabase status` informa que o container do banco do projeto não existe. Tentativas isoladas no WSL/Docker não subiram a stack de Auth/PostgreSQL; os contêineres temporários foram removidos e o PostgreSQL 18 compartilhado permaneceu intacto. Nenhuma migration remota foi executada.
- **Limites externos:** não há remote Git, `.env.local`, projeto Supabase da Sâmera, contas EAS/Apple/Google, Android SDK, iPhone/Android de teste ou acervo aprovado. Nenhum dado real, build nativo, publicação ou deploy foi usado.

**Próxima ação:** repetir lint e conferir o diff; executar as 29 verificações pgTAP em Postgres descartável; ligar um Supabase de homologação com usuários fictícios; confirmar mídias aprovadas e testar APK/TestFlight quando acessos e aparelhos estiverem disponíveis. Depois seguir C05 e C06, preparar C07 e definir o escopo de C08 com a titular.

## Atualização de execução · 06/12/2026 · Plano de funcionalidades

- Projeto Supabase `uddzljltlszvhkhnxxpz` confirmado como alvo ativo. `.env.local` usa URL e chave publicável locais, ignorada pelo Git. As 11 migrations locais foram aplicadas no projeto e conferidas no histórico remoto.
- 127 verificações pgTAP passaram em seis arquivos; todos os SQL de teste terminam com `ROLLBACK`.
- Novas telas privadas para configuração da consultoria e do aluno, ajuda, finanças/faturas, equipe, privacidade, avaliações, arquivos e avisos. Migrations com RLS e funções internas em schema privado.
- A matriz `MATRIZ_ACOES_PRIVADAS.md` registra perfil, origem, rótulo, destino, permissão, estado esperado e teste. Ajuda pública, entrada, demonstração e proteção sem sessão foram conferidas no navegador.
- Testes locais: lint e TypeScript sem erros; Jest 7 suítes/33 casos aprovados; dependências Expo, configuração Supabase e export web passaram. O export web empacotou 50 bundles de rota e 173 ativos.
- A publicação inicial `f743b7e` e a correção de lint `1e47616` estão em `main`; `.env.local` e capturas ficaram fora da publicação. O primeiro workflow falhou porque não havia configuração de ESLint versionada. O workflow seguinte (run `47603752658`) passou com instalação limpa, lint (0 erros, 37 avisos), TypeScript e 7 suítes/33 testes.
- Bloqueios do smoke autenticado: não há titular, workspace nem usuário de teste no Supabase; e-mail transacional/callbacks, contato oficial e política de retenção ainda precisam de dados da consultoria. EAS/Apple/Google, assinatura, SDK Android e aparelhos reais também faltam.
- `npm audit` registrou 20 alertas moderados em dependências indiretas de teste/build; a correção forçada rebaixa Expo/Jest e foi evitada. Capturas e plano visual de outra tarefa seguem preservados fora do push.

## Atualização de execução · 11/12/2026 · PWA iPhone

- **Endereço de homologação:** [https://samera-braga-treinos-homolog.vercel.app](https://samera-braga-treinos-homolog.vercel.app). Alias estável do Vercel Preview; versão atual `homolog-update-2026-12-11`, deployment `dpl_6xghivuFuhjbyV1p8z6poSffuiBZ`. O projeto `samera-braga-treinos` está na equipe Vercel autenticada. O GitHub não permitiu conectar o repositório pela CLI, então a publicação e as variáveis de build foram passadas pela CLI.
- **Ambiente web:** `APP_ENV=staging`, URL Supabase e chave publicável foram enviados como variáveis de build apenas para o Preview. `.env.local` e capturas locais são excluídos pelo `.vercelignore`; nenhuma chave administrativa foi enviada. Para novas versões, publicar com as mesmas variáveis de build e mover o alias `samera-braga-treinos-homolog.vercel.app` para o novo Preview.
- **Correção de exportação:** o `+html.tsx` personalizado omitia `useServerDocumentContext()` e seus nós de CSS, fontes e bundles. No SDK 58 isso impedia hidratação e estilos. Após a correção, a tela inicial e o treino abriram estilizados; HTMLs de entrada, login, recuperação e treino incluem os bundles de hidratação.
- **PWA:** manifesto `standalone`, ícone PNG da marca, instrução de instalação no Safari, cabeçalhos COOP/COEP e Service Worker foram conferidos. No Edge e na URL HTTPS, manifesto e ícone retornaram HTTP 200, o Service Worker ficou ativo e `crossOriginIsolated` ficou verdadeiro.
- **Atualização entre versões:** o alias estável foi apontado para uma segunda versão com id distinto. O Edge mostrou “Uma nova versão está pronta”; o botão “Atualizar” ativou o novo worker e recarregou a aplicação.
- **Offline no navegador:** com a rota demonstrativa do aluno já aberta, a rede foi desligada no Edge por CDP e a tela `/demo/student/training` reabriu com o conteúdo carregado. Isso comprova o cache da demonstração no navegador; não substitui o teste físico em modo avião com SQLite, sessão autenticada e sincronização idempotente.
- **Rotas conferidas no Edge:** `/`, `/demo/student/training`, `/login`, `/forgot-password` e `/reset-password`. A navegação direta preserva layout e conteúdo. O login final mostra o projeto Supabase configurado, sem a mensagem de ambiente sem conexão.
- **Verificações nesta revisão:** `npm run build:web` passou (50 bundles e 48 rotas), `npm run lint` concluiu com 0 erros e 37 avisos já existentes, `npm run typecheck` passou, `npm test -- --ci` passou (7 suítes, 33 testes) e `git diff --check` passou após o registro desta atualização.
- **Supabase:** o projeto ativo continua sendo `uddzljltlszvhkhnxxpz`. A referência histórica registra 11 migrations aplicadas e conciliadas em 06/12/2026 e 127 casos pgTAP aprovados em transações revertidas. Nesta execução, a leitura do histórico remoto excedeu o tempo limite duas vezes; nenhuma migration nem novo deploy de banco foi feito. A CLI de Vercel não conseguiu ligar o GitHub porque a conta não tem permissão de escrita no repositório.
- **Ainda pendente:** criar titular fictícia e dois alunos por Auth Admin, SMTP e lista de redirecionamento/callbacks para o domínio de homologação, e-mails reais de convite e recuperação abertos no Safari, login e permissões autenticados, isolamento SQLite entre alunos, registro de sessão e sincronização única após reconexão.
- **Push e módulos privados:** o push não foi entregue. Faltam VAPID, endpoint de inscrição/envio, teste de evento real e validação instalada. Finanças, arquivos, avaliações, avisos, ajuda e configurações conservam as evidências pgTAP de 06/12; sem contas de teste não houve novo smoke autenticado, cobrança manual visual ou upload real.
- **Piloto:** dependem de iPhone físico com Safari e ícone da Tela de Início, catálogo inicial aprovado (incluindo Shorts e vídeo próprio com direitos confirmados), canal oficial de suporte, retenção e exclusão de conta decididas pela titular. A instalação e a prova de Web Push no iPhone não foram executadas.
- A primeira chamada da CLI criou um deployment marcado como produção. Os dois aliases foram removidos e o deployment foi apagado assim que o alvo foi detectado. A URL fixa atual aponta para um Preview; futuras publicações de homologação usam `--target=preview` explicitamente.

## Atualização de execução · 12/12/2026 · Perfil do aluno PWA

- O trabalho foi feito na pasta existente e na branch `main`, baseada no commit `eb41b4df32191cf0f4152249313445404ebcaeab`. As alterações continuam locais e não commitadas. O alias [samera-braga-treinos-homolog.vercel.app](https://samera-braga-treinos-homolog.vercel.app) mantém a publicação `homolog-update-2026-12-11`; o smoke desta revisão ocorreu no export local `http://127.0.0.1:4173`, marca `local-1797082057599`.
- Perfil de demonstração: os quatro itens do serviço agora abrem uma explicação e CTA de login; o atalho de ajuda abre `/help`. Dados pessoais incluem gravação separada de perfil/preferências, troca de e-mail e senha pelo Auth e foto privada. Não havia conta para verificar persistência, confirmação de e-mail ou isolamento.
- Avaliações: tela com solicitação, envio, revisão, validação de obrigatórios, retorno otimista após gravação e nova tentativa de recarregar a lista. A rota sem sessão preserva o destino ao encaminhar para login; nenhuma solicitação ou resposta foi testada com contas vinculadas.
- Arquivos: tela com seleção de documentos/fotos, limites PDF/JPG/PNG de 15 MB, estados de envio repetível, link assinado curto sob demanda e remoção autorizada. `/files` sem sessão pede login. A migration `supabase/migrations/20261212143838_student_profile_pwa_flows.sql`, com vínculo de comprovante à fatura e estados pending/ready, foi aplicada ao projeto remoto; as colunas foram conferidas.
- Faturas: lista e detalhe com envio de comprovante vinculado à fatura própria; o envio não altera valor ou situação. A rota sem sessão pede login; falta conta/fatura para validar upload, baixa manual e isolamento.
- Ajuda: `/help` foi aberto no smoke local. Como não há contato público habilitado, a tela explica que o contato não está disponível. As ações de copiar e abrir canal estão prontas para contato configurado, que ainda deve ser fornecido pela consultoria.
- Navegação local: em navegador desktop, os quatro itens do Perfil abriram os detalhes e “Voltar ao Perfil” retornou à lista após a correção do estado. “Falar com a Sâmera” abriu `/help` e apresentou o estado correto sem contato público. `/assessments`, `/files`, `/student-settings` e `/student-invoices` redirecionaram para login preservando `returnTo`. Não houve teste autenticado em homologação, Safari, ícone da Tela de Início ou iPhone físico; os cinco fluxos continuam parciais até comprovar dados persistidos.
- Verificações após os ajustes: `npm run lint` concluiu com 0 erros e 38 avisos; `npm run typecheck` passou; `npm test -- --ci` passou (7 suítes, 33 testes); `npm run build:web` passou (50 bundles, 48 rotas); `git diff --check` passou.
- Supabase: o histórico remoto foi lido pelo conector e as 11 migrations anteriores conferem com os arquivos locais. A migration `20261212143838_student_profile_pwa_flows.sql` foi aplicada e aparece no histórico remoto como `20261212143838`. `account_modules.test.sql` passou 48/48 verificações remotas dentro de transação revertida; as tabelas de usuários e dados de teste permaneceram vazias. O teste com CLI local ainda não rodou, pois não há Postgres do Supabase ativo em `127.0.0.1:54322`.
- Pendências para concluir: criar conta de personal e dois alunos fictícios pelo Auth Admin; testar gravação e isolamento autenticados; configurar SMTP e callbacks; receber o contato oficial; validar Safari e instalação em iPhone físico.

## Execução do plano de conclusão da PWA · 12/12/2026

- **Revisão:** branch `codex/pwa-pilot-2026-12-12`, commit de código `fa04af3b75aa8b7ad16d6d1e5d720f2b44f777fb`, sobre `main` em `eb41b4df32191cf0f4152249313445404ebcaeab`. PR #1 permanece em rascunho: https://github.com/leonardoalvesoop0987-hue/samerabragafit/pull/1.
- **Preview:** deployment `dpl_6NoDartUa4sVR68NWe3SZ15KSyTh`, [URL HTTPS](https://samera-braga-treinos-evkg4xa8w-leonardo-sales-alves-projects.vercel.app/), ambiente Preview pronto. O identificador `PWA_BUILD_ID` no service worker é o SHA de código acima. O link compartilhável vence em 30 dias; seu token foi entregue fora deste repositório e não está nesta documentação.
- **Acesso e PWA:** usando o share link sem sessão Vercel, `/`, `/training`, `/manifest.webmanifest` e `/sw.js` responderam HTTP 200. O manifesto retorna `application/manifest+json` e `display: standalone`. O worker retorna `application/javascript`, inclui `/training` no shell e não inclui `/finance`. No navegador, a rota `/training` sem sessão do app encaminhou para `/login`, que exibiu o formulário de entrada. Isso confirma a barreira de sessão; não comprova treino autenticado, gravação offline em aparelho ou sincronização com o banco.
- **Código offline:** o worker limita o cache de navegação a `/`, `/training` e `/demo/*`; callbacks, rotas privadas restantes, respostas Supabase e mídia assinada ficam fora do cache. O armazenamento local de treino separa dados por identidade e apaga o acesso ao sair ou trocar de conta. Retomada e sincronização ainda precisam de prova em iPhone com contas autorizadas.
- **Verificações da revisão:** CI passou no SHA de código. `actionlint`, `npm run typecheck`, `npm test -- --ci` (8 suítes, 37 testes), `npm run build:web` (50 bundles, 48 rotas) e `git diff --check` passaram; lint terminou com 0 erros e 38 avisos. O bundle contém apenas configurações publicáveis do Supabase. `npm audit --omit=dev` listou 20 alertas moderados, sem altos ou críticos; não apliquei a correção que rebaixa Expo/Jest de versão.
- **Migrations:** os nomes dos 12 arquivos correspondem ao histórico remoto, mas os números de versão divergem. A criação de branch de banco foi recusada pelo plano Hobby, e não há Docker/Postgres local para ensaio descartável. Não alterei o histórico remoto nem rodei migration nesta etapa; reconciliação e dry-run ficam pendentes de ambiente isolado.
- **Piloto ainda parcial:** não existem titular, workspace, alunos de teste, SMTP, contato oficial ou catálogo aprovado. Faltam os percursos autenticados com personal, aluno A/B e colaborador, envio/reprodução de vídeos e arquivos, Web Push, e-mail de convite/recuperação, validação de privacidade e teste instalado no iPhone. Nenhum dado real foi criado.

## Atualização de execução · 12/12/2026 · Plano de liberação PWA

- **Branch e revisão:** o código foi enviado na branch `codex/pwa-pilot-2026-12-12`, commit `cfc07a2`, PR #1 segue em rascunho. O Preview registrado acima não recebeu nova publicação; a URL direta continuou protegida pela Vercel sem o link compartilhável. Nenhuma URL nova foi criada.
- **Web Push:** adicionadas as rotas Node `/api/push/key`, `/api/push/subscription` e `/api/push/dispatch`, o controle por aparelho na tela de Avisos e os eventos `push`/`notificationclick` no service worker. O texto mostrado é genérico e o destino passa por uma lista interna permitida. Inscrições ficam ligadas à conta; a fila respeita preferências, deduplica evento/aparelho, repete até cinco vezes e remove endereços expirados. Antes de cada envio, o servidor confirma que o endereço ainda pertence ao destinatário.
- **Desativação e troca de conta:** sair ou trocar de usuário tenta remover a inscrição do servidor e desativa o endereço local antes de mostrar a nova sessão, com limite de cinco segundos para a solicitação. Se não houver conexão, o navegador fica desinscrito; o registro remoto pode permanecer até aceitar a remoção ou rejeitar um envio.
- **Agendamento:** `vercel.json` declara chamada por minuto ao worker, `CRON_SECRET` no padrão de autenticação Bearer da Vercel, duração máxima de 60 segundos e limite de oito segundos por solicitação Web Push. A Vercel executa por minuto nos planos Pro/Enterprise; no Hobby, a frequência é diária. O projeto e o domínio separados para homologação e o plano da equipe ainda precisam ser confirmados antes da ativação. [Limites dos Cron Jobs da Vercel](https://vercel.com/docs/cron-jobs/usage-and-pricing) · [Autorização por CRON_SECRET](https://vercel.com/kb/guide/daily-digest-bot-with-chat-sdk-and-workflow-sdk).
- **Banco e CI:** as 12 renomeações conferem com as versões lidas no histórico remoto e mantêm 100% do SQL anterior. A migration nova `supabase/migrations/20261212190644_push_notifications_delivery.sql` cria tabelas restritas ao servidor, fila e função de claim com lote limitado. O teste pgTAP tem 13 verificações próprias. `.github/workflows/database.yml` fixa Supabase CLI 3.6.0 e opera somente o banco local do runner. No commit `cfc07a2`, o job subiu a stack limpa, recriou as 13 migrations e passou 150 verificações em sete arquivos. [CI de banco](https://github.com/leonardoalvesoop0987-hue/samerabragafit/actions/runs/49026786642) · [CI do app](https://github.com/leonardoalvesoop0987-hue/samerabragafit/actions/runs/49026786634).
- **Conciliação remota:** leitura pelo conector confirmou o único projeto Sâmera `uddzljltlszvhkhnxxpz` e suas 12 versões anteriores. A CLI local recusou `migration list --linked` por não haver referência de projeto configurada. Como esse projeto é produção e ainda não existe uma base separada de homologação, não rodei `db push`, dry-run nem apliquei a nova migration.
- **Dependências:** lockfile e pacotes Expo estão alinhados ao SDK 58. `web-push@4.0.0` e seus tipos foram adicionados. `npm audit --omit=dev` reportou 20 moderadas e nenhuma alta ou crítica. A simulação de correção requer troca incompatível para `expo@52.0.49` ou `jest-expo@56.0.0` para eliminar a cadeia de `minimatch`; mantive o SDK 58 e não usei essas versões.
- **Verificações:** localmente, `npm run typecheck`, Jest (9 suítes, 40 testes), `expo install --check` e `npm run build:web` passaram; o build exportou 50 bundles e 48 rotas, com marca `local-1797109298885`. Lint terminou com zero erros e 38 avisos; `actionlint`, validação JSON de `vercel.json` e `git diff --check` passaram. No CI do app, instalação limpa, lint, TypeScript, Jest e build web também passaram.
- **Sem publicação:** não alterei Supabase remoto, Vercel, Auth, SMTP nem domínio. Não há projeto de homologação, chaves VAPID, conta titular ou alunos fictícios. O teste autenticado, a entrega push real, os vídeos aprovados, o contato e a regra de retenção seguem pendentes da consultoria. O teste instalado em iPhone físico também não foi feito.

## Preparação da produção sem SMTP · 12/12/2026

- A migration `push_notifications_delivery` foi aplicada ao Supabase por conector. A versão registrada é `20261212224857`. O arquivo foi renomeado para corresponder ao histórico remoto, com o mesmo SQL confirmado por hash. As duas tabelas existem e a operação de processar a fila é restrita ao servidor.
- Na Vercel, as variáveis de Production já incluem `APP_ENV`, URL e chave publicável do Supabase, `PWA_PUBLIC_URL`, as chaves VAPID, `VAPID_SUBJECT` e `CRON_SECRET`. A variável administrativa do Supabase continua pendente. A CLI atual recebe `403` para as chaves desse projeto, pois está conectada a outra conta.
- Alunos e equipe podem criar a conta na PWA por convite compartilhado, com token, endereço cadastrado, expiração e revogação verificados no servidor. A entrada mantém a validação de vínculo e MFA. A titular com MFA pode gerar um link individual de recuperação para aluno ativo. A página de recuperação da PWA encaminha ao atendimento. Nenhuma mensagem externa é enviada por essas ações.
- O catálogo mantém os GIFs do app e os links para YouTube, Shorts ou MP4 já hospedado. O contato oficial será configurado no workspace da titular após o acesso ao Auth Admin. E-mail e telefone da titular ficam fora do código versionado.
- TypeScript, lint com zero erros, 46 testes Jest e exportação web passaram. O HTML exportado contém a página de recuperação assistida. O navegador local não abriu dentro do prazo da ferramenta, e os percursos autenticados ainda precisam de teste no destino hospedado.
- A equipe Vercel está no Hobby. A publicação na Vercel aguarda a decisão pelo plano aplicável à consultoria e ao cron por minuto. O PR permanece em rascunho e a validação física no iPhone foi adiada para depois da publicação a pedido do usuário.

## Ajuste do agendamento de Web Push

- Removido o cron por minuto de `vercel.json`. O endpoint autenticado e a fila continuam no projeto. O Supabase Cron fica responsável por chamar o endpoint a cada cinco minutos depois da liberação do domínio e da configuração da chave administrativa. A entrega push continua pendente dessa ativação. A caixa de Avisos funciona de forma independente.
- O ajuste resolve o limite técnico de agendamento para homologação no Hobby. O plano de hospedagem da produção precisa ser compatível com o uso comercial da consultoria.

## Publicação e ativação inicial · 13/12/2026

- A autorização da CLI no Edge liberou o projeto Supabase correto. Foram criados o usuário titular, a consultoria e o canal de WhatsApp público para recuperação de acesso. A chave administrativa foi salva entre as variáveis de servidor da Vercel. O link individual de ativação está em `.vercel/ATIVAR_TITULAR.txt`, fora do Git.
- A PWA foi publicada em [samera-braga-treinos.vercel.app](https://samera-braga-treinos.vercel.app). Foram verificados o HTML de entrada, login e ajuda, o manifesto em modo standalone, o service worker da revisão publicada, a chave VAPID e a recusa de convites inválidos e de recuperação sem sessão.
- O Supabase tem 14 migrations e o job `samera-web-push` está ativo a cada cinco minutos. O token do job está no Vault e na Vercel. Foi identificado `ERR_REQUIRE_ESM` no primeiro teste hospedado do despacho. O commit `8cc6c49` carrega o pacote Web Push via import dinâmico.
- A definição da senha e do MFA cabe à titular. A verificação completa dos fluxos autenticados, do treino offline e do recebimento de push no iPhone fica para o teste após a publicação.
