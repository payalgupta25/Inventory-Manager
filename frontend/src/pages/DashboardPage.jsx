import { useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router'
import Brand from '../components/Brand'
import { clearToken, getCurrentUser, getToken, logoutAccount } from '../api'

function DashboardPage() {
  const navigate = useNavigate()
  const token = getToken()
  const [user, setUser] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!token) return

    getCurrentUser(token)
      .then((result) => setUser(result.user))
      .catch(() => {
        clearToken()
        navigate('/login', { replace: true })
      })
  }, [navigate, token])

  async function handleLogout() {
    setError('')

    try {
      await logoutAccount(token)
      clearToken()
      navigate('/', { replace: true })
    } catch (requestError) {
      setError(requestError.message)
    }
  }

  if (!token) return <Navigate to="/login" replace />

  return (
    <main className="dashboard-page min-h-screen">
      <header className="dashboard-header">
        <Brand />
        <button className="button button-outline" type="button" onClick={handleLogout}>Sign out</button>
      </header>
      <section className="dashboard-content">
        <p className="eyebrow">YOUR WORKSPACE</p>
        <h1>Dashboard</h1>
        {user && <p className="dashboard-welcome">Welcome, {user.name}.</p>}
        {error && <div className="form-message error-message" role="alert">{error}</div>}
      </section>
    </main>
  )
}

export default DashboardPage
