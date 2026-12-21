# Passo a passo para realizar o projeto IA API

Este documento transforma a ideia descrita no `readme.md` em um roteiro pratico de execucao. A proposta e construir uma API em Node.js/Express para NPCs inteligentes, usando Ollama como LLM local, Qdrant como banco vetorial e MongoDB para historico, metadados e controle de acesso.

---

## 1. Preparar o ambiente

Antes de iniciar o codigo, instale e valide as ferramentas principais:

- Node.js LTS
- npm
- Docker Desktop
- Ollama
- Git
- MongoDB Compass, opcional para visualizar os dados
- Postman ou Insomnia para testar a API

Depois, instale os modelos no Ollama:

```bash
ollama pull llama3.1:8b
ollama pull nomic-embed-text
```

Valide se o Ollama esta rodando:

```bash
ollama list
```

---

## 2. Criar a estrutura do projeto

Crie a estrutura base da API:

```txt
ia-api/
  src/
    routes/
    controllers/
    services/
    providers/
    middlewares/
    utils/
    config/
    models/
  uploads/
  processed/
  docker/
  scripts/
  docs/
```

Inicialize o projeto Node.js:

```bash
npm init -y
```

Instale as dependencias iniciais:

```bash
npm install express cors dotenv mongoose multer axios qdrant-js uuid
npm install -D nodemon
```

Configure os scripts no `package.json`:

```json
{
  "scripts": {
    "dev": "nodemon src/server.js",
    "start": "node src/server.js"
  }
}
```

---

## 3. Configurar variaveis de ambiente

Crie um arquivo `.env` na raiz do projeto:

```env
PORT=3000
MONGO_URI=mongodb://localhost:27017/ia-api
QDRANT_URL=http://localhost:6333
OLLAMA_URL=http://localhost:11434
LLM_MODEL=llama3.1:8b
EMBEDDING_MODEL=nomic-embed-text
JWT_SECRET=trocar_este_valor
```

Crie tambem um `.env.example` com as mesmas chaves, sem valores sensiveis.

---

## 4. Subir MongoDB e Qdrant

Crie um `docker-compose.yml` para executar os bancos:

```yaml
services:
  mongodb:
    image: mongo:7
    container_name: ia-api-mongodb
    ports:
      - "27017:27017"
    volumes:
      - mongo_data:/data/db

  qdrant:
    image: qdrant/qdrant:latest
    container_name: ia-api-qdrant
    ports:
      - "6333:6333"
    volumes:
      - qdrant_data:/qdrant/storage

volumes:
  mongo_data:
  qdrant_data:
```

Suba os servicos:

```bash
docker compose up -d
```

Valide:

```bash
docker ps
```

---

## 5. Criar o servidor Express

Crie o ponto de entrada da aplicacao:

```txt
src/server.js
src/app.js
```

Responsabilidades:

- carregar variaveis de ambiente;
- conectar no MongoDB;
- configurar middlewares globais;
- registrar rotas;
- iniciar o servidor HTTP.

Rotas iniciais recomendadas:

```txt
GET /health
POST /players
POST /auth/token
POST /chat
POST /documents/upload
GET /npcs
POST /npcs
```

---

## 6. Modelar os dados no MongoDB

Crie os modelos principais:

```txt
src/models/player.model.js
src/models/npc.model.js
src/models/document.model.js
src/models/conversation.model.js
src/models/accessToken.model.js
```

Campos sugeridos:

### Player

- name
- email
- status: `pending`, `approved`, `blocked`
- createdAt
- updatedAt

### NPC

- name
- description
- personality
- allowedDocuments
- createdAt
- updatedAt

### Document

- title
- originalName
- path
- processedPath
- allowedNpcIds
- status
- createdAt
- updatedAt

### Conversation

- playerId
- npcId
- messages
- createdAt
- updatedAt

### AccessToken

- playerId
- tokenHash
- scopes
- active
- createdAt
- updatedAt

---

## 7. Implementar autenticacao e controle de acesso

Fluxo esperado:

1. O jogador cria um cadastro em `POST /players`.
2. O cadastro fica com status `pending`.
3. O administrador aprova o jogador.
4. A API gera um token vinculado ao jogador.
5. O jogador usa esse token para acessar apenas as rotas permitidas.

