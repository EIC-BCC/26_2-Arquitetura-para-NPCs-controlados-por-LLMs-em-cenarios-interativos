export const DOCUMENT_TYPES = [
  'conversation',
  'relationship',
  'routine',
  'observation',
  'testimony',
  'event',
  'personal_info',
  'location_knowledge',
  'document',
  'memory'
];

export const SOURCE_TYPES = [
  'observed',
  'heard',
  'told_by',
  'read',
  'experienced',
  'inferred',
  'official_record'
];

export const VISIBILITIES = ['public', 'restricted', 'secret'];
export const LABEL_FIELDS = [
  'entities',
  'locations',
  'objects',
  'events',
  'topics',
  'keywords',
  'temporalReferences'
];

const OBJECT_ID_PATTERN = /^[0-9a-fA-F]{24}$/;

const parseJsonField = (value, fieldName) => {
  if (typeof value !== 'string') {
    return value;
  }

  try {
    return JSON.parse(value);
  } catch {
    throw new Error(`${fieldName} deve conter JSON válido`);
  }
};

export const normalizeStringList = (value, fieldName = 'lista') => {
  const parsed = parseJsonField(value ?? [], fieldName);
  if (!Array.isArray(parsed)) {
    throw new Error(`${fieldName} deve ser um array`);
  }

  const seen = new Set();
  const normalized = [];

  for (const item of parsed) {
    if (typeof item !== 'string' || !item.trim()) {
      throw new Error(`${fieldName} deve conter somente strings não vazias`);
    }

    const clean = item.trim().replace(/\s+/g, ' ');
    const key = clean.toLocaleLowerCase('pt-BR');
    if (!seen.has(key)) {
      seen.add(key);
      normalized.push(clean);
    }
  }

  return normalized;
};

export const normalizeLabels = labels => {
  const source = labels && typeof labels === 'object' ? labels : {};
  return Object.fromEntries(
    LABEL_FIELDS.map(field => [field, normalizeStringList(source[field] ?? [], field)])
  );
};

export const normalizeKnowledgeBindings = value => {
  const parsed = parseJsonField(value, 'knowledgeBindings');
  if (!Array.isArray(parsed) || parsed.length === 0) {
    throw new Error('knowledgeBindings deve ser um array não vazio');
  }

  const seenNpcIds = new Set();
  return parsed.map((binding, index) => {
    const prefix = `knowledgeBindings[${index}]`;
    if (!binding || typeof binding !== 'object' || Array.isArray(binding)) {
      throw new Error(`${prefix} deve ser um objeto`);
    }

    const npcId = String(binding.npcId || '').trim();
    if (!OBJECT_ID_PATTERN.test(npcId)) {
      throw new Error(`${prefix}.npcId deve ser um ObjectId válido`);
    }
    if (seenNpcIds.has(npcId)) {
      throw new Error(`knowledgeBindings contém npcId duplicado: ${npcId}`);
    }
    seenNpcIds.add(npcId);

    if (!SOURCE_TYPES.includes(binding.sourceType)) {
      throw new Error(`${prefix}.sourceType é inválido`);
    }
    if (!VISIBILITIES.includes(binding.visibility)) {
      throw new Error(`${prefix}.visibility é inválida`);
    }

    const date = new Date(binding.knowledgeDate);
    if (!binding.knowledgeDate || Number.isNaN(date.getTime())) {
      throw new Error(`${prefix}.knowledgeDate deve ser uma data válida`);
    }

    const sourceNpcId = binding.sourceNpcId
      ? String(binding.sourceNpcId).trim()
      : null;
    if (binding.sourceType === 'told_by' && !OBJECT_ID_PATTERN.test(sourceNpcId || '')) {
      throw new Error(`${prefix}.sourceNpcId é obrigatório para told_by`);
    }
    if (sourceNpcId && !OBJECT_ID_PATTERN.test(sourceNpcId)) {
      throw new Error(`${prefix}.sourceNpcId deve ser um ObjectId válido`);
    }
    if (sourceNpcId === npcId) {
      throw new Error(`${prefix}.sourceNpcId não pode ser igual ao npcId`);
    }

    return {
      npcId,
      sourceType: binding.sourceType,
      sourceNpcId,
      knowledgeDate: date,
      visibility: binding.visibility
    };
  });
};

export const validateDocumentMetadata = ({
  documentType,
  eventId,
  tags = [],
  knowledgeBindings
}) => {
  if (!DOCUMENT_TYPES.includes(documentType)) {
    throw new Error('documentType é inválido');
  }
  if (typeof eventId !== 'string' || !eventId.trim()) {
    throw new Error('eventId é obrigatório');
  }

  return {
    documentType,
    eventId: eventId.trim(),
    tags: normalizeStringList(tags, 'tags'),
    knowledgeBindings: normalizeKnowledgeBindings(knowledgeBindings)
  };
};

export const getBindingNpcIds = bindings =>
  bindings.map(binding => binding.npcId.toString());
