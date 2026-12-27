import { AppError } from '../utils/AppError.js';
import { toGeminiAppError } from '../services/geminiService.js';
import { toApiError } from '../middleware/errorHandler.js';

function writeEvent(res, event, data) {
  res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
}

export function createChatController({ geminiService, conversationService, config }) {
  return async function streamChat(req, res, next) {
    const { message, conversationId, clientMessageId, assistantMessageId } = res.locals.chatRequest;
    const controller = new AbortController();
    const abortOnDisconnect = () => {
      if (!res.writableEnded) controller.abort();
    };
    res.once('close', abortOnDisconnect);

    try {
      const turn = await conversationService.startTurn({
        ownerId: res.locals.ownerId,
        conversationId,
        clientMessageId,
        message,
      });
      if (controller.signal.aborted || res.destroyed) return;

      res.status(200);
      res.set({
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.flushHeaders();
      res.write(': NOVA stream connected\n\n');
      writeEvent(res, 'start', { conversation: turn.conversation, userMessage: turn.userMessage });

      if (!config.apiKey) {
        writeEvent(res, 'error', {
          code: 'GEMINI_NOT_CONFIGURED',
          message: 'Add GEMINI_API_KEY to backend/.env to enable AI chat.',
        });
        return res.end();
      }

      let stream;
      try {
        stream = await geminiService.streamChat({
          message,
          history: turn.history,
          signal: controller.signal,
        });
      } catch (error) {
        throw error instanceof AppError ? error : toGeminiAppError(error);
      }
      if (controller.signal.aborted || res.destroyed) return;

      let completed = false;
      let responseText = '';
      try {
        for await (const event of stream) {
          if (controller.signal.aborted || res.destroyed) break;

          if (event.event_type === 'step.delta' && event.delta?.type === 'text') {
            responseText += event.delta.text;
            writeEvent(res, 'delta', { text: event.delta.text });
          } else if (event.event_type === 'interaction.completed') {
            completed = true;
          } else if (event.event_type === 'error') {
            throw toGeminiAppError(event.error);
          }
        }
      } catch (error) {
        throw error instanceof AppError ? error : toGeminiAppError(error);
      }

      if (controller.signal.aborted || res.destroyed) return;
      if (!completed || !responseText.trim()) {
        throw new AppError(502, 'GEMINI_INCOMPLETE', 'Gemini ended the response before it was complete. Please try again.');
      }

      const savedTurn = await conversationService.completeTurn({
        ownerId: res.locals.ownerId,
        conversationId: turn.conversation.id,
        clientMessageId: assistantMessageId,
        text: responseText,
      });
      writeEvent(res, 'done', {
        conversation: savedTurn.conversation,
        assistantMessage: savedTurn.assistantMessage,
      });
      res.end();
    } catch (error) {
      if (!controller.signal.aborted && !res.destroyed) {
        const safeError = toApiError(error);
        if (!res.headersSent) {
          res.off('close', abortOnDisconnect);
          return next(safeError);
        }
        writeEvent(res, 'error', { code: safeError.code, message: safeError.message });
        res.end();
      }
    } finally {
      res.off('close', abortOnDisconnect);
    }
  };
}
