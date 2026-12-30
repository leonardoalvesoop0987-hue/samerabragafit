# Acesso da titular, cadastro e ficha inicial

## Conta da Sâmera

1. Um administrador autorizado confere no Supabase Auth o e-mail da conta já vinculada como titular da consultoria. Confirme a identidade e o canal privado com a Sâmera. Se o e-mail estiver incorreto, trate a alteração no usuário existente após essa verificação.
2. Se ela já definiu a senha, pode entrar em [Sâmera Braga Treinos](https://samera-braga-treinos.vercel.app/login). Caso o link anterior tenha vencido ou sido usado, emita um link de recuperação para o mesmo usuário.
3. A Sâmera abre o link recebido em privado, escolhe a senha e entra. Confira as telas Alunos e Montar treino após entrar.

Em uma máquina Windows autorizada, com as variáveis de servidor carregadas de um ambiente privado, o administrador pode executar

```powershell
node scripts/issue-owner-recovery.mjs
```

O script pede o ID do usuário, confere o vínculo de titular e exige confirmação de identidade antes de gerar o link. O link de uso único vai para a área de transferência do Windows. Envie pelo canal verificado e limpe a área de transferência. Não registre o link em arquivos, logs, capturas ou mensagens públicas. A chave `SUPABASE_SERVICE_ROLE_KEY` deve ficar somente no ambiente privado do administrador. A URL do projeto e `PWA_PUBLIC_URL` devem apontar para os ambientes corretos.

Se a titular perder a senha, repita a recuperação na conta existente. A redefinição preserva os fatores MFA existentes. A entrada na plataforma aceita a sessão por senha. Preserve o ID do usuário e o vínculo `owner_id` da consultoria.

## Convites e solicitações

- Na entrada pública, a aluna escolhe Criar conta de aluna. Ela pode abrir o convite individual ou enviar nome e e-mail para a fila da consultoria.
- Em Alunos, a consultoria aprova ou recusa a solicitação. A aprovação cria ou reaproveita o vínculo pendente. Copie o convite e envie-o pelo canal privado à pessoa identificada. A reemissão revoga o link anterior.
- O convite assistido confia na entrega privada ao destinatário identificado. A aluna escolhe a senha, ou entra na conta existente para aceitar o vínculo. Se o Auth já criou a conta e o aceite falhou, entre novamente e retome o convite.
- Uma resposta pública repetida mantém a mesma mensagem. O sistema limita a frequência e evita pedidos duplicados. Pedidos pendentes e recusados têm prazo de retenção. A fila respeita o workspace e a permissão de gestão e vínculo ativo.

## Entrega de e-mail

O envio por e-mail fica desativado por padrão. Para habilitar em um ambiente autorizado

1. Configure no Supabase Auth a confirmação de e-mail, o SMTP da organização, os modelos em português e os destinos de redirecionamento permitidos. Confira o domínio HTTPS e o callback `/auth/callback`. Para o app nativo, mantenha o esquema `samerabragatreinos://auth/callback` permitido na lista de redirecionamentos. Teste confirmação e recuperação com contas fictícias.
2. Para o botão de envio de convites, valide o domínio do remetente no Resend. Configure `RESEND_API_KEY`, `STUDENT_INVITE_FROM`, `PWA_PUBLIC_URL` e `STUDENT_INVITE_EMAIL_ENABLED=true` somente no servidor. Na versão web, configure `EXPO_PUBLIC_STUDENT_INVITE_EMAIL_ENABLED=true` e, após validar o SMTP do Auth, `EXPO_PUBLIC_AUTH_EMAIL_ENABLED=true`.
3. Configure `STUDENT_ACCESS_ALLOWED_ORIGINS` com as origens autorizadas e `STUDENT_ACCESS_RATE_LIMIT_SECRET` com um segredo próprio. Em instalações com várias consultorias, configure `STUDENT_ACCESS_WORKSPACE_ID`. Sem esse ID, o servidor exige exatamente uma consultoria.
4. Verifique a entrega, o endereço vinculado, a validade e o uso único. O convite enviado por e-mail exige confirmação da caixa postal. Mantenha tokens fora de logs e analytics e desative rastreamento de links de autenticação no provedor.

Referências [SMTP no Supabase](https://supabase.com/docs/guides/auth/auth-smtp), [senhas e recuperação](https://supabase.com/docs/guides/auth/passwords), [Auth Admin generateLink](https://supabase.com/docs/reference/javascript/auth-admin-generatelink) e [envio pelo Resend](https://resend.com/docs/api-reference/emails/send-email).

## Ficha inicial

A coleta começa desativada. A titular deve confirmar a finalidade, a base legal, o prazo de retenção e o aviso de privacidade antes de habilitá-la em Alunos. Esta versão atende adultas. A primeira gravação exige declaração de maioridade. Antes de atender menores, a consultoria precisa definir o procedimento adequado de verificação e participação do responsável.

A aluna pode pular a ficha e abrir o atalho em Perfil. Os campos são opcionais. Peso aceita até duas casas decimais, de 1 a 500 kg. Altura aceita de 50 a 260 cm, idade de 18 a 120 anos, frequência de 1 a 7 dias por semana e duração de 5 a 360 minutos. A consultoria deve confirmar esses limites antes da coleta real. A idade registra a data da informação. A ficha mantém apenas a versão atual e não calcula IMC.

Em Perfil, a aluna pode editar ou limpar a ficha com confirmação. Se duas sessões editarem a mesma versão, a tela pede recarga antes de salvar. A titular consulta a ficha em Alunos, no detalhe da aluna, com permissão de titular. A consulta exige vínculo ativo. Colaboradoras não recebem acesso à ficha nesta versão.

Evite inserir lesões, dor, gestação, diagnósticos, medicação ou fotos nos campos livres. Questões de saúde devem ser tratadas pelo canal privado definido pela consultoria. A política de privacidade e o procedimento de retenção e exclusão devem ser revisados pela responsável antes de habilitar a coleta.

## Verificação antes da publicação

- Aplique a migration incremental primeiro em ambiente autorizado de homologação. Execute os testes SQL e confirme os limites de acesso com contas fictícias.
- Rode `npm run typecheck`, `npm test` e `npm run lint`. O script `scripts/test-intake-postgres-local.sh` usa PostgreSQL local isolado com simulação de Auth para verificar as regras de banco.
- Confira convite assistido, confirmação por e-mail, recuperação e MFA com contas fictícias. Verifique a PWA instalada, o Safari no iPhone, o teclado e a retomada offline em aparelho real.
- A publicação, a aplicação em produção, a configuração do provedor e o envio do link da titular exigem acesso autorizado aos respectivos ambientes.

## Política de acesso vigente

A sessão por senha atende à entrada da consultoria. O MFA cadastrado é preservado e não é exigido para as ações de gestão nesta versão. O servidor verifica papel, permissão e workspace. A recuperação da titular preserva o usuário e o vínculo existentes. Valide o recebimento de links em homologação com destinos de teste.
