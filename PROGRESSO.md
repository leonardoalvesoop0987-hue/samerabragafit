# Progresso do Sâmera Braga Treinos

Atualizado em 06/12/2026. Revisão-base `44c0a42`, branch `main`; a publicação inicial `f743b7e` já foi enviada e conferida em `origin/main`. Ajustes da configuração de lint aguardam envio.

## Estado

| Etapa | Estado | Evidência e pendências |
| --- | --- | --- |
| E00 · Diagnóstico e ambientes | validado | Branch `main`, revisão-base `44c0a42`. Repositório GitHub público `leonardoalvesoop0987-hue/samerabragafit`; commit inicial `f743b7e` confirmado em `origin/main`. Supabase ativo `uddzljltlszvhkhnxxpz` confirmado; 11 migrations aplicadas e conciliadas com os arquivos locais. Auth ainda não tem titular, workspace ou usuários; não há conta EAS/Apple/Google, SDK Android ou aparelho disponível. |
| E01 · Base, marca e interface | parcial | Rotas privadas, telas de consultoria/aluno e áreas demonstrativas. Lint, TypeScript, Jest, configuração Expo e export web passaram. Entrada, login, ajuda pública, abas da consultoria de demonstração e redirecionamento anônimo de Finanças foram conferidos no navegador. APK/AAB/iOS e testes em aparelho aguardam ferramentas e contas. |
| E02 · Acesso e alunos | parcial | Login por sessão/perfil, MFA TOTP, convites, aceite atômico, lista privada e tentativas idempotentes têm migrations hospedadas. Convites e isolamento passaram em pgTAP; configuração de Auth/SMTP e fluxo com contas persistentes seguem pendentes. |
| C03 · Catálogo e prescrição | parcial | Catálogo, revisão de direitos, rotinas versionadas, publicação e players YouTube/MP4 têm código e migrations hospedadas. 17 casos pgTAP passaram; acervo final e prova nos aparelhos aguardam validação. |
| C04 · Execução e acompanhamento | parcial | Sessões offline em SQLite, fila idempotente, retomada e conflitos; histórico, frequência e feedback. 29 casos pgTAP e testes unitários passaram; piloto com telefone real pendente. |
| C05–C06 · Consultoria e acompanhamento | parcial | Configurações, ajuda, equipe, finanças/faturas, avaliações, arquivos privados, avisos e solicitações de privacidade estão nas telas e migrations. 38 casos pgTAP passaram. Conta da titular, canais de suporte, SMTP, regra de retenção e smoke autenticado pendentes. |
| C07 · Distribuição | pendente | APK/AAB/iOS, assinatura, loja e instalação dependem de projeto EAS, contas Android/Apple, SDKs e aparelhos. Nenhum build nativo foi feito. |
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
- A publicação inicial `f743b7e` foi enviada à branch `main`; `.env.local` e capturas ficaram fora dela. O workflow `Verificações` (run `47601661164`) falhou no lint automático, que instalou ESLint sem configuração versionada; TypeScript e Jest foram pulados. A configuração flat do Expo e as dependências de lint agora estão declaradas, aguardando nova execução no GitHub.
- Bloqueios do smoke autenticado: não há titular, workspace nem usuário de teste no Supabase; e-mail transacional/callbacks, contato oficial e política de retenção ainda precisam de dados da consultoria. EAS/Apple/Google, assinatura, SDK Android e aparelhos reais também faltam.
- `npm audit` registrou 20 alertas moderados em dependências indiretas de teste/build; a correção forçada rebaixa Expo/Jest e foi evitada. Capturas e plano visual de outra tarefa seguem preservados fora do push.
