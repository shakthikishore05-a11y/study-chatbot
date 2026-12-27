import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  Braces,
  FlaskConical,
  Headphones,
  Lightbulb,
  LoaderCircle,
  Menu,
  Settings2,
  Square,
  Sparkles,
} from 'lucide-react';
import { Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import ConversationSidebar from './components/ConversationSidebar.jsx';
import { ChatApiError, streamChat } from './services/chatApi.js';
import {
  ConversationApiError,
  deleteConversation,
  getConversation,
  listConversations,
  updateConversation,
} from './services/conversationApi.js';

const ChatMessage = lazy(() => import('./components/ChatMessage.jsx'));

const suggestions = [
  { icon: FlaskConical, title: 'Explain a concept', detail: 'Make a tough topic feel simple', prompt: 'Explain quantum computing in simple terms.' },
  { icon: Braces, title: 'Write some code', detail: 'Build or debug something', prompt: 'Help me write a JavaScript function to sort an array.' },
  { icon: Lightbulb, title: 'Study smarter', detail: 'Turn a topic into clear notes', prompt: 'Create a concise study guide for photosynthesis.' },
];

function Welcome({ onPrompt }) {
  return (
    <motion.div
      className="welcome"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.45, ease: 'easeOut' }}
    >
      <div className="welcome-orb"><Sparkles size={22} /></div>
      <p className="eyebrow"><span className="status-dot" /> YOUR AI STUDY PARTNER</p>
      <h1>Make space for<br /><span>what you can become.</span></h1>
      <p className="welcome-description">Ideas, questions, late-night study sessions — start anywhere.<br className="desktop-break" /> I’m here to help you make sense of it all.</p>
      <div className="suggestion-grid">
        {suggestions.map(({ icon: Icon, title, detail, prompt }, index) => (
          <motion.button
            key={title}
            className="suggestion-card"
            onClick={() => onPrompt(prompt)}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.1 + index * 0.08, duration: 0.35 }}
          >
            <span className="suggestion-icon"><Icon size={17} /></span>
            <span className="suggestion-copy"><strong>{title}</strong><span>{detail}</span></span>
            <ArrowUp size={14} className="suggestion-arrow" />
          </motion.button>
        ))}
      </div>
      <div className="daily-note"><Sparkles size={14} /><span>A little curiosity goes a long way.</span></div>
    </motion.div>
  );
}

function mapSavedMessages(savedMessages) {
  let lastUserId = null;
  return savedMessages.map((message) => {
    if (message.role === 'user') lastUserId = message.id;
    return {
      id: message.id,
      databaseId: message.id,
      clientMessageId: message.clientMessageId,
      userId: message.role === 'assistant' ? lastUserId : undefined,
      role: message.role,
      text: message.text,
      status: 'complete',
    };
  });
}

