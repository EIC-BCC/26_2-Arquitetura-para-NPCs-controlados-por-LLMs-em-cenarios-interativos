# IA API — NPCs com LLM e RAG

API HTTP para criar NPCs conversacionais, associar documentos ao conhecimento de cada personagem e manter conversas contextualizadas por jogador. O serviço combina uma aplicação Node.js/Express com MongoDB, Qdrant e Ollama.

O código da aplicação está em [`ia-api/src`](ia-api/src) e o contrato HTTP completo está em [`ia-api/openapi.yaml`](ia-api/openapi.yaml).

## O que a API implementa

- cadastro, consulta, atualização e remoção de jogadores;
- aprovação e bloqueio de jogadores por administradores;
- emissão e revogação de tokens de acesso;
- CRUD de NPCs e associação bidirecional entre NPCs e documentos;
- upload e processamento assíncrono de arquivos `.txt` e `.md`;
- indexação vetorial dos documentos no Qdrant;
- enriquecimento contextual de documentos e chunks com labels geradas por IA;
- recuperação híbrida com query analyzer e reranking, limitada ao conhecimento do NPC;
- geração de respostas pelo Ollama;
- histórico persistente e estatísticas de conversa por partida, jogador e NPC, com resumo, registros persistentes e episodios recuperaveis.

## Arquitetura

```text
Cliente HTTP
    |
    v
Express API (:3000)
    |-- MongoDB: jogadores, tokens, NPCs, documentos e conversas
    |-- Qdrant: chunks e embeddings dos documentos
    `-- Ollama: embeddings e geração das respostas
```

No upload, cada chunk recebe um contexto curto e labels que o situam no documento e na perspectiva de cada NPC. Esse texto contextualizado alimenta tanto o embedding quanto o BM25. Em cada mensagem, uma IA transforma a pergunta em consulta autônoma, a API combina busca vetorial e lexical por RRF e uma segunda etapa reranqueia os candidatos. Somente os `top K` chunks entram no prompt do NPC.

Os serviços internos não são iniciados pelo processo Node.js. O Compose do projeto fornece MongoDB, Qdrant e Ollama; a API acessa cada serviço pelas URLs configuradas no ambiente.

## Tecnologias

- Node.js com ES modules;
- Express 5;
- MongoDB e Mongoose;
- Qdrant;
- Ollama;
- Multer para uploads;
- Axios para as integrações HTTP.

## Requisitos

- Node.js e npm;
- Docker com Docker Compose, ou instâncias acessíveis de MongoDB e Qdrant;
- Ollama acessível com os modelos de geração e embedding configurados.

## Configuração

Entre no diretório da aplicação e instale as dependências:

```bash
cd ia-api
npm install
```

Crie o arquivo de ambiente a partir do exemplo:

```bash
cp .env.example .env
```

No PowerShell, use:

```powershell
Copy-Item .env.example .env
```

Preencha as variáveis de `.env`:

| Variável | Finalidade | Valor local usual |
| --- | --- | --- |
| `PORT` | Porta HTTP da API | `3000` |
| `MONGO_URI` | Conexão do MongoDB | `mongodb://localhost:27017/ia-api` |
| `QDRANT_URL` | URL do Qdrant | `http://localhost:6333` |
| `OLLAMA_URL` | URL do Ollama | `http://localhost:11434` |
| `LLM_MODEL` | Modelo usado para gerar respostas | `gpt-oss:120b-cloud` |
| `EMBEDDING_MODEL` | Modelo de embeddings | `nomic-embed-text` |
| `CONTEXTUALIZATION_MODEL` | Labels, resumos e contextos na ingestão | `qwen3:4b` |
| `QUERY_ANALYZER_MODEL` | Análise JSON de cada pergunta durante o chat | `gpt-oss:120b-cloud` |
| `RERANKER_MODEL` | Reranking JSON dos candidatos RRF durante o chat | `gpt-oss:120b-cloud` |
| `QUERY_ANALYZER_MAX_TOKENS` | Teto da saída JSON do analyzer | `512` |
| `RERANKER_MAX_TOKENS` | Teto da saída JSON do reranker | `2048` |
| `OLLAMA_STRUCTURED_MAX_TOKENS` | Teto de saída das tarefas JSON estruturadas | `2048` |
| `OLLAMA_STRUCTURED_TIMEOUT_MS` | Timeout por chamada estruturada do Ollama | `300000` |
| `OLLAMA_RESPONSE_MAX_TOKENS` | Teto da resposta final do NPC | `512` |
| `MAX_CONTEXTUAL_FILE_SIZE_BYTES` | Limite do upload contextual | `1048576` |
| `CONTEXTUAL_DIRECT_CHAR_LIMIT` | Limite para usar o documento inteiro no prompt de contexto | `60000` |
| `CONTEXTUAL_BATCH_SIZE` | Chunks contextualizados por chamada | `5` |
| `CONTEXTUAL_CONCURRENCY` | Chamadas simultâneas durante ingestão | `2` |
| `CONTEXTUAL_MAX_RETRIES` | Tentativas por geração de enriquecimento | `3` |
| `RAG_TOP_K` | Quantidade final de chunks adicionados ao prompt | `5` |
| `RAG_RERANK_CANDIDATES` | Candidatos enviados ao reranker | `20` |
| `RAG_AI_MAX_RETRIES` | Tentativas do analyzer e reranker | `2` |
| `RAG_VECTOR_CANDIDATE_MULTIPLIER` | Multiplicador de candidatos da busca vetorial antes da fusão | `4` |
| `RAG_LEXICAL_SCAN_LIMIT` | Máximo de chunks avaliados pelo BM25 em cada consulta | `1000` |
| `RAG_VECTOR_WEIGHT` | Peso do ranking vetorial na fusão RRF | `0.6` |
| `RAG_LEXICAL_WEIGHT` | Peso do ranking lexical na fusão RRF | `0.4` |
| `JWT_SECRET` | Mantida no exemplo de ambiente, mas não é usada pela autenticação atual | — |

