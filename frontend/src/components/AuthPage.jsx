import { Link } from 'react-router'
import Brand from './Brand'
import { ThemeToggle } from './ThemeContext'

function AuthPage({ children }) {
  return (
    <main className="auth-page min-h-screen">
      <header className="auth-header">
        <Brand />
        <div className="auth-header-actions"><ThemeToggle /><Link className="back-link" to="/">Back to home</Link></div>
      </header>
      <section className="auth-card">{children}</section>
      <p className="auth-footer">Inventory &amp; Stock Control</p>
    </main>
  )
}

export default AuthPage
