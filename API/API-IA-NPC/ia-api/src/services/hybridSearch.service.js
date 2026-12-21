const PORTUGUESE_STOP_WORDS = new Set([
  'a', 'ao', 'aos', 'as', 'com', 'como', 'da', 'das', 'de', 'do', 'dos',
  'e', 'ela', 'ele', 'em', 'entre', 'era', 'essa', 'esse', 'esta', 'este',
  'eu', 'foi', 'foram', 'isso', 'mas', 'na', 'nas', 'no', 'nos', 'o', 'os',
  'ou', 'para', 'pela', 'pelas', 'pelo', 'pelos', 'por', 'que', 'se', 'sem',
  'ser', 'sua', 'suas', 'tem', 'um', 'uma', 'voce'
]);

const normalizeText = text => String(text || '')
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLowerCase();

export const tokenize = text => {
  const tokens = normalizeText(text).match(/[\p{L}\p{N}]+/gu) || [];
  return tokens.filter(token => token.length > 1 && !PORTUGUESE_STOP_WORDS.has(token));
};

const countTerms = tokens => {
  const counts = new Map();
  for (const token of tokens) {
    counts.set(token, (counts.get(token) || 0) + 1);
  }
  return counts;
};

/**
 * Ordena pontos do Qdrant por BM25, considerando apenas termos presentes na query.
 */
export const rankLexicalWithBm25 = (query, points, limit = 20) => {
  const queryTokens = tokenize(query);
  if (queryTokens.length === 0 || points.length === 0 || limit <= 0) {
    return [];
  }

  const queryTerms = new Set(queryTokens);
  const documents = points.map(point => {
    const tokens = tokenize(point.payload?.text);
    return {
      point,
      length: tokens.length,
      termCounts: countTerms(tokens)
    };
  });

  const averageLength = documents.reduce((sum, doc) => sum + doc.length, 0) /
    Math.max(documents.length, 1);
  const documentFrequency = new Map();

  for (const term of queryTerms) {
    const frequency = documents.reduce(
      (count, doc) => count + (doc.termCounts.has(term) ? 1 : 0),
      0
    );
    documentFrequency.set(term, frequency);
  }

  const k1 = 1.2;
  const b = 0.75;
  const documentCount = documents.length;

  return documents
    .map(doc => {
      let lexicalScore = 0;

      for (const term of queryTokens) {
        const termFrequency = doc.termCounts.get(term) || 0;
        if (termFrequency === 0) {
          continue;
        }

        const frequency = documentFrequency.get(term) || 0;
        const inverseDocumentFrequency = Math.log(
          1 + (documentCount - frequency + 0.5) / (frequency + 0.5)
        );
        const lengthNormalization = averageLength > 0
          ? 1 - b + b * (doc.length / averageLength)
          : 1;

        lexicalScore += inverseDocumentFrequency *
          ((termFrequency * (k1 + 1)) / (termFrequency + k1 * lengthNormalization));
      }

      return {
        ...doc.point,
        lexicalScore
      };
    })
    .filter(result => result.lexicalScore > 0)
    .sort((left, right) => right.lexicalScore - left.lexicalScore)
    .slice(0, limit);
};

/**
 * Combina rankings semântico e lexical por Reciprocal Rank Fusion ponderada.
 */
export const reciprocalRankFusion = (
  vectorResults,
  lexicalResults,
  limit = 5,
  { vectorWeight = 0.6, lexicalWeight = 0.4, rankConstant = 60 } = {}
) => {
  const fused = new Map();

  const addRanking = (results, weight, scoreField) => {
    results.forEach((result, index) => {
      const id = String(result.id);
      const current = fused.get(id) || {
        ...result,
        score: 0,
        vectorScore: null,
        lexicalScore: null
      };

      current.score += weight / (rankConstant + index + 1);
      current[scoreField] = scoreField === 'vectorScore'
        ? result.score
        : result.lexicalScore;

      if (!current.payload && result.payload) {
        current.payload = result.payload;
      }

      fused.set(id, current);
    });
  };

  addRanking(vectorResults, vectorWeight, 'vectorScore');
  addRanking(lexicalResults, lexicalWeight, 'lexicalScore');

  return Array.from(fused.values())
    .sort((left, right) => {
      if (right.score !== left.score) {
        return right.score - left.score;
      }
      return (right.vectorScore || 0) - (left.vectorScore || 0);
    })
    .slice(0, limit);
};
