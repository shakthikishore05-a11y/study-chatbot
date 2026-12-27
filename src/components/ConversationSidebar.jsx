import { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  BookOpen,
  Braces,
  ChevronDown,
  Ellipsis,
  FileText,
  GraduationCap,
  LoaderCircle,
  MessageSquare,
  Pin,
  Plus,
  Search,
  Settings2,
  Sparkles,
  Star,
  Trash2,
  Pencil,
  X,
} from 'lucide-react';
import { Link } from 'react-router-dom';

const tools = [
  { label: 'Study mode', icon: BookOpen, prompt: 'Help me understand a difficult topic step by step.' },
  { label: 'Code assistant', icon: Braces, prompt: 'Help me write, understand, or debug some code.' },
  { label: 'PDF assistant', icon: FileText, prompt: 'I want to explore a document.' },
  { label: 'Quiz generator', icon: GraduationCap, prompt: 'Create a short quiz to help me practice.' },
];

const groupNames = ['Today', 'Yesterday', 'Previous 7 Days', 'Older'];

function dateGroup(value) {
  const date = new Date(value);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const conversationDay = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const daysAgo = Math.floor((today.getTime() - conversationDay.getTime()) / 86_400_000);

  if (daysAgo <= 0) return 'Today';
  if (daysAgo === 1) return 'Yesterday';
  if (daysAgo <= 7) return 'Previous 7 Days';
  return 'Older';
}

function groupConversations(conversations) {
  const groups = new Map(groupNames.map((name) => [name, []]));
  for (const conversation of conversations) {
    groups.get(dateGroup(conversation.updatedAt)).push(conversation);
  }
  return groups;
}

function ConversationDialog({ dialog, onClose, onRename, onDelete }) {
  const [title, setTitle] = useState(dialog?.conversation.title ?? '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!dialog) return;
    setTitle(dialog.type === 'rename' ? dialog.conversation.title : '');
    setError('');
    setBusy(false);
  }, [dialog?.type, dialog?.conversation.id]);

  useEffect(() => {
    if (!dialog) return undefined;
    function closeOnEscape(event) {
      if (event.key === 'Escape' && !busy) onClose();
    }
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [dialog, busy, onClose]);

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const succeeded = dialog.type === 'rename'
        ? await onRename(dialog.conversation.id, title)
        : await onDelete(dialog.conversation.id);
      if (succeeded) onClose();
    } catch (requestError) {
      setError(requestError.message || 'This action could not be completed. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  if (!dialog) return null;

  return (
    <div className="conversation-dialog-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget && !busy) onClose();
    }}>
      <form
        className="conversation-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="conversation-dialog-title"
        onSubmit={submit}
      >
        <button type="button" className="icon-button dialog-close" aria-label="Close dialog" onClick={onClose} disabled={busy}>
          <X size={17} />
        </button>
        <div className={`dialog-symbol ${dialog.type === 'delete' ? 'dialog-symbol-delete' : ''}`}>
          {dialog.type === 'delete' ? <Trash2 size={18} /> : <Pencil size={18} />}
        </div>
        <h2 id="conversation-dialog-title">{dialog.type === 'rename' ? 'Rename conversation' : 'Delete conversation?'}</h2>
        <p className="dialog-description">
          {dialog.type === 'rename'
            ? 'Choose a clear title so you can find this chat later.'
            : `“${dialog.conversation.title}” and its messages will be permanently deleted.`}
        </p>
        {dialog.type === 'rename' && (
          <input
            className="dialog-input"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={120}
            autoFocus
            aria-label="Conversation title"
          />
        )}
        {error && <p className="dialog-error" role="alert">{error}</p>}
        <div className="dialog-actions">
          <button type="button" className="dialog-cancel" onClick={onClose} disabled={busy}>Cancel</button>
          <button
            type="submit"
            className={`dialog-confirm ${dialog.type === 'delete' ? 'dialog-confirm-delete' : ''}`}
            disabled={busy || (dialog.type === 'rename' && !title.trim())}
          >
            {busy ? 'Saving…' : dialog.type === 'rename' ? 'Save title' : 'Delete'}
          </button>
        </div>
      </form>
    </div>
  );
}

