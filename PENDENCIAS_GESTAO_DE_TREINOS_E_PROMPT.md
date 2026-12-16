# Pendências da gestão de treinos e prompt para execução

Revisão de 16 de dezembro de 2026, feita no código local do Sâmera Braga Treinos, no commit `c19ce01` e nas alterações já presentes na pasta. A revisão conferiu telas privadas, serviços, migrations e registros do projeto. A disponibilidade em produção e a entrega de push em dispositivos reais ainda precisam de verificação. O [plano original](PLANO_GESTAO_DE_TREINOS_SAMERA.md) concentra os requisitos completos.

## Pendências confirmadas

### P1. Gerenciar fichas pelo cadastro do aluno

- Adicionar **Alunos → Treinos**, com acesso às fichas vigentes, aos rascunhos e às arquivadas. Permitir abrir uma ficha com a prescrição preenchida, publicar uma nova versão, arquivar e reativar após revisão. Manter o atalho atual da Biblioteca. [Lista privada de alunos](src/features/coach/student-management-screen.tsx#L111) · [Publicação no editor](src/features/training/training-screens.tsx#L433)
- Ligar a edição ao `routineId` existente. O serviço e o banco já aceitam esse ID, mas o editor publica sempre sem informá-lo. Adicionar controle de versão de origem, revisão do rascunho e confirmação idempotente de publicação. Corrigir uma ficha deve manter o mesmo ID e atualizar a versão mostrada ao aluno. [Serviço de publicação](src/features/training/training-service.ts#L197) · [Versionamento no banco](supabase/migrations/20261206023608_training_catalog_and_routines.sql#L240)

### P2. Preservar sessões ao substituir ou arquivar fichas

- Corrigir o envio de uma sessão já iniciada quando a ficha é arquivada. Hoje o banco exige status `published` na sincronização. Registrar o intervalo de disponibilidade das versões e a data de arquivamento, com leitura compatível para fichas antigas. Permitir concluir e reenviar uma sessão válida da versão anterior, preservando data, séries, histórico e idempotência. Bloquear novos inícios de uma ficha arquivada quando o app estiver online ou já tiver recebido o plano atualizado. Fazer essa correção antes de liberar **Arquivar**. [Validação da sessão no banco](supabase/migrations/20261206023615_training_sessions_feedback.sql#L195)

### P3. Agenda semanal real no app do aluno

- Gravar, na versão da ficha, os dias escolhidos pela Sâmera, de 1 a 7 segundo a semana ISO. Aceitar vários dias por ficha, várias fichas no mesmo dia e fichas sem dia marcado. Deixar os dias das fichas atuais vazios até revisão da Sâmera. O calendário fixo da demonstração e o gráfico de frequência do aluno não são agenda de prescrição. [Visão privada Hoje](src/features/account/coach-overview-screens.tsx#L113)
- Em **Hoje**, apresentar os treinos previstos no fuso da consultoria, priorizando a retomada de uma sessão aberta. Em **Treinos**, mostrar os dias e manter todas as fichas vigentes acessíveis. Recarregar o plano ao abrir a tela e ao retornar ao app com conexão. [Treinos do aluno](src/features/training/training-screens.tsx#L698)

### P4. Completar o editor e a biblioteca

- Salvar, reabrir e descartar rascunhos persistentes. Duplicar para o mesmo aluno ou outro aluno ativo da consultoria, começando com os dias em branco. Acrescentar revisão antes de publicar, mensagens de erro por campo e aviso ao sair com alterações ainda não salvas. [Estado atual do editor](src/features/training/training-screens.tsx#L327)
- Permitir mudar a ordem dos exercícios e salvar **Observação para este aluno** em cada item versionado. Mostrar o texto na ficha e durante a sessão, inclusive ao retomar offline. Manter a instrução padrão da biblioteca e a orientação geral da ficha nos campos existentes. Alinhar os limites de séries, descanso e quantidade de exercícios entre a tela e o banco. [Campos do editor](src/features/training/training-screens.tsx#L539) · [Estado da sessão offline](src/features/training/training-session-offline.ts#L137)
- Permitir editar nome e instruções padrão de exercícios próprios com as permissões existentes. Preservar os dados das fichas anteriores e sinalizar item ou mídia indisponível para revisão do rascunho antes de republicar. [Biblioteca](src/features/training/training-screens.tsx#L84)

### P5. Avisos de início e de finalização para a Sâmera

- Gravar o início da sessão no servidor com o ID já gerado no aparelho e criar um aviso para a titular com o aluno, a ficha e o horário. Reaproveitar a execução local. Melhorar os botões de início e finalização e apresentar o resumo antes de salvar o resultado. Pausa e retomada devem conservar a sessão e o aviso já criado. [Início e finalização no aluno](src/features/training/training-session-runner.tsx#L96)
- Enriquecer o aviso genérico de finalização. Informar aluno, ficha, estado concluído ou parcial, tempo ativo e séries realizadas sobre prescritas. Abrir um detalhe da sessão também acessível em **Alunos → Treinos → Histórico**. Incluir pausas, horários, esforço, comentário, cargas e repetições quando existirem. O detalhe deve abrir mesmo sem comentário, pois a lista atual de Feedbacks filtra comentários vazios. Manter Feedbacks para responder aos comentários. [Gatilho de finalização](supabase/migrations/20261206023649_assessments_files_notifications.sql#L476) · [Filtro da caixa de feedback](src/features/training/training-history-service.ts#L74)
- Enfileirar os eventos offline e deduplicar por sessão, destinatária e tipo. Se início e fim chegarem juntos, registrar ambos em ordem na caixa e enviar só o push de finalização. Preservar o relógio real do início e a compatibilidade com o envio de resultado por versões antigas. Manter conteúdo pessoal no detalhe autenticado. Conferir as preferências, a inscrição por aparelho, o clique no aviso e o despacho real na PWA. [Fila de push existente](supabase/migrations/20261212224857_push_notifications_delivery.sql#L37) · [Despacho](api/push/dispatch.ts)

### P6. Disponibilizar o Short selecionado no editor

- Criar o vínculo estável entre exercício do catálogo e Short revisado. Mostrar **Vídeo selecionado** com prévia e canal ao lado do GIF e do link manual. Oferecer a opção se houver vídeo aprovado para aquela variante. Gravar o ID escolhido na versão e preservar a escolha ao reabrir ou duplicar. Aplicar substituições em fichas vigentes por nova publicação. [Seletor atual de demonstrações](src/features/training/training-screens.tsx#L575)
- Conferir reprodução incorporada no app e registrar aprovação de uso dos oito Shorts já selecionados. A curadoria restante tem 133 candidatos para revisar e três exercícios ainda sem candidato adequado. Continuar em lotes com pranchas. A revisão dos demais candidatos pode andar em paralelo, sem atrasar a entrega do seletor. [Oito seleções no plano](PLANO_GESTAO_DE_TREINOS_SAMERA.md#seleção-inicial-e-cobertura) · [Inventário de candidatos](CURADORIA_SHORTS_EXERCICIOS_SAMERA.md) · [Script de revisão](scripts/revisar-shorts-samera.cjs)

## Prompt para o executor

```text
Execute as pendências P1 a P6 deste arquivo no repositório existente do Sâmera Braga Treinos. Leia o plano PLANO_GESTAO_DE_TREINOS_SAMERA.md para as regras de cada fluxo e CURADORIA_SHORTS_EXERCICIOS_SAMERA.md para identificar os candidatos ainda pendentes. Comece conferindo o Git e as alterações locais. Preserve o trabalho existente e atualize o diagnóstico se encontrar uma parte já pronta.

Comece por P2, a compatibilidade das sessões, antes de liberar o arquivamento de P1. Depois entregue P1 e as partes de P4 necessárias para o editor persistente. Priorize P5 logo que iniciar e finalizar possam compartilhar a identidade da mesma sessão. P3 e P6 podem avançar sem esperar a curadoria inteira. Use as telas normais da consultoria e do aluno, além dos serviços, permissões e componentes que já existem.

Reaproveite a RPC que aceita routineId, o versionamento de fichas, a sessão offline e a fila de Web Push. Faça migrations aditivas e preserve o acesso às fichas antigas, as rotinas sem dias, o histórico ligado à versão original e o envio de sessões de clientes antigos. Trate transações, concorrência, duplicatas, respostas perdidas e reenvios. Respeite o escopo da consultoria e do aluno. Permita concluir sem esforço ou comentário e garanta o acesso ao detalhe de uma sessão sem comentário.

Entregue a parte de vídeo com dados revisados por exercício. Confira o vínculo, o player e o estado de aprovação antes de habilitar o Short. Os oito vídeos selecionados são a primeira leva para verificar. Mantenha os demais como candidatos até revisar. Use o script de pranchas para reduzir o tempo de conferência e grave os resultados no inventário.

Verifique os fluxos por lint, typecheck, testes unitários e testes de banco. Acrescente cobertura onde faltar para edição da mesma ficha, isolamento de alunos, publicação repetida, dias de treinos no fuso configurado, sessão offline após arquivamento, início e finalização duplicados, relatório sem comentário e seleção de vídeo. Reteste no navegador com personal e dois alunos de teste. Registre à parte a verificação do push e da retomada offline em iPhone e Android. Aplique migrations ou faça publicação remota apenas quando houver autorização correspondente.

Considere concluído quando a Sâmera puder gerenciar as fichas pelo aluno, escolher os dias e prescrever observações e mídia, e o aluno puder iniciar e finalizar com avisos distintos e relatório para a Sâmera. Informe o que foi alterado, quais testes passaram, quais dependências de ambiente restaram e quais Shorts foram autorizados para aparecer no seletor.
```
