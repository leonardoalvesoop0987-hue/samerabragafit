# Plano de gestão dos treinos dos alunos

16 de dezembro de 2026 · Sâmera Braga Treinos

## Resultado esperado

A Sâmera abre o cadastro de um aluno, consulta as fichas vigentes, cria ou duplica uma ficha, prescreve os exercícios, escolhe os dias e publica quando terminar. Ela pode voltar para corrigir uma ficha, publicar a próxima versão ou retirar a ficha da lista ativa. O aluno vê o treino previsto para o dia, pode escolher outra ficha vigente e consegue concluir uma sessão já iniciada mesmo quando a prescrição muda.

O plano parte do código local. O editor já publica uma ficha avulsa com exercícios, séries, repetições, carga, descanso, orientação geral e demonstração. O banco aceita uma nova versão da mesma ficha, porém o editor sempre chama a publicação sem o ID existente. Os dias exibidos na demonstração são fixos. A rotina privada ainda não tem agenda, rascunho persistente, duplicação, ordenação manual ou observação individual por exercício.

## Decisões propostas

| Tema | Regra |
| --- | --- |
| Agenda | Cada ficha tem zero ou mais dias da semana. A semana é recorrente, de segunda a domingo. Uma ficha sem dias continua disponível na lista de treinos. |
| Mais de uma ficha no mesmo dia | Exibir todas em **Hoje**, em ordem estável por nome e ID. O aluno escolhe qual iniciar. |
| Execução fora do dia previsto | Qualquer ficha vigente pode ser iniciada. A agenda orienta a escolha, inclusive quando o aluno altera a ordem da semana. |
| Fuso | Calcular o dia no fuso já configurado pela consultoria. Usar `America/Sao_Paulo` como padrão quando faltar configuração. |
| Publicação | Toda alteração de uma ficha vigente, inclusive dos dias, gera uma nova versão. A edição em andamento permanece visível apenas para a consultoria até a publicação. |
| Rascunho | Um rascunho persistente por ficha em edição. Fichas novas podem ter seus próprios rascunhos. O salvamento é explícito e sair com alterações locais pede confirmação. |
| Duplicação | Copiar uma ficha como rascunho para o mesmo aluno ou outro aluno ativo da mesma consultoria. Copiar prescrição, orientações, demonstrações válidas e ordem. Começar com os dias em branco para evitar agenda indevida. |
| Arquivamento | Retirar a ficha das listas vigentes e de **Hoje**, preservar versões e sessões e permitir reativação por nova publicação. Avisar se houver rascunho e preservá-lo para revisão. |
| Exercícios da biblioteca | Permitir editar nome e instruções padrão pela biblioteca. Mudanças passam a valer para futuras seleções. Para aplicar uma mudança a uma ficha existente, revisar e publicar uma nova versão. |

## 1. Gerenciar as fichas pelo cadastro do aluno

- Na aba **Alunos**, acrescentar **Treinos** na linha do aluno ativo. Abrir uma tela com o nome do aluno, **Novo treino** e as fichas nas seções **Vigentes**, **Rascunhos** e **Arquivadas**. Uma ficha vigente com edição iniciada aparece uma vez, com indicação e ação **Continuar edição**.
- Manter **Biblioteca → Montar treino para um aluno**. Esse atalho abre o mesmo editor e pede a seleção do aluno. Ao entrar pelo cadastro, abrir com o aluno definido.
- Mostrar em cada ficha seu título, dias, última publicação e número da versão. Disponibilizar **Editar**, **Duplicar** e **Arquivar** conforme o estado. Pedir confirmação ao arquivar e mostrar erros junto à ação. Para reativar uma ficha, abrir a última prescrição no editor e publicar uma nova versão após revisão.
- Carregar a versão vigente com todos os valores publicados, incluindo a ordem e as demonstrações. Ao abrir novamente, carregar o rascunho salvo, quando houver. Distinguir visualmente a versão que o aluno recebe da edição em andamento.
- Reaproveitar `training_routines` como identidade da ficha e as tabelas de versões e itens para a prescrição publicada. Usar uma tabela privada de rascunhos com consultoria, aluno, ID opcional da ficha, versão de origem, dados do editor, revisão e data de alteração. Vincular os registros por consultoria e aluno. Garantir unicidade do rascunho por ficha existente.
- Exigir vínculo ativo e a permissão `routines.manage` nas operações da consultoria. Aplicar o mesmo escopo às leituras e conferir as referências de aluno, ficha, exercício e mídia no banco. Aluno lê apenas as próprias fichas vigentes por meio do serviço já existente. Registrar publicação, arquivamento e reativação na auditoria.
- Salvar rascunho com controle de revisão. Publicar em uma transação que verifica a revisão e a versão de origem, cria a versão e os itens, atualiza a ficha e encerra o rascunho. Recusar edição desatualizada com opção de recarregar preservando o conteúdo local para revisão. Uma nova tentativa da mesma publicação deve devolver a versão já gravada, inclusive se a primeira resposta se perder. Desabilitar o botão durante o envio.

