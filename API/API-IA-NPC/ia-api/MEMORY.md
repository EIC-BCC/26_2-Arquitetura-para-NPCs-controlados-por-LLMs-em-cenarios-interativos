# Memória conversacional híbrida

## Contrato e integração com Unity

Cada conversa é identificada por `sessionId + playerId + npcId`. O jogador vem do token; o jogo gera um UUID novo no início de cada partida (`Guid.NewGuid().ToString()`) e o mantém ao retomar essa partida. Nunca reutilizar o ID para uma nova partida.

```http
POST /chat
Authorization: Bearer TOKEN
Content-Type: application/json

{"sessionId":"2f14f253-8701-4c65-89ef-935eeb5df813","npcId":"ID_DO_NPC","message":"Você lembra da chave?"}
```

Histórico, estatísticas e limpeza exigem `?sessionId=UUID`. Ausência ou UUID inválido retorna 400. O formato da resposta de chat permanece igual; `sources` continua contendo somente documentos.

No Unity, desabilitar o botão de envio enquanto uma resposta está pendente e reabilitá-lo em sucesso/falha. `409/CONVERSATION_BUSY` pede que o cliente aguarde; `409/CONVERSATION_CHANGED` pede recarregar a conversa, pois houve limpeza, perda de reserva ou timeout. Não reenviar automaticamente após erro de rede: a API não oferece idempotência de requisições HTTP, e uma resposta pode ter sido persistida antes da perda da conexão. Consultar o histórico antes de repetir.

## Fluxo e persistência

MongoDB guarda mensagens originais, sequência, resumo, registros persistentes, cursor e uma saída pendente (`outbox`) de episódios. Registros têm autoria, tipo, evidências, estado e vínculo de correção. Omissão pelo modelo não remove pendências. A aplicação valida referências e transições; a correção semântica da evidência ainda depende do modelo e deve ser avaliada.

A cada seis mensagens, um processador assíncrono atualiza resumo/registros/cursor/outbox em uma única operação condicionada à reserva e versão. O cursor só avança depois de validar a extração. Episódios são materializados no MongoDB com IDs determinísticos e depois indexados no Qdrant (`npc_memories`). Falhas deixam tarefas retomáveis; não é necessário Redis nem replica set para transações.

A API inicia o processador depois de conectar ao MongoDB e inicializar o índice único parcial. Registros legados sem `sessionId` são preservados e ignorados pelo chat novo. O processo mantém uma geração de memória por vez, com reserva por conversa para permitir múltiplas instâncias sem commits duplicados. O serviço de indexação usa upsert por ID; trabalho repetido pode consumir embeddings adicionais, mas não duplica episódios.

A geração usa seis mensagens recentes, resumo, até dez registros ativos e até três episódios. Registros excedentes permanecem armazenados. A busca semântica filtra partida, jogador, NPC e versão, e confirma os resultados no MongoDB. Episódios inteiramente cobertos pela janela recente são omitidos.

A busca temporal consulta mensagens originais para primeira/última pergunta, registros para última promessa e mensagens/episódios para datas. Usa calendário real no timezone configurado, não o calendário fictício do jogo. Períodos extensos têm recorte de doze mensagens e até três episódios, explicitamente marcado como parcial.

## Consistência e operação

Reservas distintas protegem chat e processamento de memória. São renovadas a cada quinze segundos, expiram após sessenta segundos e identificam o proprietário. Toda atualização crítica verifica proprietário, prazo e versão. O timeout total é de 180 segundos. Uma operação antiga não pode salvar depois de perder a reserva.

Limpar incrementa a versão atomicamente e esvazia histórico, resumo, registros e outbox, invalidando reservas. Exclusões vetoriais são retomadas. A versão atual vem do MongoDB; nenhum vetor antigo pode ser usado. Uma revisão de limpeza evita apagar sinais de trabalho tardio, e conversas já reiniciadas são verificadas periodicamente para recolher vetores órfãos de operações interrompidas.

`GET /chat/:npcId/stats?sessionId=...` expõe estado, cursor, última atualização, versão, registros, episódios, outbox e pendências de indexação. Consulte também logs do processador. Falhas usam espera progressiva de até cinco minutos. Reiniciar a API retoma pendências.

Para reconstruir o índice, marcar episódios vigentes como `indexed:false` e remover `retryAt`; o processador recria os pontos. Essa operação deve ser limitada às conversas pretendidas. Trocar o modelo de embeddings por um com dimensão diferente exige reconstrução da coleção; não misturar modelos no mesmo índice.

Limitações: o histórico e registros ainda ficam no documento de conversa, sujeitos ao limite de 16 MiB do MongoDB. Para sessões muito extensas será necessário separar mensagens/registros em coleções. Memória é eventualmente consistente: um chat imediatamente seguinte pode ocorrer antes da atualização. Limites de caracteres não equivalem a orçamento exato de tokens. O LLM pode omitir detalhes ou interpretar evidências incorretamente; armazenamento e filtros não garantem fidelidade semântica.

## Testes e experimento

```powershell
npm test
npm run test:memory:integration
npm run benchmark:memory -- --smoke
npm run benchmark:memory
```

Testes de integração usam MongoDB real em banco temporário exclusivo e simulam falhas externas. O banco de teste é removido ao final. O benchmark usa MongoDB, Qdrant e Ollama reais, cria banco exclusivo, apaga apenas vetores próprios e exporta JSON/CSV em `test-results/memory`. Em falha de limpeza, o relatório registra IDs a remover. Não alterar a coleção inteira para limpar um experimento.

Modos: A = seis mensagens; B = janela + resumo + registros; C = B + episódios e busca temporal. O experimento completo usa três repetições e limites de extração 1, 3 e 5. `--smoke` usa uma repetição e limite 3. Variáveis `MEMORY_BENCHMARK_REPEATS` e `MEMORY_BENCHMARK_LIMITS` permitem selecionar a matriz.

Todos os modos recebem o mesmo histórico roteirizado e snapshot documental autorizado. O estado preparado é copiado para partidas distintas; perguntas de avaliação não são salvas. Isso mede memória com conhecimento documental controlado, **não** o desempenho de recuperação do RAG documental (avaliado pelos benchmarks existentes). C versus B mede recuperação semântica e temporal juntas.

O JSON inclui contexto, evidências, resumo, registros, chamadas, latência e tokens reportados pelo provedor. Valores indisponíveis ficam nulos. Preparação e indexação são contabilizadas separadamente. Checagem de palavras é apenas um indicador, não a taxa de acerto científica. Revisores devem preencher os campos humanos e verificar autoria, correções, promessas, vazamento e cobertura parcial. Não usar os resultados como avaliação de participantes ou evidência estatística sem completar o protocolo de revisão.

## Validação realizada em 27/10/2026

- 44 testes aprovados, incluindo MongoDB e Qdrant reais, contrato HTTP, renovação e perda de reservas, limpeza concorrente e retomada de tarefas.
- [Matriz completa A/B/C](test-results/memory/benchmark-90c0c41d-c76a-4c02-b832-8401528c9b61.md): 243 respostas, três repetições e limites 1, 3 e 5. Sem erros finais de execução ou vazamento dos marcadores de isolamento. Saídas inválidas da extração foram rejeitadas e repetidas; consultas malformadas usaram fallback.
- JSON e CSV ao lado do relatório preservam evidências e campos para revisão humana. Os indicadores automáticos não substituem essa revisão nem constituem avaliação com participantes.
- Limpeza verificada: nenhum banco temporário do benchmark e nenhum ponto de teste remanescente em npc_memories.
