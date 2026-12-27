import { useState } from 'react';
import { AlertCircle, Bot, Check, Copy, LoaderCircle, RotateCcw, Square } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import rehypeHighlight from 'rehype-highlight';
import remarkGfm from 'remark-gfm';

export default function ChatMessage({ message, onRetry, onCopy }) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === 'user';

  async function copyText() {
    try {
      await onCopy(message.text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <article className={`message-row ${isUser ? 'message-row-user' : 'message-row-assistant'}`}>
      {!isUser && <div className="assistant-avatar"><Bot size={15} /></div>}
      <div className="message-column">
        <div className={`message-bubble ${isUser ? 'message-bubble-user' : 'message-bubble-assistant'}`}>
          {isUser ? (
            <p>{message.text}</p>
          ) : (
            <>
              {message.text ? (
                <div className="markdown-content">
                  <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]}>
                    {message.text}
                  </ReactMarkdown>
                  {message.status === 'streaming' && <span className="stream-cursor" aria-label="Generating" />}
                </div>
              ) : message.status === 'streaming' ? (
                <div className="typing-indicator" role="status" aria-label="NOVA is responding">
                  <span /><span /><span />
                </div>
              ) : null}
              {message.error && (
                <p className="message-error"><AlertCircle size={14} />{message.error}</p>
              )}
            </>
          )}
        </div>
        {!isUser && (
          <div className="message-actions">
            {message.status === 'streaming' && <span className="streaming-label"><LoaderCircle size={12} /> Generating</span>}
            {message.status === 'complete' && (
              <>
                <button type="button" onClick={copyText} aria-label="Copy response" title="Copy response">
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                <button type="button" onClick={() => onRetry(message)} aria-label="Regenerate response" title="Regenerate response">
                  <RotateCcw size={14} /><span>Regenerate</span>
                </button>
              </>
            )}
            {(message.status === 'error' || message.status === 'stopped') && (
              <button type="button" onClick={() => onRetry(message)} aria-label="Retry response" title="Retry response">
                <RotateCcw size={14} /><span>Try again</span>
              </button>
            )}
            {message.status === 'stopped' && <span className="stopped-label"><Square size={10} /> Stopped</span>}
          </div>
        )}
      </div>
      {isUser && <div className="message-avatar">N</div>}
    </article>
  );
}
