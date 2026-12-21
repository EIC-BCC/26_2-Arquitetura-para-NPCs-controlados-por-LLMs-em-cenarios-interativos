import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import connectDB from './config/database.js';
import playerRoutes from './routes/player.routes.js';
import adminRoutes from './routes/admin.routes.js';
import npcRoutes from './routes/npc.routes.js';
import documentRoutes from './routes/document.routes.js';
import chatRoutes from './routes/chat.routes.js';

const app = express();

// Conectar ao MongoDB
export const databaseReady = connectDB();

// Middlewares globais
app.use(cors());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Rota de saúde
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    uptime: process.uptime()
  });
});

// Registrar rotas
app.use('/players', playerRoutes);
app.use('/admin', adminRoutes);
app.use('/npcs', npcRoutes);
app.use('/documents', documentRoutes);
app.use('/chat', chatRoutes);

// Tratamento de erros global
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.status || 500).json({
    error: err.message || 'Erro interno do servidor',
    timestamp: new Date().toISOString()
  });
});

// Rota 404
app.use((req, res) => {
  res.status(404).json({
    error: 'Rota não encontrada',
    path: req.path
  });
});

export default app;