## 2. Preservar execução e histórico ao atualizar ou arquivar

O serviço de sincronização exige hoje que a ficha ainda esteja com status `published`. Corrigir essa dependência antes de liberar o botão **Arquivar**. Uma sessão aberta continua vinculada à versão e aos itens com que começou, mesmo se houver uma publicação posterior.

- Registrar quando a ficha foi arquivada e quando cada versão esteve disponível para iniciar. Ao publicar nova versão ou arquivar, encerrar o intervalo de disponibilidade da versão anterior. A reativação gera uma nova versão, com seu próprio intervalo.
- Aceitar a sincronização de uma sessão iniciada enquanto a versão estava disponível e de uma sessão já registrada que está sendo reenviada. Conferir vínculo, versão, itens e dados prescritos conforme as validações atuais. O início informado pelo aparelho é uma referência para compatibilidade offline. Validar datas coerentes e impedir o início de uma ficha arquivada quando o app está online ou já recebeu o plano atualizado.
- Manter os IDs de rotina, versão e itens no rascunho local da sessão. Retomar a sessão pelo próprio registro local, mesmo se a ficha deixar de aparecer na lista. Preservar a chave de idempotência e a regra de uma única sessão por envio repetido.
- Em dados existentes, preencher intervalos a partir das datas de publicação onde houver informação suficiente. Tratar versões antigas com datas incompletas de forma compatível com as sessões registradas e rascunhos prévios. Conferir se já existem fichas arquivadas antes de escolher como tratar datas de arquivamento desconhecidas.
- Na abertura de **Hoje** e **Treinos**, ao voltar ao primeiro plano com conexão e ao atualizar manualmente, recarregar os treinos. Em caso de perda de rede, indicar que a agenda disponível pode estar desatualizada e oferecer a retomada local conforme o suporte atual do app.

## 3. Escolher os dias e mostrar o treino previsto

- No editor, mostrar **Dias da semana** com sete controles acessíveis e seleção múltipla. Exibir os dias em ordem de segunda a domingo e mostrar **Sem dia marcado** quando a seleção estiver vazia. Mostrar os dias na revisão antes de publicar.
- Salvar os dias na versão da ficha como uma lista validada de inteiros ISO de 1 a 7, sem duplicatas e em ordem. Adicionar o campo ao contrato de leitura com lista vazia para versões antigas. Manter o fuso da consultoria disponível no serviço de leitura e centralizar o cálculo de qual treino está marcado para o dia.
- Na aba **Hoje**, mostrar as fichas previstas e priorizar a opção de retomar uma sessão aberta. Em dia sem ficha marcada, mostrar **Nenhum treino marcado para hoje** e encaminhar para **Treinos**. Quando ainda não houver publicação, mostrar o estado vazio correspondente.
- Na aba **Treinos**, listar todas as fichas vigentes com seus dias e oferecer a execução de qualquer uma. A pré-seleção pode sugerir a ficha de hoje. A escolha explícita do aluno prevalece enquanto a ficha continuar vigente.
- As fichas existentes começam sem dia marcado. Títulos como “Segunda — Treino A” ficam disponíveis para a Sâmera conferir e associar manualmente. Em caso de fichas antigas com títulos repetidos, a tela deve mostrar todas com data e versão para facilitar a revisão e o arquivamento individual.

