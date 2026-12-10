import { useState } from 'react'
import { Link } from 'react-router'
import AuthPage from '../components/AuthPage'
import PasswordToggle from '../components/PasswordToggle'
import { registerAccount } from '../api'
import { useToast } from '../components/ToastContext'

function SignupPage() {
  const toast = useToast()
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setMessage('')
    setLoading(true)

    try {
      await registerAccount(name, email, password)
      setMessage('Your account is ready. Sign in to continue.')
      toast('Account created. You can sign in now.')
      setName('')
      setEmail('')
      setPassword('')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthPage>
      <p className="eyebrow">A FRESH START</p>
      <h1>Create your account</h1>
      <p className="auth-intro">Set up your account to get started.</p>

      {message && (
        <div className="form-message success-message" role="status">
          {message} <Link to="/login">Sign in</Link>
        </div>
      )}
      {error && <div className="form-message error-message" role="alert">{error}</div>}

      <form className="auth-form" onSubmit={handleSubmit}>
        <label htmlFor="signup-name">Your name</label>
        <input
          id="signup-name"
          name="name"
          type="text"
          autoComplete="name"
          value={name}
          onChange={(event) => setName(event.target.value)}
          minLength={2}
          maxLength={80}
          required
        />

        <label htmlFor="signup-email">Email address</label>
        <input
          id="signup-email"
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />

        <label htmlFor="signup-password">Password</label>
        <div className="password-field">
          <input
            id="signup-password"
            name="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="new-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            minLength={12}
            required
          />
          <PasswordToggle
            visible={showPassword}
            onClick={() => setShowPassword(!showPassword)}
          />
        </div>
        <p className="field-note">Use at least 12 characters.</p>

        <button className="button button-green form-submit" type="submit" disabled={loading}>
          {loading ? 'Creating account...' : 'Create account'}
        </button>
      </form>

      <p className="auth-switch">Already have an account? <Link to="/login">Sign in</Link></p>
    </AuthPage>
  )
}

export default SignupPage
