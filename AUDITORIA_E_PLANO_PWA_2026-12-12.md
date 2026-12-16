# Auditoria e plano de conclusão da PWA Sâmera Braga Treinos

**12/12/2026.** A versão local tem as ações do Perfil e exporta para a web. O link de homologação exige login da Vercel em uma sessão limpa. O Supabase tem a estrutura dos módulos sem contas, alunos ou catálogo. O piloto ainda depende de uma versão acessível pela URL, de um treino completo com dados de teste e da validação em iPhone físico.

## Evidências desta auditoria

- **Versões.** A `main` local e `origin/main` apontam para `eb41b4d`. A pasta local contém alterações do Perfil, da PWA, do CI e uma migration nova fora desse commit. O `PROGRESSO.md` identifica a publicação no alias como `homolog-update-2026-12-11`. Nesta auditoria, a raiz e `/sw.js` responderam com redirecionamento `302`. Ao abrir o Perfil pelo alias em sessão limpa, o navegador mostrou a tela de login da Vercel. [URL de homologação](https://samera-braga-treinos-homolog.vercel.app)
- **Build local no navegador.** Dados pessoais, Avaliações, Arquivos e Faturas abriram explicação e CTA de login, com retorno ao Perfil. Falar com a Sâmera abriu Ajuda e informou que não há contato público. As quatro rotas privadas do aluno redirecionaram para login com `returnTo`. Finanças e Equipe também exigiram login. Avisos abriu sem sessão com mensagem de acesso e estado vazio simultâneos. Privacidade abriu o aviso público. Foram abertas as demos de Treinos, Alunos, Biblioteca e Mais. A demonstração do agachamento mostrou uma imagem. O menu Mais da demo mostrou seis itens informativos sem ação. A amostra visual foi feita no navegador desktop.
- **Supabase remoto.** Leitura pelo conector confirmou 12 migrations e dois buckets privados. Contagens exatas retornaram zero para contas, consultorias, alunos, contatos configurados, exercícios, mídias, rotinas, sessões, avaliações, faturas e arquivos ativos. As 12 entradas têm nomes associados aos arquivos locais, com valores de versão diferentes dos prefixos desses arquivos. A última aparece como `20261212143838` no remoto e `20261212150000` no arquivo local. O log anterior registra 48/48 casos do módulo de conta em transação revertida. Nesta auditoria, o banco foi consultado em leitura e o pgTAP não foi reexecutado.
- **Verificações locais.** `npm run lint` passou com 0 erros e 38 avisos. `npm run typecheck` passou. `npm test -- --ci` passou com 7 suítes e 33 testes. `npm run build:web` exportou 50 bundles e 48 rotas. `git diff --check` passou. `npm audit --omit=dev` retornou 20 alertas moderados e nenhum alto ou crítico. A suíte atual não comprova os percursos autenticados nem a instalação no iPhone.

## Prioridades e correções

### P0. Entregar uma revisão acessível e identificável

1. Corrija a indentação do `npm run build:web` em `.github/workflows/verify.yml`. A linha atual está fora de `jobs.checks.steps`. Valide a sintaxe do workflow e confirme que uma execução de CI realmente roda instalação limpa, lint, TypeScript, Jest e build da PWA.
2. Preserve as mudanças de outras tarefas ao preparar a revisão. Inclua no GitHub os arquivos necessários à PWA, os módulos de Perfil e a migration. Exclua credenciais, caches e capturas alheias. Registre o SHA, o identificador do build e o destino Supabase da revisão. A `main` remota e o build local auditado correspondem a revisões diferentes.
3. Confira a proteção do Preview na Vercel. Providencie um endereço HTTPS acessível ao público de homologação sem conta Vercel, com o login da própria PWA para as áreas privadas. Use um ambiente sem dados reais para o piloto técnico. Preserve a proteção dos demais previews. Se a ligação GitHub–Vercel ainda estiver indisponível, publique por CLI com alvo explícito de preview e documente o que foi publicado.
4. Compare as 12 migrations por nome, SQL e estado de esquema. Após confirmar equivalência, concilie o histórico com a CLI apropriada, ensaie num ambiente descartável e rode o dry-run. Guarde evidência de que migrations aplicadas não serão reaplicadas. Mantenha os campos e os buckets que a versão atual do Perfil exige. [Supabase CLI — histórico de migrations](https://supabase.com/docs/reference/cli/supabase-migration-repair)

**Aceite.** O CI passa no SHA entregue. Uma sessão limpa abre o app, manifesto e service worker pelo endereço de teste, com o mesmo identificador de revisão. Entradas privadas continuam exigindo a sessão do app. O próximo deploy do banco não reaplica DDL existente.

### P0. Preparar contas, conteúdo e acesso da consultoria

1. Prepare uma consultoria de homologação, uma titular fictícia, alunos A e B e um colaborador com permissões limitadas. Use identidades de teste e o fluxo de convite existente. Configure URL oficial do ambiente, lista de callbacks e SMTP. Deixe a criação da conta titular definitiva e a escolha do contato oficial para os dados autorizados da consultoria.
2. Teste troca e recuperação de credenciais, expiração e revogação de convites, MFA da personal, fechamento de sessão, troca de conta e retorno a páginas internas. Faça os e-mails de teste abrir no Mail/Safari e confira o resultado quando a PWA é reaberta pela tela de início. Assegure que o aluno B não receba dados de A em nenhum percurso.
3. Prepare um catálogo inicial aprovado, com nome, equipamento, instruções, mídia, origem e direitos de uso. Comece com o suficiente para montar treinos completos. A biblioteca privada aceita URLs do YouTube, incluindo Shorts, e HTTPS direto de MP4, com revisão. Para o fluxo de vídeo próprio, inclua escolha do arquivo no iPhone, envio a armazenamento autorizado, revisão e reprodução, com validação de tipo e tamanho. Reaproveite o cadastro por link para o material já hospedado.
4. Cadastre um Short com incorporação permitida e um MP4 próprio. Teste no treino real da pessoa autorizada, com retorno ao exercício quando a mídia indisponível abrir em outro app. Verifique suporte a vídeo sob os cabeçalhos COOP/COEP usados pelo SQLite web. Vincule cada vídeo ao exercício certo e ofereça instruções escritas quando a reprodução falhar.

**Aceite.** A personal aceita convite, acessa com MFA, prescreve e publica. A recebe o treino e abre os dois tipos de vídeo no iPhone. B vê apenas a rotina dele. A tela inicial de suporte exibe o contato conforme a visibilidade configurada.

### P0. Fazer o treino autenticado sobreviver à perda de rede

1. `public/sw.js` limita a navegação offline a `/` e `/demo/*`. `training-session-sqlite.ts` já abre o armazenamento do treino, mas o worker atual não entrega a tela privada no relançamento direto sem rede. Sirva para a rota de treino o HTML estático e os recursos indispensáveis para hidratar o app offline. Nomeie e limite as rotas atendidas. Mantenha respostas do Supabase, URLs assinadas, rotas de autenticação e callbacks fora do cache.
2. Isole os dados offline pela identidade local já confirmada. Revise o que a guarda de sessão e a tela de treino fazem quando Auth e Supabase estão indisponíveis. Permita retomar um treino preparado anteriormente, com indicação de estado local. Descarte acesso aos dados de A ao sair ou mudar para B, conforme as regras da conta. Apresente um estado claro para aparelho sem treino baixado.
3. Teste salvamento de séries, carga, repetições, descanso, esforço, encerramento parcial ou completo, atualização da PWA com rascunho aberto e falha durante a sincronização. Reaproveite a chave idempotente da sessão, trate conflito de versão e mantenha visível a confirmação de sincronização.

**Aceite.** No iPhone, A abre o treino online, ativa o modo avião, registra séries, fecha a PWA, reabre pelo ícone e encerra. Ao voltar à rede e repetir a sincronização, existe apenas uma sessão no banco e o histórico coincide com o treino. A personal recebe o registro e envia feedback. Teste com rede lenta, reinício do aparelho e troca de conta.

### P1. Fechar as ações do aluno e da personal

| Área | Situação auditada | Trabalho e aceite |
|---|---|---|
| Perfil e dados pessoais | Demonstração local clicável. Foto privada e mudanças de credenciais presentes no código. | Validar foto, nome, telefone, preferência, e-mail e senha com persistência. Testar remoção ou troca de foto, erro parcial, reautenticação e sessão após voltar do e-mail. |
| Avaliações | Modelo, solicitação, resposta e revisão no código e no banco. | Personal cria modelo e solicita. A responde, consulta parecer e mantém histórico após atualização do modelo. B permanece isolado. Testar envio duplo, obrigatórios e interrupção de rede. |
| Arquivos e comprovantes | Upload `pending/ready`, link temporário e vínculo com fatura no código e na migration do Perfil. | Enviar PDF e foto pelo seletor do iPhone, abrir, baixar e remover com os papéis permitidos. Simular interrupção e repetição. Verificar objetos órfãos e registros pendentes abandonados. B não obtém metadados nem novo link de A. |
| Finanças e faturas | Emissão, estados e baixa manual no código. O comprovante já tem fluxo próprio na revisão local. | Emitir, anexar, ver o anexo como personal, dar baixa e atualizar como aluno. Testar também vencimento, cancelamento, confirmações web e permissões do colaborador. Confirmar que o anexo não altera o status. |
| Ajuda | A tela abriu e informou falta de contato público. | Cadastrar os canais oficiais, confirmar se ficam públicos ou só para alunos e testar abrir WhatsApp, abrir e-mail, copiar e voltar à PWA. Usar mensagem genérica. |
| Avisos | Há caixa de entrada e eventos em código. Nenhuma implementação de Web Push foi localizada. Fora da sessão, a tela mostra acesso negado junto do vazio. | Aplicar a guarda com destino de retorno e mostrar um único estado por vez. Entregar inscrição/autorização explícita, preferências, entrega e descarte de inscrições vencidas. Testar evento real de treino, avaliação e cobrança, abertura do destino e isolamento com as contas A e B. [WebKit — Web Push na tela de início](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) |
| Alunos, equipe e configurações da personal | Telas e regras de acesso existem. O ambiente remoto não tem vínculos para comprová-las. | Cadastrar, reenviar e revogar convite, buscar e alterar o vínculo conforme as ações disponíveis. Testar convite da equipe, restrição de área, mudança e revogação de acesso, preferência de suporte e o retorno após o login. |
| Prescrição, execução e evolução | Editor com publicação versionada, registro de treino, histórico e feedback no código. | Criar rotina, editar ordem e parâmetros, publicar revisão e conferir treinos vigentes, passados e encerramento parcial. Confirmar histórico do aluno, caixa de feedback da personal e preservação de sessões vinculadas a versões antigas. |
| Privacidade e conta | Aviso público e solicitação registrados. A revisão atual ainda depende de procedimento para executar a decisão. | Aprovar texto e regra de retenção. Definir operação administrativa rastreável de exclusão, tratamento dos registros que precisem ser preservados, sessão e arquivos. Testar pedido, duplicidade, revisão, execução e encerramento com conta fictícia. Verificar o diálogo de confirmação no Safari. |
| Demonstrações | O Perfil do aluno já responde. Financeiro, Avaliações, Arquivos, Avisos, Equipe e Configurações continuam como linhas estáticas em `demo/coach/more`. | Fazer os seis itens abrirem uma descrição útil e um caminho para login, seguindo o padrão do Perfil do aluno. Conferir que dados fictícios e formulários da sessão privada conservam seus comportamentos. |

### P1. Tornar a homologação repetível

- Acrescente à revisão um teste de browser com dados descartáveis para o ciclo personal → aluno → personal, os cinco itens do Perfil e as principais negativas de acesso. Use pgTAP para banco e Storage, incluindo update da foto, confirmação de upload, arquivo de fatura, permissão de operador e acesso após revogação. Confirme as quatro situações de cada tela: carregamento, resultado vazio, erro recuperável e sucesso persistido.
- No Safari e na PWA, teste telas estreitas, safe areas, teclado, toque, VoiceOver, foco, fechar modais e voltar. Confira a instalação pelo ícone e a atualização de versão com a PWA já aberta. Meça o carregamento em rede móvel e os bundles iniciais antes de decidir quais recursos carregar sob demanda. A auditoria desktop não confirma esses itens. [Apple — adicionar à tela de início](https://support.apple.com/guide/iphone/open-as-web-app-iphea86e5236/ios)
- Classifique os 20 alertas npm pela cadeia e pelo alcance no runtime; atualize em conjunto com a versão do Expo compatível. Separe os 38 avisos de lint por comportamento e estilo, priorizando efeitos e dependências com impacto na tela. Repita os testes e verifique que o bundle público contém somente configurações públicas.
- Registre erros de navegação, envio e sincronização por revisão, sem conteúdo de avaliações, credenciais ou URLs assinadas. Documente como restaurar o último deploy funcional e como recuperar migrations sem reexecutar alterações já aplicadas.

### P2. Completar a proximidade funcional com o MFIT

O núcleo a provar neste projeto é cadastro → prescrição com vídeo → treino → evolução e feedback, acompanhado de avaliações, arquivos, faturas e suporte. A equivalência integral ainda não existe. O material oficial do MFIT lista catálogo de vídeos, cópia de rotinas, anamnese, protocolos de avaliação, agenda, notificações e pagamentos, entre outras funções. [MFIT — funções do app](https://ajuda.mfitpersonal.com.br/ajuda/professor/quais-funcoes-o-app-da-mfit-oferece/)

1. Feche as lacunas de treino já levantadas nos planos anteriores: modelos reutilizáveis e cópia de rotina, treinos extras e aeróbicos e exportação em PDF. Confirme quais ações já existem antes de abrir novas telas. Teste cópia independente, histórico intacto, execução de um treino extra e exportação legível.
2. Amplie avaliações com modelos padronizados aprovados pela Sâmera, medidas e fotos quando pertinentes, comparação histórica e exportação. O construtor genérico e o parecer atual são a base. Protocolos avançados ficam condicionados à escolha de quais a consultoria oferece. [MFIT — tipos de avaliação](https://ajuda.mfitpersonal.com.br/ajuda/professor/anamnese-avaliacao-fisica/quais-tipos-de-avaliacoes-posso-fazer-no-app-da-mfit/)
3. Registre no C08 as decisões de agenda, pagamentos digitais, assistente, desafios e pontos, automações de retenção e portal de contratação. Para cada recurso aprovado, defina quem opera, o fluxo esperado e o teste completo. O piloto da PWA pode seguir com as funções principais e a cobrança manual.

## Ordem de execução no Codex

1. Corrigir CI, identificar a versão e reconciliar migrations. Preparar dados fictícios enquanto se resolve o acesso ao Preview.
2. Testar autenticação, vídeos e prescrição. Corrigir a retomada offline e comprovar a sincronização.
3. Percorrer todos os fluxos P1 com dois alunos, personal e colaborador. Corrigir os casos com evidência e repetir no mesmo endereço.
4. Fazer o aceite físico em iPhone. Atualizar `PROGRESSO.md` e `MATRIZ_ACOES_PRIVADAS.md` com revisão, URL, resultados e pendências externas. Só marcar o piloto apto depois de testar a PWA instalada, a privacidade da conta e os dados reais de configuração autorizados para o piloto.
5. Planejar as entregas P2 com a Sâmera a partir do uso do piloto. Tratar APK e lojas como uma decisão futura da consultoria.

Se faltar acesso Vercel, caixas de teste, iPhone físico, acervo aprovado ou contato oficial, registre qual evidência está pendente e conclua as etapas independentes. Esta auditoria deixou o código, as configurações da Vercel e os dados do Supabase sem alterações.