## 4. Completar o editor e a biblioteca

- Manter nome, orientação geral, séries, repetições em texto, carga opcional, descanso em segundos e seleção da demonstração. Alinhar a validação da interface aos limites atuais do banco, incluindo 1 a 30 exercícios, 1 a 30 séries por exercício, 0 a 1.800 segundos de descanso e nome de até 160 caracteres. Aceitar rascunhos incompletos e exigir os campos obrigatórios na publicação.
- Acrescentar **Observação para este aluno** em cada exercício, com limite proposto de 1.000 caracteres. Manter campo separado da instrução padrão da biblioteca e da orientação geral. Salvar a observação no item versionado e exibi-la na ficha e no bloco do exercício durante a sessão, inclusive numa retomada offline. Estender o formato local da sessão com leitura compatível para registros que ainda não têm observações. Manter a observação fora do comentário enviado pelo aluno e da carga registrada por série.
- Acrescentar **Mover para cima** e **Mover para baixo** com rótulos acessíveis. Salvar pela ordem do editor e mostrar a mesma sequência na ficha, na sessão e na edição futura. Reaproveitar a inclusão e remoção já existentes.
- Exibir **Salvar rascunho** e **Publicar**. Mostrar qual parte precisa ser corrigida e preservar os campos preenchidos após falha. Antes de publicar, mostrar aluno, título, dias e a lista de exercícios em ordem. Oferecer **Descartar rascunho** com confirmação, mantendo a versão vigente acessível.
- Na duplicação, abrir a cópia no editor com o destino visível e um nome sugerido. O servidor deve validar o aluno de destino e a compatibilidade dos itens. Mídia ou exercício indisponível fica identificado para revisão antes de publicar. A cópia ganha identidade própria e sua primeira publicação começa na versão 1.
- Na biblioteca, acrescentar **Editar exercício** para nome e instruções padrão, com validação de nome duplicado e permissão `exercises.manage`. Para mudanças nas fichas existentes, abrir a edição da ficha e oferecer a atualização dos dados do exercício selecionado. Preservar por padrão os textos e a mídia da publicação anterior ao editar uma ficha versionada, inclusive quando o cadastro correspondente foi alterado. Se um exercício foi arquivado, indicar o item e pedir sua substituição ou remoção antes de republicar.
- Ao reabrir ou duplicar, preservar a escolha de demonstração. Persistir o tipo escolhido quando necessário para distinguir GIF, vídeo e ausência de demonstração. Manter o comportamento atual para itens antigos cujo tipo não foi gravado. Continuar exigindo confirmação de direitos para vídeos novos. Em tentativas repetidas, reutilizar mídia já preparada e elegível.

## 5. Oferecer um YouTube Short selecionado por exercício

No seletor **Como fazer**, oferecer **GIF do app**, **Vídeo selecionado** e **Adicionar link do YouTube Shorts**. A opção **Vídeo selecionado** mostra a prévia, o nome do canal e o Short vinculado ao exercício. A Sâmera pode escolhê-lo com um toque, sem copiar o endereço. Mídias já salvas e a opção sem demonstração continuam disponíveis conforme o exercício. Uma ficha já publicada mantém a demonstração escolhida na sua versão.

### Curadoria dos vídeos

- O código local tem **144 exercícios no catálogo estático**, 18 na lista original e 126 na lista adicional. A curadoria começa pelos registros de `exerciseCatalog`, cruzando nome, equipamento e aliases. Exercícios próprios cadastrados pela consultoria podem ser associados a uma entrada após confirmação da variante. A lista local de código não contém o inventário privado do Supabase.
- Buscar Shorts por exercício e pela variante exata. Priorizar um canal brasileiro quando a execução estiver igualmente clara. Preferir demonstrações de 10 a 40 segundos, com o movimento aparecendo logo no início, enquadramento suficiente, equipamento correto e ao menos uma repetição completa para movimentos dinâmicos. Para posições estáticas, mostrar a postura e o alinhamento com clareza. Evitar montagens, treinos com vários exercícios, introduções longas e anúncios. Confirmar a correspondência assistindo ao trecho, sem depender só do título.
- Registrar uma escolha principal por exercício. A ficha de curadoria deve conter identificador do catálogo, nome, equipamento, ID de 11 caracteres do YouTube, link `/shorts/`, canal, duração, motivo breve, data de verificação, status de incorporação e status de aprovação. Guardar a alternativa somente quando houver uma segunda demonstração adequada. Quando faltar uma correspondência exata, registrar a pendência sem indicar uma variante parecida.
### Seleção inicial e cobertura

