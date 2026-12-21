import 'dotenv/config';
import mongoose from 'mongoose';
import Player from '../src/models/player.model.js';
import Npc from '../src/models/npc.model.js';
import Document from '../src/models/document.model.js';
import AccessToken from '../src/models/accessToken.model.js';
import documentIngestionService from '../src/services/documentIngestion.service.js';
import qdrantService from '../src/services/qdrant.service.js';
import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import fs from 'fs';
import path from 'path';

const MONGO_URI = process.env.MONGO_URI || 'mongodb://localhost:27017/ia-api';

async function seedDatabase() {
  try {
    // Conectar ao MongoDB
    await mongoose.connect(MONGO_URI);

    console.log('✅ Conectado ao MongoDB');

    // Limpar dados anteriores
    await Player.deleteMany({});
    await Npc.deleteMany({});
    await Document.deleteMany({});
    await AccessToken.deleteMany({});
    console.log('🧹 Dados anteriores removidos');

    await qdrantService.deleteCollection('documents');
    await qdrantService.createCollection('documents');
    console.log('🧹 Collection documents recriada no Qdrant');

    // 1. Criar players
    const admin = new Player({
      name: 'Administrador Sistema',
      email: 'admin@test.com',
      status: 'approved'
    });
    await admin.save();
    console.log('✅ Admin criado: Administrador Sistema');

    const player1 = new Player({
      name: 'João da Silva',
      email: 'joao@test.com',
      status: 'approved'
    });
    await player1.save();
    console.log('✅ Player 1 criado: João da Silva (aprovado)');

    const player2 = new Player({
      name: 'Maria dos Santos',
      email: 'maria@test.com',
      status: 'pending'
    });
    await player2.save();
    console.log('✅ Player 2 criado: Maria dos Santos (pendente)');

    // 2. Gerar tokens
    // Token admin
    const adminTokenStr = uuidv4();
    const adminTokenHash = crypto.createHash('sha256').update(adminTokenStr).digest('hex');

    const adminAccessToken = new AccessToken({
      playerId: admin._id,
      tokenHash: adminTokenHash,
      scopes: ['admin', 'chat'],
      active: true
    });
    await adminAccessToken.save();
    console.log('✅ Token ADMIN gerado');

    // Token para player comum
    const playerTokenStr = uuidv4();
    const playerTokenHash = crypto.createHash('sha256').update(playerTokenStr).digest('hex');

    const playerAccessToken = new AccessToken({
      playerId: player1._id,
      tokenHash: playerTokenHash,
      scopes: ['chat'],
      active: true
    });
    await playerAccessToken.save();
    console.log('✅ Token PLAYER gerado');

    // 3. Criar NPCs
    const npc1 = new Npc({
      name: 'João Investigador',
      description: 'Um investigador experiente que trabalha na polícia há 20 anos',
      personality: 'Sério, cauteloso e observador. Fala de forma direta mas educada.',
      allowedDocuments: []
    });
    await npc1.save();
    console.log('✅ NPC 1 criado: João Investigador');

    const npc2 = new Npc({
      name: 'Dona Maria',
      description: 'Uma vizinha idosa que testemunhou parte do ocorrido',
      personality: 'Faladora, um pouco ansiosa mas bem-intencionada. Gosta de detalhes.',
      allowedDocuments: []
    });
    await npc2.save();
    console.log('✅ NPC 2 criado: Dona Maria');

    // 4. Criar documentos com metadados narrativos obrigatórios
    const doc1 = new Document({
      title: 'Depoimento de Testemunha',
      originalName: 'testemunha.md',
      path: 'fixtures/documents/testemunha.md',
      documentType: 'testimony',
      eventId: 'case_2024_003847',
      tags: ['roubo', 'testemunha'],
      knowledgeBindings: [
        {
          npcId: npc1._id,
          sourceType: 'read',
          knowledgeDate: new Date('2024-03-16T12:00:00.000Z'),
          visibility: 'restricted'
        },
        {
          npcId: npc2._id,
          sourceType: 'heard',
          knowledgeDate: new Date('2024-03-16T12:00:00.000Z'),
          visibility: 'public'
        }
      ],
      allowedNpcIds: [npc1._id, npc2._id],
      status: 'pending',
      fileSize: 1024,
      mimeType: 'text/plain'
    });
    await doc1.save();
    console.log('✅ Documento 1 criado: Depoimento de Testemunha');

    const doc2 = new Document({
      title: 'Relatório de Crime',
      originalName: 'relatorio_policial.txt',
      path: 'fixtures/documents/relatorio_policial.txt',
      documentType: 'document',
      eventId: 'case_2024_003847',
      tags: ['roubo', 'investigação policial'],
      knowledgeBindings: [
        {
          npcId: npc1._id,
          sourceType: 'official_record',
          knowledgeDate: new Date('2024-03-16T12:00:00.000Z'),
          visibility: 'restricted'
        }
      ],
      allowedNpcIds: [npc1._id],
      status: 'pending',
      fileSize: 2048,
      mimeType: 'text/plain'
    });
    await doc2.save();
    console.log('✅ Documento 2 criado: Relatório de Crime');

    // 5. Atualizar a visão derivada de documentos nos NPCs
    npc1.allowedDocuments = [doc1._id, doc2._id];
    npc2.allowedDocuments = [doc1._id];
    await Promise.all([npc1.save(), npc2.save()]);
    console.log('✅ Vínculos de conhecimento atualizados');

    // 6. Garantir indexação vetorial para o RAG
    const doc1Path = path.resolve(doc1.path);
    const doc2Path = path.resolve(doc2.path);

    if (!fs.existsSync(doc1Path)) {
      throw new Error(`Arquivo não encontrado para ingestão: ${doc1.path}`);
    }

    if (!fs.existsSync(doc2Path)) {
      throw new Error(`Arquivo não encontrado para ingestão: ${doc2.path}`);
    }

    await documentIngestionService.ingestDocument(
      doc1._id.toString()
    );

    await documentIngestionService.ingestDocument(
      doc2._id.toString()
    );

    console.log('✅ Documentos indexados no Qdrant');

    console.log('\n📊 Resumo da Seed:');
    console.log(`   - 1 Admin criado`);
    console.log(`   - 2 Players criados`);
    console.log(`   - 1 Token Admin gerado`);
    console.log(`   - 1 Token Player gerado`);
    console.log(`   - 2 Documentos criados`);
    console.log(`   - 2 NPCs criados`);
    console.log(`   - 2 Documentos indexados no Qdrant`);
    console.log('\n🔐 Credenciais de Teste:');
    console.log('\n👮 ADMIN:');
    console.log(`   Email: admin@test.com`);
    console.log(`   Token (ADMIN_TOKEN):`);
    console.log(`   ${adminTokenStr}`);
    console.log('\n👤 JOGADOR COMUM:');
    console.log(`   Email: joao@test.com`);
    console.log(`   Token (PLAYER_TOKEN):`);
    console.log(`   ${playerTokenStr}`);
    console.log('\n👥 JOGADOR PENDENTE (para teste negativo):');
    console.log(`   Email: maria@test.com`);
    console.log(`   Status: pending`);
    console.log('\n✨ Banco de dados populado com sucesso!');

    process.exit(0);
  } catch (error) {
    console.error('❌ Erro ao fazer seed:', error.message);
    process.exit(1);
  }
}

seedDatabase();