function ChatPage({
  activeTool,
  initialPrompt,
  onPromptUsed,
  conversationId,
  selectedConversation,
  onConversationStarted,
  onConversationUpdated,
}) {
  const [draft, setDraft] = useState('');
  const [messages, setMessages] = useState([]);
  const [notice, setNotice] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  const activeRequest = useRef(null);
  const conversationIdRef = useRef(conversationId);
  const messageEnd = useRef(null);

  useEffect(() => {
    conversationIdRef.current = conversationId;
  }, [conversationId]);

  useEffect(() => {
    if (initialPrompt) {
      setDraft(initialPrompt);
      onPromptUsed();
    }
  }, [initialPrompt, onPromptUsed]);

  useEffect(() => {
    if (!selectedConversation) return;
    activeRequest.current?.abort();
    activeRequest.current = null;
    conversationIdRef.current = selectedConversation.id;
    setIsGenerating(false);
    setDraft('');
    setMessages(mapSavedMessages(selectedConversation.messages));
  }, [selectedConversation?.loadKey]);

  useEffect(() => {
    function resetChat() {
      activeRequest.current?.abort();
      activeRequest.current = null;
      setDraft('');
      setMessages([]);
      setNotice('');
      setIsGenerating(false);
      conversationIdRef.current = null;
    }
    window.addEventListener('nova:new-chat', resetChat);
    return () => {
      window.removeEventListener('nova:new-chat', resetChat);
      activeRequest.current?.abort();
    };
  }, []);

  useEffect(() => {
    messageEnd.current?.scrollIntoView({ block: 'end', behavior: 'smooth' });
  }, [messages]);

  function showNotice(message) {
    setNotice(message);
    window.setTimeout(() => setNotice(''), 3500);
  }

  async function generateResponse({
    message,
    userId,
    assistantId,
    clientMessageId,
    assistantMessageId,
  }) {
    const controller = new AbortController();
    activeRequest.current = controller;
    setIsGenerating(true);
    setMessages((current) => {
      const hasUser = current.some((entry) => entry.id === userId);
      if (!hasUser) {
        return [
          ...current,
          { id: userId, clientMessageId, role: 'user', text: message, status: 'pending' },
          { id: assistantId, userId, clientMessageId: assistantMessageId, role: 'assistant', text: '', status: 'streaming' },
        ];
      }
      return current.map((entry) => {
        if (entry.id === userId) return { ...entry, clientMessageId, status: 'pending' };
        if (entry.id === assistantId) {
          return { ...entry, clientMessageId: assistantMessageId, text: '', error: '', status: 'streaming' };
        }
        return entry;
      });
    });

    try {
      const streamResult = await streamChat({
        message,
        conversationId: conversationIdRef.current,
        clientMessageId,
        assistantMessageId,
        signal: controller.signal,
        onStart: (event) => {
          conversationIdRef.current = event.conversation.id;
          onConversationStarted(event.conversation);
          setMessages((current) => current.map((entry) => (
            entry.id === userId
              ? { ...entry, databaseId: event.userMessage.id, clientMessageId: event.userMessage.clientMessageId }
              : entry
          )));
        },
        onDelta: (text) => {
          setMessages((current) => current.map((entry) => (
            entry.id === assistantId ? { ...entry, text: entry.text + text } : entry
          )));
        },
      });
      if (activeRequest.current !== controller) return;
      onConversationUpdated(streamResult.conversation);
      setMessages((current) => current.map((entry) => {
        if (entry.id === userId) return { ...entry, status: 'complete' };
        if (entry.id === assistantId) {
          return {
            ...entry,
            databaseId: streamResult.assistantMessage.id,
            clientMessageId: streamResult.assistantMessage.clientMessageId,
            status: 'complete',
          };
        }
        return entry;
      }));
    } catch (error) {
      if (activeRequest.current !== controller) return;
      if (controller.signal.aborted || error.name === 'AbortError') {
        setMessages((current) => current.map((entry) => {
          if (entry.id === userId) return { ...entry, status: 'cancelled' };
          if (entry.id === assistantId) return { ...entry, status: 'stopped', error: '' };
          return entry;
        }));
      } else {
        const messageText = error instanceof ChatApiError
          ? error.message
          : 'NOVA could not complete this response. Please try again.';
        setMessages((current) => current.map((entry) => {
          if (entry.id === userId) return { ...entry, status: 'failed' };
          if (entry.id === assistantId) return { ...entry, status: 'error', error: messageText };
          return entry;
        }));
      }
    } finally {
      if (activeRequest.current === controller) {
        activeRequest.current = null;
        setIsGenerating(false);
      }
    }
  }

  function handleSubmit(event) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || isGenerating) return;
    const userId = crypto.randomUUID();
    const assistantId = crypto.randomUUID();
    setDraft('');
    void generateResponse({
      message,
      userId,
      assistantId,
      clientMessageId: userId,
      assistantMessageId: assistantId,
    });
  }

  function retryResponse(assistantMessage) {
    if (isGenerating) return;
    const userIndex = messages.findIndex((entry) => entry.id === assistantMessage.userId);
    const userMessage = messages[userIndex];
    if (!userMessage || userIndex < 0) return;
    void generateResponse({
      message: userMessage.text,
      userId: userMessage.id,
      assistantId: assistantMessage.id,
      clientMessageId: userMessage.clientMessageId ?? userMessage.id,
      assistantMessageId: assistantMessage.clientMessageId ?? assistantMessage.id,
    });
  }

  async function copyResponse(text) {
    try {
      await navigator.clipboard.writeText(text);
      showNotice('Response copied to clipboard.');
    } catch (error) {
      showNotice('Clipboard access was denied. Check your browser permissions.');
      throw error;
    }
  }

  return (
    <>
      <header className="chat-header">
        <div className="header-context">
          <span className="model-indicator"><span /> NOVA 1.0</span>
          {activeTool && <span className="mode-pill">{activeTool}</span>}
        </div>
        <button className="share-button" onClick={() => setNotice('Conversation export will be available in a later module.')}>
          <Sparkles size={15} /> <span>Explore</span>
        </button>
      </header>

      <main className="chat-main">
        {messages.length === 0 ? (
          <Welcome onPrompt={setDraft} />
        ) : (
          <div className="message-list" aria-live="polite">
            <Suspense fallback={<div className="assistant-pending"><LoaderCircle size={15} />Loading chat display…</div>}>
              <AnimatePresence initial={false}>
                {messages.map((message) => (
                  <motion.div key={message.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}>
                    <ChatMessage message={message} onRetry={retryResponse} onCopy={copyResponse} />
                  </motion.div>
                ))}
              </AnimatePresence>
            </Suspense>
            <div ref={messageEnd} />
          </div>
        )}
      </main>

      <div className="composer-area">
        <form className="composer" onSubmit={handleSubmit}>
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            maxLength={12000}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                event.currentTarget.form.requestSubmit();
              }
            }}
            placeholder="Ask anything, explore everything..."
            aria-label="Message NOVA AI"
            rows={1}
          />
          <div className="composer-footer">
            <div className="composer-tools">
              <button type="button" className="composer-tool" title="Voice input (coming soon)" aria-label="Voice input coming soon"><Headphones size={16} /></button>
              <span className="input-hint"><kbd>↵</kbd> to send <span>·</span> <kbd>⇧ ↵</kbd> new line</span>
            </div>
            {isGenerating ? (
              <button type="button" className="send-button stop-button" aria-label="Stop generation" onClick={() => activeRequest.current?.abort()}>
                <Square size={13} fill="currentColor" />
              </button>
            ) : (
              <button type="submit" className="send-button" aria-label="Send message" disabled={!draft.trim()}><ArrowDown size={17} /></button>
            )}
          </div>
        </form>
        <p className="disclaimer">NOVA can make mistakes. Check important information.</p>
      </div>
      <AnimatePresence>
        {notice && <motion.div className="toast" initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 8 }}>{notice.startsWith('Clipboard') ? <AlertCircle size={15} /> : <Sparkles size={15} />}{notice}</motion.div>}
      </AnimatePresence>
    </>
  );
}

