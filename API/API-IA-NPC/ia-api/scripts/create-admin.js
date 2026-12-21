import 'dotenv/config';
import { createHash, randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import Player from '../src/models/player.model.js';
import AccessToken from '../src/models/accessToken.model.js';

const [rawEmail, rawName] = process.argv.slice(2);
const email = rawEmail?.trim().toLowerCase();
const name = rawName?.trim();

if (process.argv.length !== 4 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || '') || !name) {
  console.error('Uso: npm run admin:create -- admin@exemplo.com "Nome do administrador"');
  process.exit(1);
}

if (!process.env.MONGO_URI) {
  console.error('Configure MONGO_URI no ambiente antes de criar o administrador.');
  process.exit(1);
}

try {
  await mongoose.connect(process.env.MONGO_URI);
  await Player.init();
  await AccessToken.init();

  // Não promove jogadores existentes. Se a emissão falhar, remova a conta
  // parcial criada por esta execução para permitir uma nova tentativa.
  const player = await Player.create({ name, email, status: 'approved' });
  const token = randomUUID();
  try {
    await AccessToken.create({
      playerId: player._id,
      tokenHash: createHash('sha256').update(token).digest('hex'),
      scopes: ['admin', 'chat']
    });
  } catch (error) {
    await Player.deleteOne({ _id: player._id });
    throw error;
  }

  console.log(`Administrador criado: ${player.email} (${player.id})`);
  console.log(`Token Bearer (guarde agora): ${token}`);
} catch (error) {
  console.error(error.code === 11000
    ? 'Registro duplicado. Use um e-mail novo e exclusivo para o administrador.'
    : `Não foi possível criar o administrador (${error.name}).`);
  process.exitCode = 1;
} finally {
  await mongoose.disconnect();
}
