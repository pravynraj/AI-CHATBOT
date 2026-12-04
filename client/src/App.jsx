import { useEffect, useRef, useState } from 'react';
import { jsonRequest, requestJson } from './api.js';
import AuthScreen from './AuthScreen.jsx';
import ChatSidebar from './ChatSidebar.jsx';
import MarkdownMessage from './MarkdownMessage.jsx';

const MAX_MESSAGE_LENGTH = 8000;

async function readEventStream(response, onText) {
  if (!response.body) throw new Error('Streaming is not supported by this browser.');

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const handleEvents = (text) => {
    const events = text.split(/\r?\n\r?\n/);
    buffer = events.pop() || '';

    for (const eventText of events) {
      const eventName = eventText.match(/^event: (\w+)/m)?.[1];
      const data = eventText
        .split(/\r?\n/)
        .filter((line) => line.startsWith('data:'))
        .map((line) => line.slice(5).trim())
        .join('\n');
      if (!data) continue;

      const payload = JSON.parse(data);
      if (eventName === 'error') throw new Error(payload.error);
      if (payload.text) onText(payload.text);
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    buffer += decoder.decode(value, { stream: !done });
    handleEvents(done ? `${buffer}\n\n` : buffer);
    if (done) return;
  }
}

function getMessageId(message) {
  return message.id || message._id || crypto.randomUUID();
}

export default function App() {
  const [chats, setChats] = useState([]);
  const [activeChatId, setActiveChatId] = useState('');
  const [messages, setMessages] = useState([]);
  const [prompt, setPrompt] = useState('');
  const [error, setError] = useState('');
  const [sending, setSending] = useState(false);
  const [initializing, setInitializing] = useState(true);
  const [authBusy, setAuthBusy] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [user, setUser] = useState(null);
  const [csrfToken, setCsrfToken] = useState('');
  const [streamingMessageId, setStreamingMessageId] = useState('');
  const [theme, setTheme] = useState(() => (
    localStorage.getItem('gemini-chat-theme') === 'dark' ? 'dark' : 'light'
  ));
  const abortControllerRef = useRef(null);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('gemini-chat-theme', theme);
  }, [theme]);

  useEffect(() => {
    let active = true;

    async function initialize() {
      try {
        const csrf = await requestJson('/api/auth/csrf');
        if (!active) return;
        setCsrfToken(csrf.csrfToken);

        let session;
        try {
          session = await requestJson('/api/auth/me');
        } catch (sessionError) {
          if (sessionError.status === 401) return;
          throw sessionError;
        }

        if (!active) return;
        setUser(session.user);
        const chatList = await requestJson('/api/chats');
        if (!active) return;
        setChats(chatList);

        if (chatList.length > 0) {
          const conversation = await requestJson(`/api/chats/${chatList[0].id}`);
          if (!active) return;
          setActiveChatId(conversation.id);
          setMessages(conversation.messages.map((message) => ({ ...message, id: getMessageId(message) })));
        }
      } catch (loadError) {
        if (active) setError(loadError.message || 'The session could not be loaded.');
      } finally {
        if (active) setInitializing(false);
      }
    }

    initialize();
    return () => {
      active = false;
    };
  }, []);

  function clearChatState() {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setChats([]);
    setActiveChatId('');
    setMessages([]);
    setPrompt('');
    setSending(false);
    setStreamingMessageId('');
  }

  function handleRequestError(requestError, fallback) {
    if (requestError.status === 401) {
      clearChatState();
      setUser(null);
      setError('Your session expired. Please log in again.');
      setAuthMode('login');
      return;
    }
    setError(requestError.message || fallback);
  }

  async function authenticate({ email, password }) {
    setError('');
    setAuthBusy(true);
    try {
      const result = await requestJson(
        `/api/auth/${authMode}`,
        jsonRequest('POST', { email, password }),
        csrfToken,
      );
      setCsrfToken(result.csrfToken);
      setUser(result.user);

      const chatList = await requestJson('/api/chats', {}, result.csrfToken);
      setChats(chatList);
      if (chatList.length > 0) {
        const conversation = await requestJson(`/api/chats/${chatList[0].id}`);
        setActiveChatId(conversation.id);
        setMessages(conversation.messages.map((message) => ({ ...message, id: getMessageId(message) })));
      } else {
        setActiveChatId('');
        setMessages([]);
      }
    } catch (authError) {
      if (authError.status === 401) {
        setError(authError.message || 'Email or password is incorrect.');
      } else {
        handleRequestError(authError, 'Authentication failed.');
      }
    } finally {
      setAuthBusy(false);
      setInitializing(false);
    }
  }

  async function logout() {
    setError('');
    try {
      await requestJson('/api/auth/logout', { method: 'POST' }, csrfToken);
      clearChatState();
      setUser(null);
      setAuthMode('login');
      const csrf = await requestJson('/api/auth/csrf');
      setCsrfToken(csrf.csrfToken);
    } catch (logoutError) {
      handleRequestError(logoutError, 'You could not be logged out.');
    }
  }

  async function createChat() {
    setError('');
    try {
      const chat = await requestJson('/api/chats', { method: 'POST' }, csrfToken);
      setChats((current) => [chat, ...current]);
      setActiveChatId(chat.id);
      setMessages([]);
      setPrompt('');
    } catch (createError) {
      handleRequestError(createError, 'A new conversation could not be created.');
    }
  }

  async function openChat(chatId) {
    if (chatId === activeChatId) return;
    setError('');
    try {
      const conversation = await requestJson(`/api/chats/${chatId}`);
      setActiveChatId(conversation.id);
      setMessages(conversation.messages.map((message) => ({ ...message, id: getMessageId(message) })));
      setPrompt('');
    } catch (openError) {
      handleRequestError(openError, 'The conversation could not be opened.');
    }
  }

  async function renameChat(chatId, title) {
    setError('');
    try {
      const updatedChat = await requestJson(
        `/api/chats/${chatId}`,
        jsonRequest('PATCH', { title }),
        csrfToken,
      );
      setChats((current) => current.map((chat) => (chat.id === chatId ? updatedChat : chat)));
      return true;
    } catch (renameError) {
      handleRequestError(renameError, 'The conversation could not be renamed.');
      return false;
    }
  }

  async function deleteChat(chatId) {
    setError('');
    try {
      await requestJson(`/api/chats/${chatId}`, { method: 'DELETE' }, csrfToken);
      const remainingChats = chats.filter((chat) => chat.id !== chatId);
      setChats(remainingChats);

      if (activeChatId === chatId) {
        if (remainingChats.length > 0) {
          await openChat(remainingChats[0].id);
        } else {
          setActiveChatId('');
          setMessages([]);
        }
      }
    } catch (deleteError) {
      handleRequestError(deleteError, 'The conversation could not be deleted.');
    }
  }

  async function sendMessage(event) {
    event.preventDefault();
    const message = prompt.trim();
    if (!message || sending) return;
    if (!activeChatId) {
      setError('Create a conversation before sending a message.');
      return;
    }

    setPrompt('');
    setError('');
    setSending(true);
    const userId = crypto.randomUUID();
    const assistantId = crypto.randomUUID();
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setStreamingMessageId(assistantId);
    setMessages((current) => [
      ...current,
      { id: userId, role: 'user', content: message },
      { id: assistantId, role: 'assistant', content: '' },
    ]);

    try {
      const response = await fetch('/chat', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': csrfToken,
        },
        body: JSON.stringify({ chatId: activeChatId, message }),
        signal: controller.signal,
      });
      if (!response.ok) {
        const result = await response.json();
        const requestError = new Error(result.error || 'The request failed.');
        requestError.status = response.status;
        throw requestError;
      }

      await readEventStream(response, (text) => {
        setMessages((current) =>
          current.map((item) =>
            item.id === assistantId ? { ...item, content: item.content + text } : item,
          ),
        );
      });
      setChats((current) =>
        current.map((chat) =>
          chat.id === activeChatId && chat.title === 'New chat'
            ? { ...chat, title: message.slice(0, 40) }
            : chat,
        ),
      );
    } catch (requestError) {
      if (requestError.name === 'AbortError') {
        setMessages((current) =>
          current.filter((item) => item.id !== assistantId || item.content),
        );
      } else {
        handleRequestError(requestError, 'Something went wrong.');
        if (requestError.status !== 401) {
          setMessages((current) => current.filter((item) => item.id !== assistantId));
        }
      }
    } finally {
      if (abortControllerRef.current === controller) abortControllerRef.current = null;
      setStreamingMessageId('');
      setSending(false);
    }
  }

  function stopGenerating() {
    abortControllerRef.current?.abort();
  }

  if (initializing) {
    return <main className="auth-page"><p role="status">Loading your session...</p></main>;
  }

  if (!user) {
    return (
      <AuthScreen
        mode={authMode}
        onModeChange={(mode) => {
          setError('');
          setAuthMode(mode);
        }}
        onSubmit={authenticate}
        busy={authBusy}
        error={error}
      />
    );
  }

  const activeChat = chats.find((chat) => chat.id === activeChatId);

  return (
    <div className="app-layout">
      <ChatSidebar
        chats={chats}
        activeChatId={activeChatId}
        disabled={sending || authBusy}
        onCreate={createChat}
        onOpen={openChat}
        onRename={renameChat}
        onDelete={deleteChat}
      />
      <main className="app-shell">
        <header className="topbar">
          <div>
            <h1>{activeChat?.title || 'Your conversations'}</h1>
            <p>Ask a question, explore an idea, or start something new.</p>
          </div>
          <div className="user-actions">
            <span className="user-email">{user.email}</span>
            <button className="theme-toggle" type="button" onClick={logout}>Log out</button>
            <button
              className="theme-toggle"
              type="button"
              onClick={() => setTheme((current) => (current === 'light' ? 'dark' : 'light'))}
              aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} theme`}
            >
              <span aria-hidden="true">{theme === 'light' ? '☾' : '☀'}</span>
              {theme === 'light' ? 'Dark' : 'Light'}
            </button>
          </div>
        </header>

        <section className="conversation" aria-live="polite" aria-label="Conversation">
          {messages.length === 0 ? (
            <div className="welcome">
              <div className="welcome-icon" aria-hidden="true">✦</div>
              <h2>{activeChatId ? 'What can I help with?' : 'Start a conversation'}</h2>
              <p>{activeChatId ? 'Your next idea can start with a question.' : 'Create a new chat to get started.'}</p>
            </div>
          ) : (
            messages.map((message) => (
              <article className={`message ${message.role}`} key={message.id}>
                <div className="message-label">{message.role === 'user' ? 'You' : 'Gemini'}</div>
                <div className="message-content">
                  {message.role === 'assistant'
                    ? (
                      <>
                        <MarkdownMessage content={message.content} />
                        {sending && message.id === streamingMessageId && (
                          message.content
                            ? <span className="stream-caret" aria-label="Generating response" />
                            : <p className="thinking-indicator" role="status">Gemini is thinking<span>...</span></p>
                        )}
                      </>
                    )
                    : message.content}
                </div>
              </article>
            ))
          )}
        </section>

        <div className="composer-wrap">
          {error && <p className="error-message" role="alert">{error}</p>}
          <form className="composer" onSubmit={sendMessage}>
            <label className="visually-hidden" htmlFor="prompt">Message Gemini</label>
            <textarea
              id="prompt"
              value={prompt}
              onChange={(event) => setPrompt(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && !event.shiftKey) {
                  event.preventDefault();
                  event.currentTarget.form.requestSubmit();
                }
              }}
              placeholder={activeChatId ? 'Message Gemini...' : 'Create a chat to begin...'}
              maxLength={MAX_MESSAGE_LENGTH}
              rows={1}
              disabled={sending || !activeChatId}
            />
            {sending ? (
              <button
                className="stop-button"
                type="button"
                onClick={stopGenerating}
                aria-label="Stop generating"
                title="Stop generating"
              >
                ■
              </button>
            ) : (
              <button type="submit" disabled={!prompt.trim() || !activeChatId} aria-label="Send message">
                ↑
              </button>
            )}
          </form>
          <p className="composer-hint">
            Enter to send · Shift + Enter for a new line · {prompt.length}/{MAX_MESSAGE_LENGTH}
          </p>
        </div>
      </main>
    </div>
  );
}
