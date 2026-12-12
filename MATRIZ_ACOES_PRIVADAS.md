# Matriz de ações privadas

Inventário do app após as mudanças locais e as migrations aplicadas ao Supabase `uddzljltlszvhkhnxxpz`. A proteção da área exige sessão, papel e vínculo; as rotas da consultoria também exigem MFA concluído. Os casos pgTAP rodam dentro de transação e terminam em `ROLLBACK`.

## Entrada e navegação

| Perfil | Rota de origem e controle | Destino ou ação | Autorização | Estado esperado e verificação | Situação |
| --- | --- | --- | --- | --- | --- |
| Público | `/` → “Ver um treino de exemplo” | `/demo/student` | Pública; somente dados fictícios | Abre a demonstração do aluno. Navegação conferida no build web; inspeção visual pendente. | Parcial |
| Público | `/` → “Ver a área da Sâmera” | `/demo/coach` | Pública; somente dados fictícios | Abre Painel, Alunos, Biblioteca e Mais da demonstração. Conferidos no navegador local. | Conferido |
| Público | `/` → “Entrar com e-mail” | `/login` | Pública | Exibe e-mail, senha e recuperação. Conferido no navegador local. | Conferido |
| Público | `/help` → recuperação e entrada | `/forgot-password` ou `/login` | Pública | Orientações aparecem sem sessão; contato real depende de workspace e canais cadastrados. | Parcial; workspace ainda vazio |
| Aluno convidado | `/accept-invite` → aceitar convite | `/(student)` após vínculo | Token vigente, e-mail confirmado e igual ao convite | Convite ativa o vínculo uma vez; tokens inválidos, usados, revogados ou vencidos falham. `student_invites.test.sql`, 14 casos. | Conferido no banco; e-mail transacional pendente |
| Colaborador convidado | `/accept-staff-invite` → aceitar convite | Área da consultoria e desafio MFA quando necessário | Token e e-mail correspondentes; membro ativo; MFA | Convite consome uma vez, permissões vêm do servidor. `staff` coberto por políticas e controles de equipe. | Parcial; teste de e-mail pendente |
| Consultoria | `/(coach)` → abas Painel, Alunos, Biblioteca, Feedbacks e Mais | Rotas das cinco abas | Sessão de consultoria e MFA concluído | Sessão de aluno é enviada à área correta; anônimo vai ao login. Rota privada conferida sem sessão. | Parcial; teste com titular pendente |
| Aluno | `/(student)` → abas Hoje, Treinos, Evolução e Perfil | Rotas das quatro abas | Sessão de aluno com vínculo ativo | Conta de outra área não permanece na rota; dados seguem o perfil autenticado. | Parcial; teste com aluno pendente |

## Ações da consultoria

