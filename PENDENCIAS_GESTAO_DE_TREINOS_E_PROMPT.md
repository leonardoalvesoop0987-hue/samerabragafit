# Pendências da gestão de treinos

Revisão local de 30/12/2026. O código já contém edição da mesma ficha, publicação versionada, agenda, observações, histórico e seleção de mídia. O banco valida a janela da versão para sessões concluídas após arquivamento.

## Revisão atual

- O início grava o rascunho antes da RPC e reutiliza o ID e horário após falha de rede. A migration incremental permite à consultoria encerrar um início abandonado com permissão de gestão.
- A fila tenta enviar ao abrir ou retomar Treinos e após reconexão. Conflitos preservam as cópias para revisão. A conclusão em fila permite iniciar outro treino.
- Falta validar a revisão candidata em homologação com titular, colaboradora e duas alunas fictícias. Confirmar avisos, deduplicação, versão da ficha e histórico.
- Inscrição e entrega de push, atualização da PWA e retomada offline em iPhone e Android físicos permanecem pendentes.

Consulte [PLANO_GESTAO_DE_TREINOS_SAMERA.md](PLANO_GESTAO_DE_TREINOS_SAMERA.md) para os requisitos e [VERIFICACAO_PUSH_E_OFFLINE_DISPOSITIVOS.md](VERIFICACAO_PUSH_E_OFFLINE_DISPOSITIVOS.md) para o roteiro de dispositivos.