Embora exista uma variável chamada `JWT_SECRET`, a implementação atual não usa JWT. Os tokens são UUIDs opacos; apenas o hash SHA-256 é armazenado no MongoDB.

## Infraestrutura local

Inicie MongoDB, Qdrant e Ollama:

```bash
cd ia-api
docker compose -f docker/docker-compose.yml up -d
```

O Compose publica MongoDB na porta `27017`, Qdrant na porta `6333` e Ollama na porta `11434`.

Baixe no container os modelos executados localmente:

```bash
docker exec ia-api-ollama ollama pull nomic-embed-text
docker exec ia-api-ollama ollama pull qwen3:4b
```

Para usar `gpt-oss:120b-cloud`, autentique o Ollama do container e disponibilize o modelo:

```bash
docker exec -it ia-api-ollama ollama signin
docker exec ia-api-ollama ollama pull gpt-oss:120b-cloud
```

No fluxo padrão, a ingestão usa `qwen3:4b` local, os embeddings usam
`nomic-embed-text` local e as três etapas síncronas do chat — analyzer, reranker e
resposta do NPC — usam `gpt-oss:120b-cloud`. Isso representa três chamadas cloud
sequenciais por mensagem.

O Ollama Cloud não oferece JSON Schema nativo. Por isso, analyzer e reranker recebem
o schema no prompt, usam reasoning `low`, validam o JSON retornado e mantêm os
fallbacks para consulta original e ranking RRF. A contextualização local continua
usando Structured Outputs nativos do Ollama.

## Execução

Modo de desenvolvimento, com reinicialização automática:

```bash
cd ia-api
npm run dev
```

Modo normal:

```bash
cd ia-api
npm start
```

A API usa `http://localhost:3000` quando `PORT=3000`. Verifique a inicialização com:

```bash
curl http://localhost:3000/health
```

## Dados de demonstração

Com MongoDB, Qdrant e Ollama disponíveis, execute:

```bash
cd ia-api
npm run seed
```

O seed recria os dados de jogadores, NPCs, documentos e tokens, recria a coleção `documents` no Qdrant e indexa os arquivos de `fixtures/documents`. Essa operação apaga os registros anteriores dessas coleções. Ao terminar, o comando imprime um token administrativo e um token de jogador para testes.

