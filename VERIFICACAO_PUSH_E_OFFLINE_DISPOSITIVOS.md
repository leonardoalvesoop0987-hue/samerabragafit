# Verificação de push e retomada offline

Data do registro: 16/12/2026. A entrega em dispositivos reais permanece pendente.

## Ambiente

Registrar modelo, versão do sistema, navegador, versão da PWA, ambiente e horário de cada teste. Usar contas de teste da treinadora e de duas alunas. Aplicar as migrations no ambiente autorizado antes de testar os eventos.

## iPhone

- [ ] Instalar a PWA na tela inicial, conceder permissão de avisos e conferir a inscrição do aparelho na conta da treinadora.
- [ ] Iniciar, pausar e retomar uma sessão. Conferir um único aviso de início, com aluno, ficha e horário.
- [ ] Desligar a rede durante a sessão, registrar séries, fechar e reabrir a PWA. Conferir a retomada e os dados locais.
- [ ] Finalizar sem comentário, restabelecer a rede e conferir o relatório, as séries e o aviso de finalização.
- [ ] Repetir com início e fim offline. Conferir os dois registros em ordem e apenas um push de finalização.
- [ ] Tocar no aviso e conferir a abertura do detalhe autenticado. Testar preferências desativadas e inscrição expirada.

## Android

- [ ] Instalar a PWA, conceder permissão e conferir a inscrição do aparelho na conta da treinadora.
- [ ] Iniciar, pausar e retomar uma sessão. Conferir um único aviso de início.
- [ ] Desligar a rede, registrar séries, encerrar a PWA e reabri-la. Conferir a retomada.
- [ ] Finalizar sem comentário, restabelecer a rede e conferir o relatório e o aviso de finalização.
- [ ] Repetir com início e fim offline. Conferir a deduplicação e a ausência de push de início nessa condição.
- [ ] Tocar no aviso e conferir o detalhe autenticado. Testar preferências desativadas e inscrição expirada.

## Registro de resultado

Anotar resultado, evidências, erros de despacho e tentativas de reenvio para cada aparelho. Conferir ainda o arquivamento da ficha durante uma sessão aberta e o isolamento entre as duas alunas.
