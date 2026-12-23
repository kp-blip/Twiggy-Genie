import { Request, Response, Router } from 'express';
import {
  ChatStreamEvent,
  clearUserChatHistory,
  runGenieChatTurn,
} from '../agent/genieAgent';
import { requireAuth } from '../middleware/auth';

const router = Router();
router.use(requireAuth);

function writeSseEvent(res: Response, payload: ChatStreamEvent): void {
  if (res.writableEnded || res.destroyed) return;
  res.write(`event: ${payload.event}\n`);
  res.write(`data: ${JSON.stringify(payload.data)}\n\n`);
}

// POST /api/chat (SSE streaming)
router.post('/', async (req: Request, res: Response) => {
  const rawMessage = req.body?.message;
  const message = typeof rawMessage === 'string' ? rawMessage.trim() : '';

  if (!message) {
    res.status(400).json({ error: 'message is required and must be a non-empty string' });
    return;
  }

  const authHeader = req.headers.authorization ?? '';
  const userToken = authHeader.startsWith('Bearer ')
    ? authHeader.slice('Bearer '.length).trim()
    : '';
  const userId = req.user!.sub;

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();

  await runGenieChatTurn({
    userId,
    userToken,
    message,
    emit: (event) => writeSseEvent(res, event),
  });

  if (!res.writableEnded && !res.destroyed) {
    res.end();
  }
});

// DELETE /api/chat/history
router.delete('/history', (req: Request, res: Response) => {
  clearUserChatHistory(req.user!.sub);
  res.status(200).json({ status: 'cleared' });
});

export default router;