Em 16/12/2026, o TubeAlfred estava sem créditos. O vidIQ permitiu pesquisar, consultar canais e analisar visualmente seis vídeos. Os 150 créditos disponíveis foram consumidos nessa rodada. A busca pública do YouTube cobriu os 140 exercícios restantes. Após a revisão inicial por quadros, 8 vídeos têm seleção editorial, 133 exercícios têm candidato para revisão e 3 permanecem sem candidato adequado.

O [inventário de Shorts por exercício](CURADORIA_SHORTS_EXERCICIOS_SAMERA.md) contém os resultados atualizados e os pontos a conferir. Para preencher **Vídeo selecionado**, o executor deve partir dos vídeos das tabelas de seleção editorial e conferir a reprodução incorporada e a aprovação de uso. Os candidatos do inventário entram conforme forem revisados.

#### Shorts selecionados por análise visual do vidIQ

O vidIQ identificou nestes quatro Shorts a variante e o equipamento previstos e pelo menos uma repetição completa. Os quatro mostram a demonstração sem introdução ou promoção, conforme a análise. Os tempos são aproximados. O YouTube retornou o iframe oficial dos quatro vídeos via oEmbed. A reprodução no player do app ainda precisa ser verificada.

| Exercício | Canal e Short | Duração | Evidência |
| --- | --- | ---: | --- |
| Supino com halteres | [Seu Personal Max](https://www.youtube.com/shorts/ceq2KGuY9Ts) | 9 s | Banco reto e dois halteres. Repetição completa de 0 a 5 s. |
| Desenvolvimento sentado | [Marcus Menezes Personal](https://www.youtube.com/shorts/DFXtzdXN_iY) | 14 s | Sentado no banco, com dois halteres. Repetição de 5 a 8 s. |
| Levantamento terra romeno | [Alarcon Preparação Física](https://www.youtube.com/shorts/0epPATwggs8) | 19 s | Execução bilateral com dois halteres, de perfil e de frente. Repetição de 0 a 3 s. |
| Mesa flexora | [Little Coach](https://www.youtube.com/shorts/ehMkHd8EHZ8) | 10 s | Flexão dos joelhos de bruços na máquina. Repetição de 0 a 2 s. |

#### Shorts selecionados por revisão de quadros

| Exercício | Canal e Short | Duração | Evidência |
| --- | --- | ---: | --- |
| Avanço alternado | [Coach Joilson Porto](https://www.youtube.com/shorts/Nx7fdQLBjK8) | 11 s | Seis quadros entre 0,9 e 10,3 s mostram o avanço com dois halteres, o retorno e a alternância das pernas. Reprodução confirmada em um iframe de teste. |
| Prancha lateral | [Alan Ferreira Personal Trainer](https://www.youtube.com/shorts/uruOxgAcnxk) | 7 s | Quadros aos 1,8, 2,9 e 6,6 s mostram a posição isométrica de lado com apoio no antebraço, pernas estendidas e pés empilhados. |
| Elevação de pernas no solo | [Medicina Consulta](https://www.youtube.com/shorts/SGrcg8mmza0) | 8 s | Seis quadros entre 0,5 e 7,6 s mostram elevação bilateral de pernas estendidas e retorno em decúbito dorsal, com execução do início ao fim das amostras. |
| Caminhada com pinça de anilhas | [Made 2 Move Physical Therapy](https://www.youtube.com/shorts/ACd8i6gQ8sg) | 14 s | Seis quadros entre 0,8 e 13,2 s mostram a caminhada com anilhas e o detalhe da pegada em pinça. |

### Vínculo com o catálogo e publicação

- Criar uma chave estável para cada entrada do catálogo e um registro de curadoria vinculado por essa chave. Tratar aliases como auxílio de busca, sem selecionar por correspondência aproximada. Vincular os exercícios do catálogo já importados apenas quando a correspondência exata for inequívoca. Preservar cadastros próprios homônimos para revisão.
- Reaproveitar o fluxo de mídia aprovada e de publicação versionada. Ao selecionar **Vídeo selecionado**, gravar no rascunho a modalidade e o ID concreto da escolha. Na publicação, validar no servidor se o vídeo pertence ao exercício e está aprovado para uso. Reutilizar um vínculo de mídia elegível já existente e gravar o ID e a URL no item versionado, como nas demonstrações publicadas hoje.
- Usar o player existente do YouTube, com reprodução por incorporação oficial. Conferir se o Short está público e pode ser reproduzido incorporado, e registrar a aprovação conforme o fluxo de direitos já previsto no app. Evitar reenvio ou cópia do arquivo de terceiros. Se o vídeo sair do ar ou bloquear a incorporação, mostrar o estado indisponível e permitir usar o GIF quando houver. A troca do vídeo recomendado vale para escolhas futuras e a substituição em ficha existente ocorre por nova publicação.
- Oferecer a opção apenas quando houver uma recomendação aprovada para a entrada correspondente. Exercícios sem recomendação continuam com as opções atuais. O catálogo de recomendações deve ser carregado por dados versionáveis, sem depender de chamadas ao plugin na hora de prescrever ou treinar.

### Critérios de aceite

- A Sâmera abre um exercício com Short aprovado, assiste à prévia, seleciona a opção e publica sem colar link. O aluno abre a ficha e vê a mesma demonstração. Reabrir ou duplicar a ficha mantém a modalidade e o vídeo selecionado quando ele estiver elegível.
- Exercícios sem Short aprovado, exercícios com variações parecidas e exercícios próprios não recebem um vínculo por engano. GIF e link manual permanecem funcionais. A remoção de um vídeo é tratada pelo player e a republicação permite escolher um substituto.
- Antes de declarar concluída a curadoria, conciliar os 144 identificadores do código local com o inventário de escolhas e conferir cada exercício na lista. Relatar a quantidade aprovada, as pendências e seus motivos, com revisão dos IDs e do equipamento. Conferir a reprodução no desktop e na PWA móvel.

## 6. Avisar a Sâmera quando o aluno inicia e finaliza um treino

### O que já existe no código

- Em **Treinos**, o aluno escolhe uma ficha vigente e pode iniciar, pausar, continuar, registrar séries, repetições e cargas, além de finalizar como concluído ou parcial. O app salva a sessão no aparelho e envia o resultado ao Supabase ao sincronizar. A sessão registra horário inicial e final, tempo ativo, pausas e descanso. O esforço de 1 a 8 e o comentário do aluno são opcionais.
- O início é salvo no aparelho. Nesse ponto o código ainda não envia um evento ao servidor nem cria um aviso para a personal.
- Na primeira sincronização do resultado, o banco cria o aviso genérico **Treino sincronizado** para a titular, quando a preferência de avisos de treino está ativa. O texto atual não informa aluno, ficha, duração ou a distinção entre concluído e parcial. O aviso abre **Feedbacks**, cuja lista hoje exige comentário preenchido. Assim, uma sessão sem comentário pode gerar aviso e não aparecer naquela lista. O serviço já consulta a duração, mas o cartão atual mostra situação, esforço e comentário.
- Já existe caixa de **Avisos**, fila persistente e Web Push por aparelho. O registro do projeto indica despacho agendado a cada cinco minutos. A entrega para a titular em um aparelho inscrito ainda precisa de confirmação ponta a ponta. O push atual usa texto genérico para a tela bloqueada.

### Fluxo para o aluno e para a personal

- Na ficha vigente, mostrar **Iniciar treino**. Ao tocar, guardar o rascunho local e registrar o início no servidor quando houver conexão. O aluno pode pausar, voltar ou fechar o app e retomar a mesma sessão. O início é registrado uma vez por sessão, sem novo aviso ao retomar. Disponibilizar **Finalizar treino** com resumo e indicação clara de concluído ou parcial. O aluno pode finalizar sem informar esforço ou comentário.
- Na caixa de **Avisos** da Sâmera, mostrar no início o nome do aluno, a ficha e o horário. Exemplo de texto, “Ana iniciou Treino A às 07h12”. Ao clicar, abrir o detalhe autenticado da sessão com situação **Em andamento**. Registrar o horário real de início, inclusive quando o evento for sincronizado posteriormente.
- No aviso de finalização, mostrar o aluno, a ficha, a situação, o tempo ativo e a quantidade de séries realizadas. Exemplo de texto, “Ana concluiu Treino A em 38 min, com 18 de 18 séries”. No detalhe, mostrar início, fim, tempo ativo, pausas, situação, séries e, quando preenchidos, esforço e comentário. Exibir a carga e as repetições registradas por exercício. Usar a duração já calculada na sessão e rotular pausas separadamente, sem deduzir o descanso outra vez do tempo armazenado.
- O push do aparelho avisa que houve início ou finalização. Nome, medidas e comentário ficam disponíveis dentro da área autenticada. A caixa de Avisos funciona com o push desativado. Reaproveitar a preferência de avisos de treino e a inscrição por aparelho. Com o agendamento registrado hoje, o push pode levar cerca de cinco minutos ou mais em caso de nova tentativa. Medir em homologação antes de prometer um prazo menor.

### Banco, sincronização e navegação

- Registrar o início em uma tabela de sessões iniciadas com o mesmo identificador que o aparelho já gera para a sessão, aluno, consultoria, versão e horário. Manter a tabela de resultados e o contrato atual de sincronização para sessões finalizadas. A operação autenticada de início verifica autoria, vínculo ativo e versão própria. Ao finalizar, unir o evento e o relatório pelo ID da sessão. O detalhe devolve o início mesmo antes de existir relatório.
- Criar um aviso por sessão e tipo de evento para a titular, com chave única por destinatária. Atualizar o gatilho genérico de finalização para produzir o novo aviso no primeiro envio e preservar os avisos antigos. Reaproveitar a fila Web Push. Séries e esforço opcionais ausentes devem aparecer como ausência de registro. Um treino parcial deve exibir o total realmente marcado. Evitar calcular o resumo em uma consulta ao aluno diferente da sessão finalizada.
- Gravar os eventos em fila local quando estiver sem rede. Se o servidor receber a finalização sem ter recebido o início, reconstruir o horário inicial a partir do relatório já validado. Quando os dois chegam juntos, registrar os dois na caixa de Avisos, em ordem cronológica, e enviar apenas o push de finalização, com indicação de sincronização posterior no detalhe. Compatibilizar o envio feito por versões antigas do app, inclusive após arquivamento da ficha.
- Fazer o aviso abrir a sessão correspondente por ID e disponibilizar o detalhe também em **Alunos → Treinos → Histórico**. A lista de sessões deve incluir envios sem comentário. Manter a aba **Feedbacks** como local para responder aos comentários. Validar no banco o escopo de sessão, aluno e consultoria, tanto na leitura dos detalhes quanto no destino aberto pelo aviso.
- Garantir que iniciar e finalizar na sequência, tocar duas vezes no botão, reenviar após falha, fechar o app e usar outro aparelho não dupliquem sessões ou notificações. Se o aluno abrir outro aparelho enquanto há uma sessão em andamento confirmada no servidor, indicar a sessão já iniciada e orientar a conclusão no aparelho de origem, onde estão as séries registradas. Se a sessão antiga tiver sido finalizada, atualizar a tela para refletir o resultado.

### Critérios de aceite

- Com personal e aluno autenticados em aparelhos distintos, iniciar uma sessão online. A Sâmera deve ver um único aviso de início com horário e conseguir abrir o detalhe em andamento. Pausar e retomar preservam o mesmo aviso.
- Finalizar uma sessão com esforço e comentário e outra sem comentário. A Sâmera deve ver um único aviso por finalização e abrir os dois detalhes. Conferir tempo ativo, pausas, realizadas versus prescritas e o estado concluído ou parcial. Testar acesso negado entre consultorias.
- Iniciar e finalizar sem conexão, fechar o app e reconectar. Verificar a sequência na caixa de Avisos, um único push de finalização, nenhuma sessão duplicada e preservação da versão da ficha. Repetir com o início já sincronizado e a finalização offline, e com uma ficha que foi arquivada durante a sessão.
- Verificar o push em Android e iPhone com a PWA instalada e a permissão ativa. Testar o clique com a conta da titular, a preferência desativada, o acesso aos avisos dentro do app sem push e a recuperação após falha temporária de entrega.

## Ordem de entrega e critérios de aceite

| Entrega | Dependência e condição para concluir |
| --- | --- |
| 1. Banco e compatibilidade | Migrations aditivas e contratos compatíveis com o app anterior. Comprovar leitura das fichas legadas, isolamento entre consultorias e alunos, edição concorrente, publicação repetida e sessão que sincroniza depois de arquivamento ou troca de versão. |
| 2. Gestão pelo aluno | Entregar listagem, criação, reabertura, publicação de nova versão e arquivamento. Ao editar carga e publicar, o aluno continua vendo uma única ficha para aquele ID e recebe a nova carga. O histórico permanece ligado à versão original. |
| 3. Agenda semanal | Publicar Treino A para segunda e quinta e Treino B para segunda. O aluno vê ambos na segunda, apenas A na quinta e o estado sem treino em um dia livre. Verificar domingo, virada de dia no fuso da consultoria e ficha sem dia marcado. |
| 4. Fluxo completo do editor | Salvar rascunho, fechar e reabrir. Duplicar para outro aluno ativo, alterar ordem e observação e publicar. Conferir que a cópia só chega ao destinatário após publicar, a ordem permanece e a observação aparece durante a execução e na retomada offline. |
| 5. Shorts selecionados | O seletor, o vínculo por exercício e a gravação versionada podem ser preparados em paralelo à pesquisa. Publicar os vínculos revisados conforme a seção anterior e medir cobertura pelo inventário do catálogo. |
| 6. Início, finalização e avisos para a personal | Após garantir a compatibilidade de sessões offline, acrescentar o registro de início, o aviso detalhado de finalização e a abertura do relatório. Esta entrega independe da curadoria de Shorts e pode entrar antes dela. |

### Verificação e liberação

- Estender os testes SQL de rotinas e sessões e os testes do serviço e da sessão offline. Cobrir permissões, atualização da versão correta, segregação da cópia, preservação de dados em falha, reenvio e tentativa de publicar uma revisão antiga. Rodar `npm run lint`, `npm run typecheck`, `npm test` e os testes de banco em ambiente de teste.
- Em homologação, fazer o percurso com uma conta de consultoria e dois alunos de teste. Conferir em navegador desktop e móvel, incluindo a publicação, o que cada aluno vê e a tela de execução. Testar na PWA em iPhone e Android a retomada offline e a sincronização depois de alteração ou arquivamento.
- Aplicar primeiro as migrations compatíveis e depois liberar o app atualizado, mediante autorização para a publicação. Confirmar que a PWA passa a servir a revisão nova e que uma aba anterior continua lendo os treinos. Em caso de regressão de interface, voltar a revisão do app com os dados preservados e manter as mudanças aditivas do banco enquanto a correção é preparada.

## Pontos do código para a execução

- [Cadastro de alunos](src/features/coach/student-management-screen.tsx)
- [Biblioteca, editor e lista de treinos do aluno](src/features/training/training-screens.tsx)
- [Serviço de treinos e publicação](src/features/training/training-service.ts)
- [Visão Hoje e fuso da consultoria](src/features/account/coach-overview-screens.tsx)
- [Execução e estado da sessão offline](src/features/training/training-session-runner.tsx) e [formato local](src/features/training/training-session-offline.ts)
- [Banco de catálogo e fichas](supabase/migrations/20261206023608_training_catalog_and_routines.sql) e [sincronização de sessões](supabase/migrations/20261206023615_training_sessions_feedback.sql)
