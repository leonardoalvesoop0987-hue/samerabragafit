# Plano para concluir o Perfil do aluno na PWA

Execute este plano no repositório `samera-braga-treinos`. A entrega cobre Dados pessoais, Avaliações, Arquivos, Faturas e Falar com a Sâmera. Valide cada fluxo em homologação HTTPS, no Safari e na PWA instalada em um iPhone físico.

## 1. Corrigir o ponto de entrada

- Reproduza `/demo/student/profile` e o Perfil aberto após login de aluno. Confirme a URL da PWA que foi testada. Na demonstração, os cinco itens são textos dentro de `Surface`, sem ação. No perfil autenticado, `src/app/(student)/profile.tsx` já monta `StudentProfileScreen` de `src/features/account/coach-overview-screens.tsx`, com ações para as rotas reais.
- Faça as cinco linhas da demonstração responderem ao toque. Para Dados pessoais, Avaliações, Arquivos e Faturas, explique em uma tela curta o que a função faz e ofereça **Entrar na minha conta**. Em **Falar com a Sâmera**, abra a ajuda pública, que só pode mostrar o contato liberado pela consultoria. Use contas de homologação para demonstrar ações com persistência.
- No perfil autenticado, confirme os destinos abaixo. Cada linha deve funcionar inteira como área de toque e permitir voltar ao Perfil. Teste a abertura direta das rotas, recarregamento e sessão expirada. Após login, restaure o destino permitido, quando aplicável, por uma lista de rotas internas. Em `/assessments` e `/files`, confira que a guarda de sessão aguarda a resolução do papel antes de montar a tela privada. Preserve o acesso da equipe autorizado nessas rotas.
- Prepare uma conta de personal e dois alunos fictícios com vínculos ativos. Use as tabelas, serviços, RPCs e migrations atuais. Confira o histórico remoto antes de adicionar ou aplicar migrations. Mantenha as credenciais fora do código, do Git e das evidências.

## 2. Completar os cinco fluxos

### Dados pessoais → `/student-settings`

1. Reaproveite `settings-screens.tsx` e `account-service.ts`. Salve nome, telefone e preferências do próprio aluno. Ao voltar ao Perfil, atualize o cabeçalho com os dados persistidos. Confira se o nome do perfil de acesso e o nome da ficha da consultoria são campos distintos antes de alterar qualquer sincronização entre eles.
2. Dê ações próprias a editar e-mail e alterar senha. Use Supabase Auth, configure os retornos HTTPS e informe se a mudança foi salva, ficou aguardando confirmação ou falhou. Teste o link aberto pelo Mail/Safari e o retorno à PWA. Trate reautenticação quando solicitada pelo Supabase. Mantenha o fluxo de recuperação existente.
3. Complete a foto de perfil que hoje aparece bloqueada. Reaproveite `profiles.avatar_path`, grave a imagem em armazenamento privado e restrinja a leitura aos perfis autorizados. Permita escolher, trocar e remover a foto, com imagem padrão quando ausente. Preserve a foto anterior se a troca falhar e limpe a substituída após confirmar a nova referência.