export default function ConversationSidebar({
  activeTool,
  onToolSelect,
  onNewChat,
  isOpen,
  onClose,
  conversations,
  conversationsLoading,
  conversationsError,
  searchQuery,
  onSearchChange,
  onSelectConversation,
  activeConversationId,
  loadingConversationId,
  onRetryHistory,
  onRenameConversation,
  onDeleteConversation,
  onTogglePinned,
  onToggleFavorite,
  actionError,
}) {
  const [openMenuId, setOpenMenuId] = useState(null);
  const [dialog, setDialog] = useState(null);
  const [menuActionError, setMenuActionError] = useState('');
  const grouped = useMemo(() => groupConversations(conversations), [conversations]);

  useEffect(() => {
    function focusSearch(event) {
      if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 'k') return;
      event.preventDefault();
      document.querySelector('[aria-label="Search conversations"]')?.focus();
    }
    window.addEventListener('keydown', focusSearch);
    return () => window.removeEventListener('keydown', focusSearch);
  }, []);

  function openDialog(type, conversation) {
    setOpenMenuId(null);
    setDialog({ type, conversation });
  }

  async function toggleFlag(conversation, action) {
    setOpenMenuId(null);
    setMenuActionError('');
    try {
      await action(conversation);
    } catch (error) {
      setMenuActionError(error.message || 'This action could not be completed.');
    }
  }

  return (
    <>
      {isOpen && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={onClose} />}
      <aside className={`sidebar ${isOpen ? 'sidebar-open' : ''}`}>
        <div className="brand-row">
          <Link to="/" className="brand" onClick={onClose} aria-label="NOVA AI home">
            <span className="brand-mark"><Sparkles size={19} strokeWidth={2.2} /></span>
            <span>NOVA<span className="brand-ai"> AI</span></span>
          </Link>
          <button className="icon-button sidebar-close" aria-label="Close navigation" onClick={onClose}><X size={18} /></button>
        </div>

        <button className="new-chat-button" onClick={() => { onNewChat(); onClose(); }}>
          <Plus size={17} /> <span>New chat</span>
        </button>

        <label className="search-box">
          <Search size={16} />
          <input
            type="search"
            placeholder="Search conversations"
            aria-label="Search conversations"
            value={searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
          />
          <span className="search-shortcut">Ctrl K</span>
        </label>

        <div className="sidebar-section">
          <p className="section-label">YOUR WORKSPACE</p>
          {tools.map(({ label, icon: Icon, prompt }) => (
            <button
              key={label}
              className={`nav-item ${activeTool === label ? 'nav-item-active' : ''}`}
              onClick={() => { onToolSelect(label, prompt); onClose(); }}
            >
              <Icon size={17} strokeWidth={1.8} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="history-section">
          <div className="history-heading">
            <p className="section-label">RECENT</p>
            {conversations.length > 0 && <span className="conversation-count">{conversations.length}</span>}
          </div>
          {conversationsLoading ? (
            <div className="history-skeleton" role="status" aria-label="Loading conversations">
              <span /><span /><span />
            </div>
          ) : conversationsError ? (
            <button className="history-message history-retry" onClick={onRetryHistory}>{conversationsError} <span>Retry</span></button>
          ) : conversations.length === 0 ? (
            <div className="history-empty">
              <MessageSquare size={16} />
              <span>{searchQuery ? 'No conversations match your search.' : 'Your conversations will appear here.'}</span>
            </div>
          ) : (
            <div className="conversation-groups">
              {groupNames.map((groupName) => {
                const items = grouped.get(groupName);
                if (!items?.length) return null;
                return (
                  <section className="conversation-group" key={groupName}>
                    <p className="conversation-group-label">{groupName}</p>
                    {items.map((conversation) => (
                      <div
                        className={`conversation-row-wrap ${activeConversationId === conversation.id ? 'conversation-row-wrap-active' : ''}`}
                        key={conversation.id}
                      >
                        <button
                          className="conversation-row"
                          title={conversation.title}
                          onClick={() => { onSelectConversation(conversation.id); onClose(); }}
                        >
                          {loadingConversationId === conversation.id
                            ? <LoaderCircle size={14} className="conversation-loading-icon" />
                            : <MessageSquare size={14} />}
                          <span className="conversation-title">{conversation.title}</span>
                          {conversation.isPinned && <Pin size={12} className="conversation-flag" aria-label="Pinned" />}
                          {conversation.isFavorite && <Star size={12} className="conversation-favorite" aria-label="Favorite" />}
                        </button>
                        <button
                          type="button"
                          className="conversation-menu-trigger"
                          aria-label={`Conversation options for ${conversation.title}`}
                          aria-expanded={openMenuId === conversation.id}
                          onClick={() => setOpenMenuId(openMenuId === conversation.id ? null : conversation.id)}
                        >
                          <Ellipsis size={15} />
                        </button>
                        <AnimatePresence>
                          {openMenuId === conversation.id && (
                            <motion.div
                              className="conversation-menu"
                              initial={{ opacity: 0, y: -4, scale: .98 }}
                              animate={{ opacity: 1, y: 0, scale: 1 }}
                              exit={{ opacity: 0, y: -4, scale: .98 }}
                              role="menu"
                            >
                              <button role="menuitem" onClick={() => { void toggleFlag(conversation, onTogglePinned); }}>
                                <Pin size={14} />{conversation.isPinned ? 'Unpin' : 'Pin'}
                              </button>
                              <button role="menuitem" onClick={() => { void toggleFlag(conversation, onToggleFavorite); }}>
                                <Star size={14} />{conversation.isFavorite ? 'Remove favorite' : 'Add to favorites'}
                              </button>
                              <button role="menuitem" onClick={() => openDialog('rename', conversation)}>
                                <Pencil size={14} />Rename
                              </button>
                              <button className="conversation-menu-danger" role="menuitem" onClick={() => openDialog('delete', conversation)}>
                                <Trash2 size={14} />Delete
                              </button>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    ))}
                  </section>
                );
              })}
            </div>
          )}
          {(actionError || menuActionError) && (
            <p className="history-message" role="alert">{actionError || menuActionError}</p>
          )}
        </div>

        <div className="sidebar-bottom">
          <Link className="nav-item settings-link" to="/settings" onClick={onClose}>
            <Settings2 size={17} strokeWidth={1.8} /><span>Settings</span>
          </Link>
          <div className="profile-card">
            <div className="avatar">N</div>
            <div className="profile-copy"><strong>Guest workspace</strong><span>Personal plan</span></div>
            <ChevronDown size={15} className="profile-chevron" />
          </div>
        </div>
      </aside>
      <ConversationDialog
        dialog={dialog}
        onClose={() => setDialog(null)}
        onRename={onRenameConversation}
        onDelete={onDeleteConversation}
      />
    </>
  );
}