| Perfil | Rota de origem e controle | Destino ou ação | Autorização | Estado esperado e verificação | Situação |
| --- | --- | --- | --- | --- | --- |
| Consultoria | `/(coach)/index` → “Alunos ativos” | `/(coach)/students` | `students.read`, consultoria com MFA | Contagem consulta vínculos ativos; cartão abre a lista. | Parcial; dados reais aguardam workspace |
| Consultoria | `/(coach)/index` → “Faturas abertas” ou “Finanças” | `/finance` | `billing.read`; ações financeiras exigem `billing.manage` e MFA | Contagem atualiza após emissão ou baixa; botão de atualização recarrega. pgTAP verifica valor, repetição, baixa, histórico e bloqueio de papel. | Conferido no banco; tela privada pendente de conta |
| Consultoria | `/(coach)/index` → “Feedbacks novos” ou “Ver feedbacks” | `/(coach)/feedbacks` | Permissão de leitura e tratamento de feedback no workspace | Filtros, resposta e resolução persistem após recarregar; sessões preservam idempotência offline. | Parcial; sessão real em aparelho pendente |
| Consultoria | Painel ou Alunos → “Convidar aluno” | `/invite-student` | `students.manage`, MFA e espaço ativo | Repetir uma tentativa mantém cadastro e convite; reemissão gera token novo e revoga o anterior. `student_invite_requests.test.sql`, 23 casos. | Conferido no banco; e-mail pendente |
| Consultoria | Painel → “Abrir biblioteca”; aba Biblioteca → filtros e “Montar uma rotina” | `/(coach)/library`, editor de rotina | `training.read/manage` conforme ação e MFA | Busca/filtro mostra catálogo; rotina publicada recebe versão e aluno só vê a vigente. `training_routines.test.sql`, 17 casos. | Parcial; homologação em dois aparelhos pendente |
| Consultoria | `/(coach)/more` → Configurações | `/coach-settings` | Proprietária, `workspace.settings.manage`, MFA | Nome, apresentação, canais, visibilidade pública e fuso gravam e persistem. Colaboradora lê campos autorizados sem editar. | Parcial; requer criação da proprietária |
| Consultoria | `/(coach)/more` → Equipe e permissões | `/team` | `team.read`; convidar, alterar e revogar exigem administração e MFA | Convite registra estado, permissões por membro e revogação bloqueia novas leituras. | Parcial; convite de colaborador depende de Auth/e-mail |
| Consultoria | `/(coach)/more` → Avaliações | `/assessments` | `assessments.read/manage`, MFA para gestão | Modelos versionados; solicitação e resposta idempotentes; publicação de resultado restrita ao vínculo. `account_modules.test.sql`, casos 15–25. | Conferido no banco; fluxo visual privado pendente |
| Consultoria | `/(coach)/more` → Arquivos | `/files` | `files.read/manage`; gestão exige MFA | Bucket privado; caminho associa workspace e aluno; vínculo inativo ou outra conta não lê o arquivo. Casos 6–7 e 26–38 de `account_modules.test.sql`. | Conferido no banco; upload em dispositivo pendente |
| Consultoria | `/(coach)/more` → Avisos | `/notifications` | Só avisos próprios; RLS por destinatário | Eventos de fatura e avaliação são deduplicados; push depende de credenciais de entrega e dispositivo. | Base conferida; push pendente |
| Consultoria | `/(coach)/more` → Ajuda | `/help` | Contato e apresentação do próprio workspace; público vê apenas o que foi liberado | WhatsApp/e-mail abre ou pode ser compartilhado. Sem contato cadastrado, a tela informa que o canal não foi liberado. | Parcial; dados reais pendentes |
| Consultoria | `/(coach)/more` → Privacidade e conta | `/privacy` | `privacy.manage`, MFA para análise | Lista pedidos do workspace e grava em análise, aprovado ou encerrado. A política de retenção e exclusão efetiva depende de publicação pela titular. | Parcial; decisão da titular pendente |
| Consultoria | `/finance` → criar/editar/arquivar plano; emitir, dar baixa ou cancelar fatura | RPCs de cobrança e eventos de auditoria | `billing.manage`, MFA | Centavos em BRL, chave idempotente, transições validadas e trilha persistente. Testado em pgTAP. | Conferido no banco |

## Ações do aluno

| Perfil | Rota de origem e controle | Destino ou ação | Autorização | Estado esperado e verificação | Situação |
| --- | --- | --- | --- | --- | --- |
| Aluno | `/(student)/index` → “Abrir treinos” | `/(student)/training` | Vínculo ativo; plano próprio | Plano vigente, retomada e frequência vêm da conta autenticada; lista vazia explica que a personal ainda não publicou rotina. | Parcial; conta real pendente |
| Aluno | Hoje → “Histórico e frequência” | `/(student)/progress` | Sessões próprias | Filtros e histórico refletem sessões sincronizadas; offline e repetição conferidos por `training_sessions.test.sql`, 29 casos. | Conferido no banco; aparelho real pendente |
| Aluno | `/(student)/profile` → Dados pessoais e configurações | `/student-settings` | Próprio perfil; Auth para e-mail e senha | Nome, telefone e preferências persistem; alteração de e-mail pede confirmação. Foto ainda não tem fluxo privado. | Parcial |
| Aluno | Perfil → Faturas | `/student-invoices` | Próprias faturas; RLS e vínculo ativo | Situação e vencimento refletem a baixa da consultoria; acesso cruzado retorna vazio/negado. `account_modules.test.sql`. | Conferido no banco; sem provedor de pagamento |
| Aluno | Perfil → Avaliações | `/assessments` | Próprias solicitações | Responde modelo congelado e vê resultado revisado pela consultoria; outra conta não lê. `account_modules.test.sql`. | Conferido no banco |
| Aluno | Perfil → Arquivos | `/files` | Próprios arquivos e categorias permitidas | Upload, leitura e remoção respeitam vínculo, tipo, tamanho e bucket privado. | Conferido no banco; operação móvel pendente |
| Aluno | Perfil → Avisos | `/notifications` | Destinatário da sessão | Lista eventos próprios, marca leitura e abre destino permitido; preferência persiste. Push pendente. | Parcial |
| Aluno | Hoje ou Perfil → Falar com a Sâmera; Configurações → Ajuda | `/help` | Canal do workspace vinculado | WhatsApp abre com mensagem genérica ou e-mail abre; compartilhamento permite copiar contato. | Parcial; falta canal real |
| Aluno | Perfil → Privacidade e conta | `/privacy` | Próprio pedido | Um pedido aberto fica visível e impede duplicata; exclusão efetiva aguarda política aprovada. | Parcial; política pendente |
| Aluno | Perfil → Sair da conta | encerra sessão e volta a `/` | Própria sessão | Cache privado deixa de estar acessível depois de sair. | Parcial; smoke autenticado pendente |