function SettingsPage() {
  const navigate = useNavigate();
  return (
    <main className="settings-page">
      <button className="back-link" onClick={() => navigate('/')}><ArrowDown size={15} /> Back to chat</button>
      <div className="settings-heading"><div className="settings-icon"><Settings2 size={20} /></div><div><h1>Settings</h1><p>Make NOVA feel more like yours.</p></div></div>
      <section className="settings-panel">
        <span className="settings-label">WORKSPACE</span>
        <div className="settings-row"><div><strong>Guest workspace</strong><p>Your conversations are saved to the storage configured for this workspace.</p></div><span className="settings-badge">GUEST</span></div>
        <div className="settings-row"><div><strong>AI preferences</strong><p>Personalities, memory, and custom instructions will be available in a future module.</p></div></div>
      </section>
    </main>
  );
}

export default function App() {
  const location = useLocation();
  const [activeTool, setActiveTool] = useState('');
  const [initialPrompt, setInitialPrompt] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [conversations, setConversations] = useState([]);
  const [conversationsLoading, setConversationsLoading] = useState(true);
  const [conversationsError, setConversationsError] = useState('');
  const [conversationActionError, setConversationActionError] = useState('');
  const [historyRevision, setHistoryRevision] = useState(0);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [selectedConversation, setSelectedConversation] = useState(null);
  const [loadingConversationId, setLoadingConversationId] = useState(null);
  const navigate = useNavigate();
  const previousPath = useRef(location.pathname);
  const conversationLoad = useRef(null);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setConversationsLoading(true);
      setConversationsError('');
      try {
        const result = await listConversations(searchQuery, { signal: controller.signal });
        setConversations(result);
      } catch (error) {
        if (!controller.signal.aborted) {
          setConversationsError(error instanceof ConversationApiError
            ? error.message
            : 'Could not load conversations.');
        }
      } finally {
        if (!controller.signal.aborted) setConversationsLoading(false);
      }
    }, searchQuery ? 220 : 0);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [historyRevision, searchQuery]);

  useEffect(() => {
    const cameFromSettings = previousPath.current === '/settings';
    previousPath.current = location.pathname;
    if (cameFromSettings && location.pathname === '/' && activeConversationId) {
      void loadConversation(activeConversationId);
    }
  }, [location.pathname]);

  function refreshHistory() {
    setHistoryRevision((revision) => revision + 1);
  }

  function applyConversationUpdate(conversation) {
    setConversations((current) => {
      const remaining = current.filter((item) => item.id !== conversation.id);
      return [conversation, ...remaining].sort((left, right) => (
        Number(right.isPinned) - Number(left.isPinned)
        || new Date(right.updatedAt) - new Date(left.updatedAt)
      ));
    });
  }

  async function loadConversation(id) {
    conversationLoad.current?.abort();
    const controller = new AbortController();
    conversationLoad.current = controller;
    setLoadingConversationId(id);
    setConversationActionError('');
    try {
      const conversation = await getConversation(id, { signal: controller.signal });
      if (controller.signal.aborted) return;
      setActiveConversationId(conversation.id);
      setActiveTool('');
      setInitialPrompt('');
      setSelectedConversation({ ...conversation, loadKey: crypto.randomUUID() });
      navigate('/');
    } catch (error) {
      if (!controller.signal.aborted) {
        setConversationActionError(error instanceof ConversationApiError
          ? error.message
          : 'Could not open this conversation.');
      }
    } finally {
      if (conversationLoad.current === controller) {
        conversationLoad.current = null;
        setLoadingConversationId(null);
      }
    }
  }

  function startNewChat() {
    conversationLoad.current?.abort();
    conversationLoad.current = null;
    setLoadingConversationId(null);
    setActiveTool('');
    setInitialPrompt('');
    setActiveConversationId(null);
    setSelectedConversation(null);
    navigate('/');
    window.dispatchEvent(new Event('nova:new-chat'));
    setSidebarOpen(false);
  }

  async function renameConversation(id, title) {
    const conversation = await updateConversation(id, { title });
    applyConversationUpdate(conversation);
    refreshHistory();
    setSelectedConversation((current) => (
      current?.id === id ? { ...current, title: conversation.title } : current
    ));
    return true;
  }

  async function toggleConversationFlag(conversation, field) {
    const updated = await updateConversation(conversation.id, { [field]: !conversation[field] });
    applyConversationUpdate(updated);
  }

  async function removeConversation(id) {
    await deleteConversation(id);
    setConversations((current) => current.filter((conversation) => conversation.id !== id));
    if (activeConversationId === id) {
      setActiveConversationId(null);
      setSelectedConversation(null);
      window.dispatchEvent(new Event('nova:new-chat'));
      navigate('/');
    }
    return true;
  }

  async function onConversationStarted(conversation) {
    setActiveConversationId(conversation.id);
    applyConversationUpdate(conversation);
    refreshHistory();
  }

  function onConversationUpdated(conversation) {
    applyConversationUpdate(conversation);
    refreshHistory();
  }

  return (
    <div className="app-shell">
      <ConversationSidebar
        activeTool={activeTool}
        onToolSelect={(tool, prompt) => {
          conversationLoad.current?.abort();
          conversationLoad.current = null;
          setLoadingConversationId(null);
          setActiveConversationId(null);
          setSelectedConversation(null);
          setActiveTool(tool);
          setInitialPrompt(prompt);
          navigate('/');
          window.dispatchEvent(new Event('nova:new-chat'));
        }}
        onNewChat={startNewChat}
        isOpen={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        conversations={conversations}
        conversationsLoading={conversationsLoading}
        conversationsError={conversationsError}
        actionError={conversationActionError}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        onSelectConversation={loadConversation}
        activeConversationId={activeConversationId}
        loadingConversationId={loadingConversationId}
        onRetryHistory={refreshHistory}
        onRenameConversation={renameConversation}
        onDeleteConversation={removeConversation}
        onTogglePinned={(conversation) => toggleConversationFlag(conversation, 'isPinned')}
        onToggleFavorite={(conversation) => toggleConversationFlag(conversation, 'isFavorite')}
      />
      <div className="main-panel">
        <button className="mobile-menu icon-button" aria-label="Open navigation" onClick={() => setSidebarOpen(true)}><Menu size={19} /></button>
        <Routes location={location}>
          <Route path="/" element={
            <ChatPage
              key={location.key + activeTool}
              activeTool={activeTool}
              initialPrompt={initialPrompt}
              onPromptUsed={() => setInitialPrompt('')}
              conversationId={activeConversationId}
              selectedConversation={selectedConversation}
              onConversationStarted={onConversationStarted}
              onConversationUpdated={onConversationUpdated}
            />
          } />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="*" element={<ChatPage
            activeTool=""
            initialPrompt=""
            onPromptUsed={() => {}}
            conversationId={activeConversationId}
            selectedConversation={selectedConversation}
            onConversationStarted={onConversationStarted}
            onConversationUpdated={onConversationUpdated}
          />} />
        </Routes>
      </div>
      <div className="ambient ambient-one" />
      <div className="ambient ambient-two" />
    </div>
  );
}
