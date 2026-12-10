import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import AuthPage from '../components/AuthPage'
import PasswordToggle from '../components/PasswordToggle'
import { loginAccount, saveToken } from '../api'
import { useToast } from '../components/ToastContext'

function LoginPage() {
  const navigate = useNavigate()
  const toast = useToast()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    setError('')
    setLoading(true)

    try {
      const result = await loginAccount(email, password)
      saveToken(result.token)
      toast('You’re signed in. Welcome back.')
      navigate('/dashboard')
    } catch (requestError) {
      setError(requestError.message)
    } finally {
      setLoading(false)
    }
  }

  return (
    <AuthPage>
      <p className="eyebrow">WELCOME BACK</p>
      <h1>Sign in</h1>
      <p className="auth-intro">Pick up where you left off.</p>

      {error && <div className="form-message error-message" role="alert">{error}</div>}

      <form className="auth-form" onSubmit={handleSubmit}>
        <label htmlFor="login-email">Email address</label>
        <input
          id="login-email"
          name="email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />

        <label htmlFor="login-password">Password</label>
        <div className="password-field">
          <input
            id="login-password"
            name="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            required
          />
          <PasswordToggle
            visible={showPassword}
            onClick={() => setShowPassword(!showPassword)}
          />
        </div>

        <button className="button button-green form-submit" type="submit" disabled={loading}>
          {loading ? 'Signing in...' : 'Sign in'}
        </button>
      </form>

      <p className="auth-switch">New to Stockroom? <Link to="/signup">Create an account</Link></p>
    </AuthPage>
  )
}

export default LoginPage