**Aceite.** Nome, telefone, preferência e foto persistem após fechar a PWA e fazer login de novo. O e-mail muda após as confirmações exigidas e a nova senha funciona. O aluno B vê apenas os próprios dados. [Supabase Auth — edição de conta](https://supabase.com/docs/reference/javascript/auth-updateuser)

### Avaliações → `/assessments`

1. Reaproveite `assessment-screen.tsx`, os modelos versionados e as solicitações existentes. A personal escolhe um aluno, publica ou seleciona o modelo e solicita a avaliação. Mostre ao aluno as pendentes, enviadas, revisadas e canceladas, com data e estado.
2. Permita abrir a avaliação, preencher campos, validar obrigatórios, enviar e consultar as respostas e o parecer liberado. Use a cópia congelada do modelo no registro. Preserve o que foi digitado na tela quando a rede falhar e impeça envio duplicado. Mantenha a revisão e a publicação do parecer restritas à equipe com permissão.

**Aceite.** A personal solicita, o aluno A responde, a personal revisa e A vê o resultado no histórico. Uma versão nova do formulário não altera respostas anteriores. B não lê, envia nem revisa registros de A.

### Arquivos → `/files`

1. Reaproveite `files-screen.tsx`, `workspace_files` e o bucket `private-student-files`. Liste arquivos do próprio aluno com nome, data e categoria. Permita enviar nas categorias permitidas, abrir ou baixar e remover somente quando a política autorizar. Informe os formatos e limites atuais (PDF, JPG e PNG, até 15 MB). Teste a seleção de Arquivos e Fotos no iPhone e explique como proceder quando o formato for recusado.
2. Separe a conclusão do upload da atualização visual da lista. Hoje, uma falha em `reload()` depois do envio entra no mesmo tratamento que remove o objeto e os metadados. Faça a atualização da lista poder ser repetida sem apagar o que já foi enviado. Trate falhas entre registro, objeto e exclusão sem deixar itens inacessíveis ou criar duplicatas em nova tentativa.
3. Abra imagens e PDFs por visualização ou link assinado curto solicitado sob demanda. Valide no Safari instalado e por aba, com opção de abrir ou salvar mediante novo toque caso a abertura automática falhe. Teste a renovação do link e evite guardar a URL assinada em cache, histórico do app ou logs.

**Aceite.** A envia PDF e foto, reabre ambos e remove um arquivo permitido. A personal vê os anexos autorizados. Cancelamento do seletor, arquivo recusado, queda de rede e falha de atualização deixam o estado coerente. B não consegue listar nem obter link direto dos arquivos de A. [Supabase Storage — buckets privados](https://supabase.com/docs/guides/storage/buckets/fundamentals)

### Faturas → `/student-invoices`

1. Reaproveite `finance-screens.tsx`, `invoices` e os eventos de cobrança existentes. Mostre lista e detalhe com descrição, valor em reais, vencimento, situação (aberta, vencida, paga ou cancelada) e datas relevantes. Recarregue ao voltar à tela ou após a ação de atualizar. Valide no Safari o diálogo de confirmação da baixa e do cancelamento pela personal.
2. Substitua a mensagem fixa de comprovante por um fluxo privado. Permita ao aluno anexar e consultar comprovante ligado à própria fatura e à personal autorizada consultar o anexo. Reaproveite o fluxo de Arquivos e acrescente vínculo com a fatura, validado no servidor, se o esquema ainda não o tiver. Preserve faturas antigas sem anexo. A personal continua responsável pela baixa manual. O aluno pode consultar ou anexar, e o envio por si só não altera situação nem valor.

**Aceite.** A personal emite uma cobrança para A, A consulta e anexa o comprovante e a personal registra a baixa. A vê a nova situação após atualizar. Teste também fatura vencida e cancelada. B não lê a fatura nem os anexos de A, e A não consegue registrar baixa ou mudar valores.

### Falar com a Sâmera → `/help`

1. Reaproveite `help-screen.tsx` e os contatos de `workspace_settings`, editáveis pela titular nas configurações da consultoria. Mostre WhatsApp e e-mail conforme cadastrados. O atalho deve abrir o WhatsApp por link HTTPS com texto genérico ou o e-mail pelo aplicativo disponível. Ofereça **Copiar contato** com número ou endereço também legível na tela.
2. Diferencie ausência de contato cadastrado, falha ao carregar e contato disponível só para aluno autenticado. Respeite `public_contact_enabled` entre visitantes. Teste abertura e retorno à PWA com contato autorizado de homologação, sem enviar mensagens durante o teste. Para liberar o canal em produção, cadastre o contato oficial fornecido pela consultoria.

**Aceite.** No iPhone, cada canal configurado abre o destino esperado, copiar funciona e voltar mantém a sessão. Quem está fora da conta só vê contato quando a publicação foi habilitada. A mensagem sugerida contém apenas o pedido genérico de atendimento.

## 3. Homologar e entregar

- Dê a cada tela estados claros de carregamento, vazio, erro e ação concluída. Impeça toques duplicados durante gravações. Para ações online, informe quando a conexão está indisponível e permita tentar outra vez. Valide toque, teclado, rolagem e navegação de volta no iPhone.
- Confirme RLS e Storage para aluno A, aluno B, equipe autorizada e visitante. Ao sair ou trocar de conta, descarte dados privados e rascunhos do Perfil. Revise `public/sw.js` para manter respostas privadas, arquivos assinados e URLs de callbacks com tokens fora do cache da PWA.
- Rode `npm run lint`, `npm run typecheck`, `npm test -- --ci` e `npm run build:web`. Rode pgTAP após mudanças de tabelas, RPCs ou políticas e cubra isolamento, vínculos entre fatura e arquivo e operações permitidas por perfil. Faça um teste autenticado pela URL de homologação, em Safari e pela tela de início. Simulação de tamanho de tela serve para triagem. O aceite no iPhone depende de aparelho físico.
- Atualize `MATRIZ_ACOES_PRIVADAS.md` e `PROGRESSO.md` com a URL, a revisão testada e o resultado de cada um dos cinco fluxos. Se faltarem aparelho, contas, envio de e-mail ou contato oficial, registre a evidência que falta e continue os demais passos. Marque cada fluxo como concluído após confirmar a ação e o dado persistido com a conta autorizada.