## Autenticação, avisos e ações de treino

| Perfil | Rota de origem e controle | Destino ou ação | Autorização | Estado esperado e verificação | Situação |
| --- | --- | --- | --- | --- | --- |
| Público/aluno | `/login` → “Esqueci minha senha” | `/forgot-password` e retorno pelo link | E-mail da própria conta | Link usa callback do app e leva a `/reset-password`; depende de provedor de e-mail configurado. | Parcial |
| Consultoria | login/callback → `/mfa-enroll` ou `/mfa-challenge` | conclui MFA e volta a `/(coach)` | TOTP ativo e JWT AAL2 | RPCs de gestão recusam AAL1. Casos de banco verificam bloqueio em configurações, equipe e finanças. | Conferido no banco; cadastro da titular pendente |
| Aluno | `/routine` → iniciar, pausar, marcar série, carga, descanso, terminar e sincronizar | sessão local SQLite e RPC de sincronização | Própria rotina e sessão | Modo avião, reabertura, conflito e repetição mantêm uma sessão. `training_sessions.test.sql`; gravação física depende de aparelho. | Parcial |
| Aluno | Rotina → “Ver demonstração” | YouTube/Shorts ou MP4 permitido | Mídia da versão prescrita; direitos e origem registrados | Player interno/fallback preserva estado do treino; biblioteca web empacota 173 ativos. Shorts e MP4 em Android/iPhone reais pendentes. | Parcial |
| Consultoria/aluno | Evento de treino, fatura ou avaliação → aviso | `/notifications` e destino tipado | Destinatário e rota permitida | Um evento cria no máximo um aviso por chave; deep link volta a verificar sessão e vínculo. | Parcial; push pendente |

## Cobertura e pendências externas

- Foram executados 127 casos pgTAP nos seis arquivos SQL, todos aprovados em transações revertidas: isolamento RLS (6), convites (14), convite atômico (23), rotinas (17), sessões (29) e módulos de conta (38).
- Lint, TypeScript, Jest (7 suítes e 33 casos), checagem de dependências Expo, validação do `config.toml`, export web e `git diff --check` passaram. O export web produziu 50 bundles de rota e 173 ativos.
- A navegação pública e as quatro abas da demonstração da consultoria foram abertas no navegador. O endereço privado `/finance` enviou a sessão anônima ao login. O fluxo autenticado das telas privadas não foi homologado por falta de proprietária, e-mail transacional e contas de teste persistentes.
- As capturas existentes em `artifacts/previews/` e `PLANO_AJUSTES_VISUAIS_MOBILE.md` são trabalho local de outra tarefa; permanecem preservadas e fora da publicação pública. A revisão visual desta execução cobriu entrada, login, ajuda pública e demonstração da consultoria.
- O relatório de `npm audit` encontrou 20 alertas moderados. A correção automática ampla quer trocar `jest-expo`/Expo por versões incompatíveis com a SDK 58; nenhuma troca forçada foi aplicada. A maior parte aponta ferramentas de teste/build (`glob`/`minimatch`), e precisa de atualização compatível dos mantenedores.
- Faltam: titular e membros no Auth, SMTP/callbacks/deep links de produção, contato oficial da consultoria, política de retenção e texto legal, chaves de assinatura/contas de loja, aparelho Android/iPhone, ambiente de sandbox de cobrança, credenciais de push e decisões C08 do plano de conclusão sobre agenda, IA, pontos/desafios, portal web e protocolos avançados de avaliação.