## Autenticação e autorização

Envie o token no cabeçalho HTTP:

```http
Authorization: Bearer <token>
```

O middleware calcula o hash do valor recebido, procura um token ativo e valida se o jogador relacionado está aprovado. Jogadores pendentes ou bloqueados recebem `403`.

Há dois níveis usados pelas rotas:

- **autenticado:** qualquer token ativo pertencente a um jogador aprovado;
- **administrador:** token autenticado cujo array `scopes` contém `admin`.

O escopo `chat` é emitido por padrão, mas as rotas de chat atualmente exigem apenas autenticação; o middleware de escopos não está ligado a elas.

## Endpoints

### Saúde

| Método | Caminho | Acesso | Descrição |
| --- | --- | --- | --- |
| `GET` | `/health` | Público | Estado, horário e uptime do processo |

### Jogadores

| Método | Caminho | Acesso | Descrição |
| --- | --- | --- | --- |
| `POST` | `/players` | Público | Cadastra um jogador com status `pending` |
| `GET` | `/players` | Público no MVP | Lista jogadores |
| `GET` | `/players/{id}` | Público no MVP | Consulta um jogador |
| `PATCH` | `/players/{id}` | Autenticado | Atualiza nome e/ou e-mail |
| `DELETE` | `/players/{id}` | Autenticado | Remove um jogador |

### Administração

Todas as rotas abaixo exigem autenticação e escopo `admin`.

| Método | Caminho | Descrição |
| --- | --- | --- |
| `GET` | `/admin/players` | Lista jogadores, opcionalmente filtrados por status |
| `PATCH` | `/admin/players/{id}/approve` | Aprova um jogador |
| `PATCH` | `/admin/players/{id}/block` | Bloqueia um jogador |
| `POST` | `/admin/players/{id}/token` | Revoga tokens anteriores e gera um novo token |
| `GET` | `/admin/players/{id}/tokens` | Lista metadados dos tokens do jogador |
| `DELETE` | `/admin/tokens/{id}` | Revoga um token |

### NPCs

| Método | Caminho | Acesso | Descrição |
| --- | --- | --- | --- |
| `GET` | `/npcs` | Público no MVP | Lista NPCs |
| `GET` | `/npcs/{id}` | Público no MVP | Consulta um NPC |
| `POST` | `/npcs` | Administrador | Cria um NPC e aceita `knowledgeDocuments` completos |
| `PATCH` | `/npcs/{id}` | Administrador | Atualiza dados narrativos |
| `PATCH` | `/npcs/{id}/documents` | Administrador | Substitui vínculos com metadados narrativos |
| `DELETE` | `/npcs/{id}` | Administrador | Remove o NPC e suas associações |

### Documentos

| Método | Caminho | Acesso | Descrição |
| --- | --- | --- | --- |
| `GET` | `/documents` | Público no MVP | Lista documentos, com filtro opcional por status |
| `GET` | `/documents/{id}` | Público no MVP | Consulta um documento |
| `GET` | `/documents/{id}/status` | Público | Consulta o processamento |
| `POST` | `/documents/upload` | Administrador | Envia e agenda a ingestão de um arquivo |
| `PATCH` | `/documents/{id}` | Administrador | Atualiza metadados/bindings e agenda reprocessamento |
| `POST` | `/documents/{id}/reprocess` | Administrador | Agenda novamente o enriquecimento contextual |
| `GET` | `/documents/{id}/enrichment` | Administrador | Audita labels e chunks por cursor |
| `DELETE` | `/documents/{id}` | Administrador | Remove metadados, vetores e arquivo de upload |

O upload usa `multipart/form-data`, aceita `.txt` e `.md` com até 1 MiB e exige `title`, `documentType`, `eventId`, `knowledgeBindings` e `file`. `tags` é opcional. `npcIds` não é mais aceito.

Exemplo de `knowledgeBindings`:

