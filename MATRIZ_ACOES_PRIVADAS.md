# Matriz de ações privadas

Inventário do app após as mudanças locais e as migrations aplicadas ao Supabase `uddzljltlszvhkhnxxpz`. A proteção da área exige sessão, papel e vínculo; as rotas da consultoria também exigem MFA concluído. Os casos pgTAP rodam dentro de transação e terminam em `ROLLBACK`.

## Entrada e navegação

| Perfil | Rota de origem e controle | Destino ou ação | Autorização | Estado esperado e verificação | Situação |
| --- | --- | --- | --- | --- | --- |
| Público | `/` → “Ver um treino de exemplo” | `/demo/student` | Pública; somente dados fictícios | Abre a demonstração do aluno. Navegação conferida no build web; inspeção visual pendente. | Parcial |
| Público | `/` → “Ver a área da Sâmera” | `/demo/coach` | Pública; somente dados fictícios | Abre Painel, Alunos, Biblioteca e Mais da demonstração. Conferidos no navegador local. | Conferido |
| Público | `/` → “Entrar com e-mail” | `/login` | Pública | Exibe e-mail, senha e recuperação. Conferido no navegador local. | Conferido |
| Público | `/help` → recuperação e entrada | `/forgot-password` ou `/login` | Pública | Orientações aparecem sem sessão; contato real depende de workspace e canais cadastrados. | Parcial; workspace ainda vazio |
| Aluno convidado | `/accept-invite` → aceitar convite | `/ (student)` após vínculo | Token vigente, e-mail confirmado e igual ao convite | Convite ativa o vínculo uma vez; tokens inválidos, usados, revogados ou vencidos falham. `student_invites.test.sql`, 14 casos. | Conferido no banco; e-mail transacional pendente |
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