Crie middlewares:

```txt
src/middlewares/auth.middleware.js
src/middlewares/scope.middleware.js
```

Esses middlewares devem:

- validar o token;
- identificar o player;
- verificar se o player esta aprovado;
- validar se o token tem permissao para a rota solicitada.

---

## 8. Integrar com Ollama

Crie:

```txt
src/services/ollama.service.js
```

Funcoes principais:

- `generateResponse(prompt)`
- `generateEmbedding(text)`

Endpoints do Ollama usados:

```txt
POST /api/generate
POST /api/embeddings
```

O servico deve usar:

- `llama3.1:8b` para gerar respostas;
- `nomic-embed-text` para gerar embeddings.

---

## 9. Integrar com Qdrant

Crie:

```txt
src/services/qdrant.service.js
```

Funcoes principais:

- criar collection;
- inserir vetores;
- buscar vetores similares;
- filtrar por documentos permitidos;
- filtrar por NPC.

Metadados importantes em cada ponto vetorial:

```json
{
  "documentId": "id_do_documento",
  "npcIds": ["npc_joao"],
  "chunkIndex": 1,
  "text": "trecho do documento"
}
```

Isso permite impedir que um NPC recupere informacoes que ele nao deveria conhecer.

---

## 10. Criar pipeline de documentos

Crie:

```txt
src/services/documentParser.service.js
src/services/chunk.service.js
src/services/documentIngestion.service.js
```

Fluxo:

1. Receber upload do documento.
2. Salvar em `uploads/`.
3. Converter o conteudo para texto ou Markdown.
4. Normalizar o texto.
5. Dividir em chunks com overlap.
6. Gerar embedding para cada chunk.
7. Salvar vetores no Qdrant.
8. Salvar metadados no MongoDB.

Comece com suporte a `.txt` e `.md`. Depois adicione PDF.

Configuracao inicial de chunking:

```txt
tamanho do chunk: 800 a 1200 caracteres
overlap: 150 a 250 caracteres
```

---

## 11. Implementar o RAG

Crie:

```txt
src/services/rag.service.js
```

Fluxo do RAG:

1. Receber mensagem do jogador.
2. Gerar embedding da pergunta.
3. Buscar chunks similares no Qdrant.
4. Aplicar filtros de NPC e documentos permitidos.
5. Combinar os melhores resultados.
6. Montar um contexto final para o prompt.

Resultado esperado do servico:

```json
{
  "context": "trechos relevantes recuperados",
  "sources": ["documento_1", "documento_2"]
}
```

---

## 12. Implementar memoria de conversa

Crie:

```txt
src/services/chatMemory.service.js
```

Funcoes principais:

- recuperar historico recente;
- salvar mensagem do jogador;
- salvar resposta do NPC;
- limitar quantidade de mensagens enviadas ao prompt.

Recomendacao inicial:

```txt
usar as ultimas 6 mensagens da conversa, mais memoria persistente por partida
```

---

## 13. Construir o prompt do NPC

Crie:

```txt
src/services/promptBuilder.service.js
```

O prompt deve conter:

- identidade do NPC;
- personalidade;
- regras de comportamento;
- historico recente;
- contexto recuperado via RAG;
- mensagem atual do jogador.

Regras importantes:

- o NPC nao deve revelar informacoes fora do contexto permitido;
- se nao souber algo, deve responder de forma coerente com sua personalidade;
- nao deve mencionar detalhes tecnicos como RAG, embeddings ou banco vetorial;
- deve manter tom narrativo adequado ao jogo investigativo.

---

## 14. Criar rota de conversa

Crie:

```txt
src/controllers/chat.controller.js
src/routes/chat.routes.js
```

Entrada esperada:

```json
{
  "playerId": "player_001",
  "agentId": "npc_joao",
  "message": "Voce viu alguem de chapeu marrom ontem?"
}
```

Fluxo da rota:

1. Validar token do jogador.
2. Buscar player e NPC.
3. Recuperar historico da conversa.
4. Executar RAG.
5. Montar prompt.
6. Enviar prompt para o Ollama.
7. Salvar pergunta e resposta no MongoDB.
8. Retornar resposta ao cliente.

