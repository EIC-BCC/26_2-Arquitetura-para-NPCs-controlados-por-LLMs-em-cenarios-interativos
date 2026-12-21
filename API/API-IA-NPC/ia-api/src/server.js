import app, { databaseReady } from './app.js';
import Conversation from './models/conversation.model.js';
import worker from './services/memoryWorker.service.js';

await databaseReady;
await Conversation.init();
worker.start();

const PORT = process.env.PORT || 3000;
const HOST = process.env.HOST || '0.0.0.0';

app.listen(PORT, HOST, () => {
  console.log(`🚀 Servidor rodando na porta ${PORT}`);
  console.log(`📍 http://localhost:${PORT}`);
  console.log(`🏥 Health: http://localhost:${PORT}/health`);
});