## Execução do plano Perfil do aluno PWA · 12/12/2026

- **Alvo e revisão:** alias HTTPS [samera-braga-treinos-homolog.vercel.app](https://samera-braga-treinos-homolog.vercel.app), cuja última publicação registrada é `homolog-update-2026-12-11`. O export final foi aberto em `http://127.0.0.1:4173`, com marca `local-1797082057599`, baseado em `main` no commit `eb41b4df32191cf0f4152249313445404ebcaeab` e alterações locais não commitadas. A versão do alias não foi atualizada.
- **Dados pessoais:** tela com campos de perfil e preferências, troca de e-mail/senha por Supabase Auth e escolha/troca/remoção de foto privada. O smoke local confirmou o encaminhamento de `/student-settings` sem sessão para login com retorno preservado. A migration foi aplicada ao projeto remoto; sem contas de teste e SMTP não foi confirmada gravação, confirmação de e-mail, reautenticação ou isolamento entre alunos.
- **Avaliações:** fluxo da tela inclui solicitação/revisão, validação de campos obrigatórios, preservação local do estado de envio e nova tentativa de recarregar a lista. `/assessments` sem sessão foi redirecionada ao login com o destino preservado. Sem conta de personal e alunos vinculados, a solicitação, resposta, parecer e isolamento não foram persistidos nesta execução.
- **Arquivos:** a tela contempla seleção de documento/foto, limites de formato e tamanho, registro idempotente, link assinado solicitado sob demanda e remoção autorizada. `/files` sem sessão foi redirecionada ao login com o destino preservado. A migration `20261212150000_student_profile_pwa_flows.sql` foi aplicada no Supabase remoto e suas colunas foram conferidas; upload, abertura e isolamento continuam sem teste autenticado.
- **Faturas:** a tela lista faturas e permite anexar comprovante vinculado à própria fatura, sem alterar situação ou valor. `/student-invoices` sem sessão foi redirecionada ao login com o destino preservado. Não havia fatura ou conta de teste para confirmar upload, baixa manual, estados vencido/cancelado ou isolamento.
- **Falar com a Sâmera:** o smoke local abriu `/help`; sem contato público cadastrado, a tela informa essa condição. Há ações de cópia e abertura de canal configurado. Não foi testado envio nem abertura de canal real porque falta o contato oficial da consultoria.
- **Demonstração e aparência:** em desktop, os quatro itens de serviço no Perfil de demonstração abriram descrições com CTA de login, e “Voltar ao Perfil” retornou à lista após a correção do estado local. “Falar com a Sâmera” abriu a ajuda pública e informou que não há contato público disponível. A navegação direta de `/assessments`, `/files`, `/student-settings` e `/student-invoices` encaminhou ao login mantendo `returnTo`. A validação foi feita no export local, não no Safari nem em PWA instalada. iPhone físico pendente.
- **Verificações:** TypeScript passou; Jest passou com 7 suítes e 33 testes; `npm run build:web` passou com 50 bundles e 48 rotas; lint terminou com 0 erros e 38 avisos; `git diff --check` passou. No Supabase remoto, `account_modules.test.sql` passou 48/48 verificações em transação revertida; as contagens de usuários, perfis, workspaces, alunos, faturas e arquivos continuaram em zero. O teste local segue sem execução: o CLI apontou falta de banco em `127.0.0.1:54322`.
- **Situação dos cinco fluxos:** ainda parciais. A migration e a validação pgTAP foram concluídas. A prova funcional depende de criar contas fictícias autorizadas, configurar e-mails/callbacks, fornecer contato oficial e validar operações persistidas. O aceite em iPhone requer aparelho físico.

## Revisão de homologação · 11/12/2026

- A PWA está publicada no alias HTTPS [samera-braga-treinos-homolog.vercel.app](https://samera-braga-treinos-homolog.vercel.app), apontado ao Vercel Preview `dpl_6xghivuFuhjbyV1p8z6poSffuiBZ`. Entrada, treino demonstrativo, login, recuperação e redefinição abriram por rota direta no Edge.
- O build usa a URL Supabase existente e a chave publicável. A tela de login deixou de exibir o estado “Ambiente local sem conexão configurada”; isso não prova autenticação. Não há titular nem duas contas fictícias disponíveis para verificar convites, login, permissões, isolamento ou e-mail.
- O registro anterior de 127 casos pgTAP aprovados em 06/12 permanece como evidência de banco. Nesta revisão, a listagem do histórico remoto excedeu o tempo limite em duas tentativas; não houve nova migration ou deploy de banco.
- PWA: manifesto, ícone, HTTPS, Service Worker, cache da rota demonstrativa offline e troca entre duas versões no mesmo alias foram verificados no Edge. A reabertura offline comprovou o conteúdo da demonstração. O teste de série, gravação em SQLite e sincronização única após rede retornar continua pendente em iPhone e com conta autenticada.
- As rotas de Configurações, Ajuda, Finanças, Avaliações, Arquivos e Avisos continuam parciais para uso privado. Regras e RPCs têm cobertura histórica pgTAP; a verificação visual autenticada, cobrança manual, envio de arquivos e permissões por usuário não foram feitas nesta revisão.
- Web Push segue pendente: não há VAPID, endpoint de inscrição/envio, botão de ativação verificado, evento real de teste nem teste com a PWA instalada.
- Dependências para fechar: permissões Auth Admin e duas contas de aluno de teste, SMTP, lista de retorno com o alias de homologação, iPhone com Safari/Tela de Início, URLs de vídeos próprios e Shorts com direitos, canal de suporte, regra de retenção/exclusão da titular e credenciais/serviço de Push.

## Execução do plano de conclusão da PWA · 12/12/2026

- **Revisão e deployment:** branch `codex/pwa-pilot-2026-12-12`, código `fa04af3b75aa8b7ad16d6d1e5d720f2b44f777fb`; deployment Preview `dpl_6NoDartUa4sVR68NWe3SZ15KSyTh`. A URL HTTPS está em [Vercel Preview](https://samera-braga-treinos-evkg4xa8w-leonardo-sales-alves-projects.vercel.app/). O link de compartilhamento fica fora do Git porque contém o token temporário.
- **Público sem conta Vercel:** share link abriu a PWA. Requisições sem cookies de conta, seguindo apenas o cookie temporário do share link, retornaram HTTP 200 para `/`, `/training`, `/manifest.webmanifest` e `/sw.js`. O manifesto indica `standalone`; o worker inclui `/training` e não inclui `/finance`.
- **Área privada:** abrir `/training` sem sessão Supabase chegou a `/login` e mostrou e-mail, senha e recuperação. Nenhuma sessão de aluno ou personal foi criada. A matriz de acesso autenticado e o isolamento entre contas continuam parciais.
- **Modo offline:** a revisão inclui cache limitado ao shell do treino, cache de conta separado pelo ID autenticado e retomada do rascunho offline sem consultar a rotina nem criar sessão sem rede. Testes unitários e CI passaram. Registro real de séries, troca de conta e sincronização idempotente após reconexão continuam pendentes em iPhone.
- **Conferências locais:** `actionlint`, TypeScript, Jest (8 suítes/37 testes), export web (50 bundles/48 rotas) e diff passaram; lint ficou com 0 erros e 38 avisos. O CI passou no SHA de código `fa04af3`. A auditoria de dependências apontou 20 alertas moderados sem altos ou críticos.
- **Bloqueios:** ambiente descartável Supabase não disponível no plano Hobby e Docker/Postgres local ausente; histórico de migrations não foi alterado. Também faltam Auth Admin/SMTP, contas fictícias, vídeos aprovados e contato oficial para homologar os fluxos da personal e dos alunos. O aceite físico em iPhone e Web Push segue pendente.
