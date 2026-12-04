import { useState } from 'react';

export default function AuthScreen({ mode, onModeChange, onSubmit, busy, error }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const isSignup = mode === 'signup';

  function submit(event) {
    event.preventDefault();
    onSubmit({ email, password });
  }

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <div className="brand-mark auth-brand-mark" aria-hidden="true">✦</div>
        <h1 id="auth-title">{isSignup ? 'Create your account' : 'Welcome back'}</h1>
        <p className="auth-subtitle">
          {isSignup ? 'Sign up to save your conversations.' : 'Log in to continue to your chats.'}
        </p>

        {error && <p className="auth-error" role="alert">{error}</p>}

        <form className="auth-form" onSubmit={submit}>
          <label htmlFor="auth-email">Email</label>
          <input
            id="auth-email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            disabled={busy}
          />
          <label htmlFor="auth-password">Password</label>
          <input
            id="auth-password"
            type="password"
            autoComplete={isSignup ? 'new-password' : 'current-password'}
            required
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            disabled={busy}
          />
          {isSignup && <p className="password-hint">Use at least 8 characters (up to 72 UTF-8 bytes).</p>}
          <button type="submit" disabled={busy}>
            {busy ? 'Please wait...' : isSignup ? 'Create account' : 'Log in'}
          </button>
        </form>

        <p className="auth-switch">
          {isSignup ? 'Already have an account?' : 'New to Gemini Chat?'}{' '}
          <button type="button" onClick={() => onModeChange(isSignup ? 'login' : 'signup')} disabled={busy}>
            {isSignup ? 'Log in' : 'Create an account'}
          </button>
        </p>
      </section>
    </main>
  );
}
