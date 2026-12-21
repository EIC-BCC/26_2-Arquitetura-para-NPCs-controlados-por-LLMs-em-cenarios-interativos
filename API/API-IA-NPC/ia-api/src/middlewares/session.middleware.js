import { validate as isUuid } from 'uuid';
export function validateSession(req, res, next) {
  const sessionId = req.method === 'POST' ? req.body?.sessionId : req.query?.sessionId;
  if (typeof sessionId !== 'string' || !isUuid(sessionId)) return res.status(400).json({ error: 'sessionId deve ser um UUID válido' });
  req.sessionId = sessionId.toLowerCase();
  next();
}
