# Progresso do Sâmera Braga Treinos

Atualizado em 02/12/2026.

## Estado

| Etapa | Estado | Evidência e pendências |
| --- | --- | --- |
| E00 · Diagnóstico | validado | O destino de código é `samera-braga-treinos/`, fora do repositório superior `C:/Users/Lenovo`; Git próprio iniciado na branch `main`. Node 24.16.0, npm 11.13.0, ADB e Supabase CLI 2.54.11 disponíveis. `adb devices` não lista aparelho. `ANDROID_HOME`, `ANDROID_SDK_ROOT` e o caminho usual do SDK estão ausentes; Docker não está no PATH. |
| E01 · Base e marca | em execução | Expo SDK 58 e lockfile criados. Entrada de marca, áreas de demonstração para aluno e personal, editor de exemplo e execução com oito níveis de esforço. Há configuração por ambiente, Expo Dev Client, perfis EAS, fonte Instrument Sans, Jest/RTL e CI. Lint e tipos passaram; telas demonstrativas foram conferidas no Chrome. Build nativo e conferência em aparelho continuam pendentes. |
| E02 · Identidade, acesso e alunos | em execução | Fluxo de autenticação por sessão e perfil, callback web/nativo, MFA TOTP para a equipe, criação e revogação de convites, aceite atômico por token e confirmação de e-mail foram adicionados. Lista privada da equipe consulta alunos no Supabase. Migrações e testes pgTAP aguardam banco local para validação. |
| E03–E12 | pendente | Não iniciadas. |

## Decisões provisórias

- Identificadores locais usam `br.com.samerabraga.treinos` com sufixos de ambiente fora de produção. A titular deve confirmar o identificador final antes de builds públicos.
- O protótipo usa apenas exemplos fictícios. Nenhum convite, cadastro ou dado real foi criado.
- Ícone de demonstração derivado do símbolo criado em `assets/images/app-icon.png`; revisar em Android e iOS quando houver build nativo.
- Catálogo, vídeos, acessos Expo/Apple/Google, projeto Supabase e conteúdo aprovado seguem como dependências externas do plano.

## Evidências desta etapa

- `npm run lint`: passou.
- `npm run typecheck`: passou.
- `npm test -- --ci`: passou, 2 testes da escala de esforço.
- `npx expo config --type public`: passou; Expo SDK 58 e identificadores por ambiente carregados.
- Servidor Expo Web: HTTP 200. A lista demonstrativa de alunos e o treino foram conferidos visualmente no navegador.
- O primeiro teste do preset Expo encontrou extração parcial local de `hermes-parser@0.36.1`; o tarball contém o arquivo. Reinstalar a mesma versão corrigiu o teste, que passou depois.

## Próxima ação

Rodar `supabase test db` quando Docker estiver disponível, corrigir o esquema a partir dos resultados e então concluir o convite/autenticação local. Para E01, instalar Android SDK e conectar um aparelho ou emulador antes do development build. iOS depende de conta Apple, EAS e iPhone.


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
