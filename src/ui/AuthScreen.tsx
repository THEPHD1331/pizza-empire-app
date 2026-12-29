import { useState, type FormEvent } from 'react'
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth'
import { ArrowRight, LoaderCircle, LockKeyhole, Mail, UserRound } from 'lucide-react'
import { auth } from '../../firebase'
import { cloudSaves } from '../persistence/cloudRepository'
import { initialState } from '../simulation/core/initial'
import { capture, defaultPreferences } from '../persistence/record'

type AuthMode = 'sign-in' | 'create-account'

export function AuthScreen({ onGuest }: { onGuest: () => void }) {
  const [mode, setMode] = useState<AuthMode>('sign-in')
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const creating = mode === 'create-account'

  function messageFor(error: unknown) {
    const code = error && typeof error === 'object' && 'code' in error
      ? String(error.code)
      : ''
    if (code === 'auth/invalid-credential' || code === 'auth/wrong-password' || code === 'auth/user-not-found')
      return 'That email or password is not correct.'
    if (code === 'auth/email-already-in-use') return 'An account already uses that email.'
    if (code === 'auth/invalid-email') return 'Enter a valid email address.'
    if (code === 'auth/weak-password') return 'Choose a password with at least 6 characters.'
    if (code === 'auth/too-many-requests') return 'Too many attempts. Please wait a moment and try again.'
    return 'We could not complete that request. Please try again.'
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!auth) {
      setError('Account access is unavailable. You can still play as a guest.')
      return
    }
    const cleanEmail = email.trim()
    const cleanUsername = username.trim()
    if (creating && cleanUsername.length < 2) {
      setError('Choose a username with at least 2 characters.')
      return
    }
    setError('')
    setSubmitting(true)
    try {
      if (creating) {
        const credential = await createUserWithEmailAndPassword(auth, cleanEmail, password)
        await updateProfile(credential.user, { displayName: cleanUsername })
        await cloudSaves.saveProfile(credential.user.uid, cleanUsername, cleanEmail,
          capture(initialState(), { ...defaultPreferences }, 1))
      } else {
        await signInWithEmailAndPassword(auth, cleanEmail, password)
      }
    } catch (submitError) {
      setError(messageFor(submitError))
    } finally {
      setSubmitting(false)
    }
  }

  function switchMode(nextMode: AuthMode) {
    setMode(nextMode)
    setError('')
  }

  return (
    <main className="auth-shell">
      <section className={'auth-card ' + (creating ? 'is-creating' : 'is-signing-in')} aria-labelledby="auth-title">
        <div className="auth-art" aria-hidden="true">
          <span>✦</span>
          <img src="/slice.svg" alt="" />
          <span>✧</span>
        </div>
        <div className="auth-content">
          <div>
            <span className="welcome-eyebrow">Pizza Empire</span>
            <h1 id="auth-title">Your pizzeria awaits</h1>
            <p className="auth-intro">Save your progress with an account, or jump straight into the kitchen.</p>
          </div>
          <div className="auth-tabs" role="tablist" aria-label="Account access">
            <button type="button" role="tab" aria-selected={!creating} className={!creating ? 'active' : ''} onClick={() => switchMode('sign-in')}>Sign in</button>
            <button type="button" role="tab" aria-selected={creating} className={creating ? 'active' : ''} onClick={() => switchMode('create-account')}>Create account</button>
          </div>
          <form className="auth-form" key={mode} onSubmit={submit}>
            {creating && (
              <label>
                Username
                <span className="auth-input">
                  <UserRound aria-hidden="true" />
                  <input required minLength={2} maxLength={24} autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Chef Olive" />
                </span>
              </label>
            )}
            <label>
              Email
              <span className="auth-input">
                <Mail aria-hidden="true" />
                <input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" />
              </span>
            </label>
            <label>
              Password
              <span className="auth-input">
                <LockKeyhole aria-hidden="true" />
                <input required minLength={6} type="password" autoComplete={creating ? 'new-password' : 'current-password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 6 characters" />
              </span>
            </label>
            {error && <p className="auth-error" role="alert">{error}</p>}
            <button className="auth-submit" type="submit" disabled={submitting}>
              <span className="auth-submit-content" key={submitting ? 'working' : mode}>
                {submitting ? <LoaderCircle className="spin" aria-hidden="true" /> : <ArrowRight aria-hidden="true" />}
                {submitting ? 'Working...' : creating ? 'Create account' : 'Sign in'}
              </span>
            </button>
          </form>
          <div className="auth-divider"><span>or</span></div>
          <button className="auth-guest" type="button" onClick={onGuest}>Continue as guest</button>
          <small className="auth-note">Play as guest · Progress saves on this device</small>
        </div>
      </section>
    </main>
  )
}
