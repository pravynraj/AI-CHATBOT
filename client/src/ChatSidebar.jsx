import { useState } from 'react';

export default function ChatSidebar({
  chats,
  activeChatId,
  disabled,
  onCreate,
  onOpen,
  onRename,
  onDelete,
}) {
  const [editingChatId, setEditingChatId] = useState('');
  const [titleDraft, setTitleDraft] = useState('');

  function startRenaming(chat) {
    setEditingChatId(chat.id);
    setTitleDraft(chat.title);
  }

  async function saveTitle(event) {
    event.preventDefault();
    const saved = await onRename(editingChatId, titleDraft);
    if (saved) setEditingChatId('');
  }

  async function deleteChat(chat) {
    if (window.confirm(`Delete "${chat.title}"? This cannot be undone.`)) {
      await onDelete(chat.id);
    }
  }

  return (
    <aside className="sidebar" aria-label="Conversations">
      <div className="sidebar-heading">
        <div className="sidebar-brand">
          <span className="brand-mark" aria-hidden="true">✦</span>
          <span>Gemini Chat</span>
        </div>
        <button className="new-chat-button" type="button" onClick={onCreate} disabled={disabled}>
          <span aria-hidden="true">＋</span> New chat
        </button>
      </div>

      <p className="sidebar-section-label">Your chats</p>
      <nav className="chat-list">
        {chats.map((chat) => (
          <div
            className={`chat-row ${chat.id === activeChatId ? 'active' : ''}`}
            key={chat.id}
          >
            {editingChatId === chat.id ? (
              <form className="rename-form" onSubmit={saveTitle}>
                <input
                  aria-label="Conversation name"
                  autoFocus
                  maxLength={80}
                  value={titleDraft}
                  onChange={(event) => setTitleDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Escape') setEditingChatId('');
                  }}
                />
                <button type="submit" disabled={disabled}>Save</button>
              </form>
            ) : (
              <>
                <button
                  className="chat-open-button"
                  type="button"
                  onClick={() => onOpen(chat.id)}
                  disabled={disabled}
                  aria-current={chat.id === activeChatId ? 'page' : undefined}
                >
                  <span className="chat-icon" aria-hidden="true">◷</span>
                  <span className="chat-title">{chat.title}</span>
                </button>
                <div className="chat-actions">
                  <button
                    type="button"
                    aria-label={`Rename ${chat.title}`}
                    title="Rename chat"
                    onClick={() => startRenaming(chat)}
                    disabled={disabled}
                  >
                    ✎
                  </button>
                  <button
                    type="button"
                    aria-label={`Delete ${chat.title}`}
                    title="Delete chat"
                    onClick={() => deleteChat(chat)}
                    disabled={disabled}
                  >
                    ×
                  </button>
                </div>
              </>
            )}
          </div>
        ))}
        {chats.length === 0 && <p className="empty-chat-list">Your conversations will appear here.</p>}
      </nav>

      <div className="sidebar-footer">Private conversations, saved to your database</div>
    </aside>
  );
}