Resposta esperada:

```json
{
  "sessionId": "2f14f253-8701-4c65-89ef-935eeb5df813",
  "npcId": "npc_joao",
  "message": "Eu vi sim... mas nao tenho certeza se era o mesmo homem que voce procura.",
  "sources": ["depoimento_joao.md"]
}
```

---

## 15. Criar rotas administrativas

Rotas recomendadas:

```txt
GET /admin/players
PATCH /admin/players/:id/approve
PATCH /admin/players/:id/block
POST /admin/players/:id/token
POST /admin/npcs
PATCH /admin/npcs/:id/documents
```

Essas rotas devem ser protegidas por token administrativo.

Objetivo:

- aprovar jogadores;
- bloquear acesso;
- gerar tokens;
- cadastrar NPCs;
- definir quais documentos cada NPC conhece.

---

## 16. Criar dados iniciais de teste

Crie scripts em:

```txt
scripts/seed.js
```

Dados iniciais sugeridos:

- um jogador aprovado;
- um jogador pendente;
- dois NPCs;
- dois documentos simples;
- permissoes diferentes por NPC.

Isso facilita testar se o controle de conhecimento funciona.

---

## 17. Testar o fluxo completo

Ordem recomendada de testes:

1. `GET /health`
2. Criar player.
3. Aprovar player.
4. Gerar token.
5. Criar NPC.
6. Fazer upload de documento.
7. Vincular documento ao NPC.
8. Enviar mensagem para `POST /chat`.
9. Conferir se a resposta usa apenas documentos permitidos.
10. Conferir se a conversa foi salva no MongoDB.

Teste tambem casos negativos:

- player pendente tentando conversar;
- token invalido;
- NPC sem acesso ao documento;
- pergunta sobre informacao que o NPC nao conhece;
- Ollama offline;
- Qdrant offline;
- MongoDB offline.

---

## 18. Integrar com Unity ou cliente do jogo

No cliente, envie requisicoes HTTP para a API.

Exemplo de chamada:

```json
{
  "playerId": "player_001",
  "agentId": "npc_joao",
  "message": "Onde voce estava ontem a noite?"
}
```

O cliente deve:

- enviar o token no header `Authorization`;
- exibir a resposta do NPC;
- tratar erros de autenticacao;
- controlar loading enquanto a resposta e gerada.

---

## 19. Melhorias apos o MVP

Depois que o fluxo principal estiver funcionando, evolua o projeto com:

- suporte a PDF;
- reranking dos resultados recuperados;
- busca hibrida com texto e vetor;
- sumarizacao de conversas longas;
- expansao da memoria de longo prazo (base implementada; ver ia-api/MEMORY.md);
- avaliacao automatica de coerencia;
- logs estruturados;
- testes automatizados;
- documentacao Swagger/OpenAPI;
- rate limit;
- protecao adicional contra prompt injection.

---

## 20. Ordem recomendada de implementacao

Para reduzir risco, implemente nesta ordem:

1. Servidor Express com rota `/health`.
2. Conexao com MongoDB.
3. Modelos de Player, NPC, Document e Conversation.
4. Integracao com Ollama para resposta simples.
5. Integracao com Ollama para embeddings.
6. Integracao com Qdrant.
7. Upload e processamento de documentos `.txt` e `.md`.
8. Chunking e indexacao vetorial.
9. Busca semantica filtrada por NPC.
10. Memoria de conversa.
11. Montagem de prompt.
12. Rota `/chat`.
13. Autenticacao por token.
14. Rotas administrativas.
15. Seeds e testes manuais.
16. Melhorias de seguranca e qualidade.

---

## Resultado esperado do MVP

Ao final do MVP, o sistema deve permitir que:

- um jogador aprovado envie mensagens para um NPC;
- a API recupere historico da conversa;
- a API busque documentos permitidos para aquele NPC;
- o Ollama gere uma resposta contextualizada;
- a conversa seja persistida no MongoDB;
- NPCs diferentes tenham conhecimentos diferentes;
- o cliente do jogo consuma a API via HTTP.


Implementacao atual de memoria e contrato por partida: [MEMORY.md](ia-api/MEMORY.md).
