export default function AuthScreen({ mode, email, error, onGoogleSignIn, onSignOut }) {
  return (
    <main className="auth-screen">
      <section className="auth-card">
        <div className="auth-brand">
          <div className="logo-icon">P</div>
          <div><strong>PRAMANA</strong><span>Clinical trial operations</span></div>
        </div>
        <div className="auth-rule" />

        {mode === 'loading' && <div className="auth-content"><span className="auth-spinner" /><h1>Checking your session</h1><p>Connecting to your secure workspace.</p></div>}
        {mode === 'config' && <div className="auth-content"><span className="auth-icon">!</span><h1>Authentication setup needed</h1><p>Add your Firebase web app settings to the frontend environment, then restart the app.</p></div>}
        {mode === 'sign-in' && <div className="auth-content"><span className="auth-kicker">SECURE WORKSPACE</span><h1>Sign in to PRAMANA</h1><p>Use your approved Google account to continue to your role-based workspace.</p><button className="google-button" onClick={onGoogleSignIn}><span className="google-g">G</span>Continue with Google</button>{error && <div className="auth-error" role="alert">{error}</div>}</div>}
        {mode === 'role-missing' && <div className="auth-content"><span className="auth-icon">i</span><h1>Workspace access not assigned</h1><p>{email || 'Your account'} is signed in, but has no PRAMANA role yet. Ask a workspace administrator to assign your role.</p><button className="auth-secondary" onClick={onSignOut}>Sign out</button></div>}
        {mode === 'error' && <div className="auth-content"><span className="auth-icon">!</span><h1>Could not start sign-in</h1><p>{error || 'Check the Firebase settings and try again.'}</p><button className="auth-secondary" onClick={onGoogleSignIn}>Try again</button></div>}

        <p className="auth-footnote">Access is assigned by your workspace administrator.</p>
      </section>
      <div className="auth-side-note"><span>PRAMANA · SIH 2026</span><p>One workspace for study oversight, ethics milestones, and safety operations.</p></div>
    </main>
  );
}