```json
[
  {
    "npcId": "64b7f4d2e2b7f70a12345678",
    "sourceType": "observed",
    "knowledgeDate": "2024-03-15T22:30:00.000Z",
    "visibility": "restricted"
  }
]
```

`sourceNpcId` é obrigatório quando `sourceType` for `told_by`. Um documento não pode ficar sem ao menos um binding.

### Chat

Todas as rotas de chat exigem autenticação.

| Método | Caminho | Descrição |
| --- | --- | --- |
| `POST` | `/chat` | Envia `{ "sessionId": "UUID", "npcId": "...", "message": "..." }` |
| `GET` | `/chat/{npcId}/history?sessionId=UUID` | Retorna até 100 mensagens recentes |
| `DELETE` | `/chat/{npcId}/history?sessionId=UUID` | Limpa a conversa do jogador autenticado |
| `GET` | `/chat/{npcId}/stats?sessionId=UUID` | Retorna estatísticas da conversa |

Consulte [`ia-api/openapi.yaml`](ia-api/openapi.yaml) para schemas, parâmetros, exemplos e todas as respostas documentadas.

### Recuperação híbrida do RAG

Para cada pergunta, a recuperação usa exclusivamente pontos associados ao NPC, a documentos processados e com visibilidade diferente de `secret`:

1. o histórico e a mensagem são transformados em consulta autônoma e labels;
2. a consulta enriquecida alimenta similaridade vetorial e BM25;
3. os rankings são combinados por RRF;
4. os melhores candidatos são reranqueados pelo modelo auxiliar;
5. apenas os `RAG_TOP_K` primeiros chunks formam o contexto do prompt.

Falhas do analyzer usam a pergunta original; falhas do reranker mantêm a ordem RRF; falhas do BM25 mantêm os candidatos vetoriais. Conhecimento `secret` é filtrado antes do prompt, `restricted` recebe instruções de revelação cautelosa e `public` pode ser usado normalmente.

## Processamento de documentos

1. O upload é salvo em `ia-api/uploads` e registrado no MongoDB como `pending`.
2. O texto é normalizado e dividido em chunks de 1.000 caracteres com overlap de 200.
3. Para documentos longos é criado um resumo hierárquico.
4. A IA extrai resumo e labels globais: entidades, locais, objetos, eventos, tópicos, palavras-chave e referências temporais.
5. Cada lote de chunks é contextualizado separadamente para cada NPC vinculado.
6. `contexto + metadados + labels + trecho` gera o embedding de 768 dimensões e o texto do BM25.
7. Um ponto por `chunk × NPC` é gravado no Qdrant em lotes.
8. O documento termina como `processed`; após três falhas de enriquecimento termina como `error`.

O endpoint de status expõe estágio, progresso, tentativas e mensagem de erro. Alterar dados indexáveis ou vínculos dispara reprocessamento assíncrono.

## Estrutura relevante

```text
.
|-- readme.md
|-- passo-a-passo-operacao.md
`-- ia-api/
    |-- docker/docker-compose.yml
    |-- fixtures/documents/
    |-- scripts/seed.js
    |-- openapi.yaml
    |-- src/
    |   |-- config/
    |   |-- controllers/
    |   |-- middlewares/
    |   |-- models/
    |   |-- routes/
    |   |-- services/
    |   |-- app.js
    |   `-- server.js
    `-- uploads/
```

## Limitações atuais

- as listagens de jogadores, NPCs e documentos são públicas para facilitar o MVP;
- os tokens não expiram automaticamente;
- emitir um token novo desativa todos os tokens anteriores do jogador;
- as rotas autenticadas de atualização e remoção de jogadores não aplicam, no controller atual, uma verificação adicional de titularidade;
- o serviço não expõe uma interface Swagger UI; o arquivo OpenAPI pode ser importado em ferramentas compatíveis.

## Licença

O pacote `ia-api` está configurado com licença ISC.

## Memoria conversacional hibrida

Veja [arquitetura, operacao, Unity e avaliacao](ia-api/MEMORY.md). O chat exige um UUID de partida, gerado pelo jogo. A limpeza invalida historico, resumo, registros e episodios daquela partida/jogador/NPC.
