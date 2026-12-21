import express from 'express';
import multer from 'multer';
import path from 'path';
import * as documentController from '../controllers/document.controller.js';
import { authMiddleware, adminMiddleware } from '../middlewares/auth.middleware.js';

const router = express.Router();
const configuredMaxSize = Number.parseInt(process.env.MAX_CONTEXTUAL_FILE_SIZE_BYTES, 10);
const MAX_CONTEXTUAL_FILE_SIZE_BYTES = Number.isInteger(configuredMaxSize) &&
  configuredMaxSize > 0
  ? configuredMaxSize
  : 1024 * 1024;

/**
 * Configurar multer para upload de arquivos
 */
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, 'uploads/');
  },
  filename: (req, file, cb) => {
    const timestamp = Date.now();
    const ext = path.extname(file.originalname);
    const name = path.basename(file.originalname, ext);
    cb(null, `${name}-${timestamp}${ext}`);
  }
});

const fileFilter = (req, file, cb) => {
  // Permitir apenas .txt e .md
  const allowedExts = ['.txt', '.md'];
  const ext = path.extname(file.originalname).toLowerCase();

  if (allowedExts.includes(ext)) {
    cb(null, true);
  } else {
    cb(new Error('Tipo de arquivo não permitido. Use .txt ou .md'));
  }
};

const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: { fileSize: MAX_CONTEXTUAL_FILE_SIZE_BYTES }
});

const handleDocumentUpload = (req, res, next) => {
  upload.single('file')(req, res, error => {
    if (!error) {
      return next();
    }

    const message = error.code === 'LIMIT_FILE_SIZE'
      ? `Arquivo excede o limite de ${MAX_CONTEXTUAL_FILE_SIZE_BYTES} bytes`
      : error.message;
    return res.status(400).json({ error: message });
  });
};

/**
 * Rotas públicas (sem autenticação)
 * NOTA: Rotas de listagem estão públicas no MVP.
 * Em produção, considerar restringir a informações de documentos públicos apenas.
 */

// GET /documents - Listar documentos (público no MVP)
router.get('/', documentController.listDocuments);

// GET /documents/:id - Obter um documento (público no MVP)
router.get('/:id', documentController.getDocumentById);

// GET /documents/:id/status - Obter status de processamento (público)
router.get('/:id/status', documentController.getDocumentStatus);

/**
 * Rotas protegidas (admin)
 */

// POST /documents/upload - Fazer upload de documento
router.post('/upload', authMiddleware, adminMiddleware, handleDocumentUpload, documentController.uploadDocument);

// POST /documents/:id/reprocess - Reprocessar enriquecimento e vetores
router.post('/:id/reprocess', authMiddleware, adminMiddleware, documentController.reprocessDocument);

// GET /documents/:id/enrichment - Auditar labels e chunks contextualizados
router.get('/:id/enrichment', authMiddleware, adminMiddleware, documentController.getDocumentEnrichment);

// PATCH /documents/:id - Atualizar documento
router.patch('/:id', authMiddleware, adminMiddleware, documentController.updateDocument);

// DELETE /documents/:id - Deletar documento
router.delete('/:id', authMiddleware, adminMiddleware, documentController.deleteDocument);

export default router;
