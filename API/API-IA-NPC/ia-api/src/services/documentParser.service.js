import fs from 'fs';
import path from 'path';

class DocumentParserService {
  /**
   * Lê um arquivo .txt ou .md
   * @param {string} filePath - Caminho do arquivo
   * @returns {Promise<string>} - Conteúdo do arquivo
   */
  async parseText(filePath) {
    try {
      const content = fs.readFileSync(filePath, 'utf-8');
      return content;
    } catch (error) {
      console.error('Erro ao ler arquivo:', error.message);
      throw new Error(`Erro ao fazer parse do arquivo: ${error.message}`);
    }
  }

  /**
   * Normaliza o texto removendo caracteres especiais e padronizando espaços
   * @param {string} text - Texto a normalizar
   * @returns {string}
   */
  normalizeText(text) {
    // Remove linhas em branco excessivas
    let normalized = text.replace(/\n\n+/g, '\n\n');
    
    // Remove espaços em branco no início e fim
    normalized = normalized.trim();

    // Padroniza espaços múltiplos
    normalized = normalized.replace(/[ \t]+/g, ' ');

    return normalized;
  }

  /**
   * Divide um texto em chunks com overlap
   * @param {string} text - Texto a dividir
   * @param {number} chunkSize - Tamanho de cada chunk em caracteres
   * @param {number} overlap - Sobreposição entre chunks em caracteres
   * @returns {array} - Array de chunks
   */
  chunkText(text, chunkSize = 1000, overlap = 200) {
    if (overlap >= chunkSize) {
      throw new Error('Overlap não pode ser maior ou igual ao chunkSize');
    }

    const chunks = [];
    let start = 0;

    while (start < text.length) {
      const end = Math.min(start + chunkSize, text.length);
      const chunk = text.substring(start, end).trim();

      // Só adicionar chunks não-vazios
      if (chunk.length > 0) {
        chunks.push({
          text: chunk,
          startIndex: start,
          endIndex: end
        });
      }

      // Se chegou ao final, parar
      if (end === text.length) {
        break;
      }

      // Avançar com overlap (garantindo que sempre avança)
      start = Math.max(start + 1, end - overlap);
    }

    return chunks;
  }

  /**
   * Processa um documento completo: lê, normaliza e faz chunks
   * @param {string} filePath - Caminho do arquivo
   * @param {number} chunkSize - Tamanho de cada chunk
   * @param {number} overlap - Sobreposição entre chunks
   * @returns {Promise<array>} - Array de chunks processados
   */
  async processDocument(filePath, chunkSize = 1000, overlap = 200) {
    try {
      // Determina o tipo de arquivo pela extensão
      const ext = path.extname(filePath).toLowerCase();

      let content;
      if (ext === '.txt' || ext === '.md') {
        content = await this.parseText(filePath);
      } else {
        throw new Error(`Tipo de arquivo não suportado: ${ext}`);
      }

      // Normaliza o texto
      const normalized = this.normalizeText(content);

      // Faz chunks
      const chunks = this.chunkText(normalized, chunkSize, overlap);

      return chunks;
    } catch (error) {
      console.error('Erro ao processar documento:', error.message);
      throw error;
    }
  }
}

export default new DocumentParserService();
