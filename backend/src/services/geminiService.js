import { GoogleGenAI } from '@google/genai';
import { AppError } from '../utils/AppError.js';

const SYSTEM_INSTRUCTION = [
  'You are NOVA, a thoughtful and reliable study and chat assistant.',
  'Answer clearly, use Markdown when it improves readability, and be honest about uncertainty.',
].join(' ');

export function toGeminiAppError(error) {
  const status = Number(error?.status ?? error?.statusCode);
  const providerCode = String(error?.code ?? '');

  if (status === 429 || providerCode === 'RESOURCE_EXHAUSTED') {
    return new AppError(429, 'GEMINI_RATE_LIMITED', 'Gemini is receiving too many requests. Please wait a moment and try again.');
  }
  if (status === 401 || status === 403 || providerCode === 'UNAUTHENTICATED' || providerCode === 'PERMISSION_DENIED') {
    return new AppError(502, 'GEMINI_AUTH_FAILED', 'Gemini rejected the configured API key. Check the key and its API access.');
  }
  if (status === 404 || providerCode === 'NOT_FOUND') {
    return new AppError(502, 'GEMINI_MODEL_UNAVAILABLE', 'The configured Gemini model is unavailable to this API key.');
  }

  return new AppError(502, 'GEMINI_UNAVAILABLE', 'NOVA could not reach Gemini. Please try again shortly.');
}

export function createGeminiService({ apiKey, model, client } = {}) {
  const sdk = client ?? (apiKey ? new GoogleGenAI({ apiKey }) : null);

  return {
    async streamChat({ message, history = [], signal }) {
      if (!sdk) {
        throw new AppError(503, 'GEMINI_NOT_CONFIGURED', 'Add GEMINI_API_KEY to backend/.env to enable AI chat.');
      }

      const input = [
        ...history.map(({ role, text }) => ({
          type: role === 'assistant' ? 'model_output' : 'user_input',
          content: [{ type: 'text', text }],
        })),
        { type: 'user_input', content: [{ type: 'text', text: message }] },
      ];

      try {
        return await sdk.interactions.create(
          {
            model,
            input,
            system_instruction: SYSTEM_INSTRUCTION,
            store: false,
            stream: true,
          },
          { fetchOptions: { signal } },
        );
      } catch (error) {
        throw toGeminiAppError(error);
      }
    },
  };
}
