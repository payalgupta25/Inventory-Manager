import { useCallback, useEffect, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router'
import { clearToken, getCurrentUser, getToken, logoutAccount } from '../api'
import Brand from './Brand'
import Icon from './Icon'
import { ThemeToggle } from './ThemeContext'

function LoadingWorkspace() {
  return <main className="workspace-loading"><span className="loading-orb" /><p>Opening your stockroom…</p></main>
}

export function WorkspaceLayout() {
  const navigate = useNavigate()
  const location = useLocation()
  const token = getToken()
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(Boolean(token))
  const [loadError, setLoadError] = useState('')

  const loadUser = useCallback(async () => {
    if (!token) return
    setLoading(true)
    setLoadError('')
    try {
      const result = await getCurrentUser(token)
      setUser(result.user)
    } catch (error) {
      if (error.status === 401) {
        clearToken()
        navigate('/login', { replace: true, state: { from: location.pathname } })
      } else {
        setLoadError(error.message || 'We could not reach your account right now.')
      }
    } finally {
      setLoading(false)
    }
  }, [location.pathname, navigate, token])

  useEffect(() => { loadUser() }, [loadUser])

  async function handleLogout() {
    try {
      await logoutAccount(token)
    } catch {
      // Clear the local session even when the sleeping free service cannot respond.
    } finally {
      clearToken()
      navigate('/', { replace: true })
    }
  }

  if (!token) return <Navigate to="/login" replace />
  if (loading) return <LoadingWorkspace />
  if (!user) {
    return (
      <main className="workspace-loading">
        <div className="workspace-error-card">
          <span className="eyebrow">CONNECTION PAUSED</span>
          <h1>Your stockroom is taking a moment.</h1>
          <p>{loadError || 'The service may be waking up. Try again in a little while.'}</p>
          <button className="button button-green" onClick={loadUser} type="button">Try again</button>
          <button className="quiet-action" onClick={handleLogout} type="button">Sign out</button>
        </div>
      </main>
    )
  }

  const managerLinks = [
    { to: '/dashboard', label: 'Overview', icon: 'home', end: true },
    { to: '/dashboard/items', label: 'Items', icon: 'items' },
    { to: '/dashboard/locations', label: 'Locations & team', icon: 'team' },
  ]
  const staffLinks = [
    { to: '/dashboard', label: 'My stockroom', icon: 'home', end: true },
    { to: '/dashboard/items', label: 'Find an item', icon: 'items' },
  ]
  const links = user.role === 'MANAGER' ? managerLinks : staffLinks
  const title = location.pathname.includes('/locations')
    ? 'Locations & team'
    : location.pathname.includes('/items/') ? 'Item details'
      : location.pathname.includes('/items') ? 'Items'
        : location.pathname.includes('/move') ? 'Record stock'
          : location.pathname.includes('/activity') ? 'Recent activity'
            : user.role === 'MANAGER' ? 'Overview' : 'My stockroom'

  return (
    <div className="workspace-shell">
      <aside className="workspace-sidebar">
        <div className="sidebar-brand"><Brand /></div>
        <div className="sidebar-label">WORKSPACE</div>
        <nav className="sidebar-nav" aria-label="Workspace navigation">
          {links.map((link) => (
            <NavLink key={link.to} end={link.end} to={link.to} className={({ isActive }) => `sidebar-link${isActive ? ' active' : ''}`}>
              <Icon name={link.icon} />
              <span>{link.label}</span>
            </NavLink>
          ))}
          <NavLink to="/dashboard/move" className={({ isActive }) => `sidebar-link sidebar-link-action${isActive ? ' active' : ''}`}>
            <Icon name="movement" />
            <span>Record stock</span>
            <span className="sidebar-link-arrow">↗</span>
          </NavLink>
        </nav>

        <div className="sidebar-note">
          <span className="sidebar-note-icon"><Icon name="check" size={16} /></span>
          <div><strong>Every move, remembered.</strong><span>Stock changes stay in the ledger.</span></div>
        </div>

        <div className="sidebar-user">
          <span className="avatar">{user.name.split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</span>
          <span className="sidebar-user-copy"><strong>{user.name}</strong><span>{user.role === 'MANAGER' ? 'Inventory manager' : 'Warehouse staff'}</span></span>
          <button className="icon-button sidebar-signout" type="button" onClick={handleLogout} aria-label="Sign out" title="Sign out"><Icon name="logout" size={17} /></button>
        </div>
      </aside>

      <div className="workspace-main">
        <header className="workspace-topbar">
          <div className="topbar-context"><span className="topbar-overline">STOCKROOM</span><span className="topbar-divider">/</span><span>{title}</span></div>
          <div className="topbar-actions">
            <ThemeToggle />
            <span className={`role-pill ${user.role === 'MANAGER' ? 'role-manager' : 'role-staff'}`}>
              <span className="role-dot" />{user.role === 'MANAGER' ? 'Manager' : 'Staff'}
            </span>
            <span className="topbar-name">{user.name}</span>
          </div>
        </header>
        <main className="workspace-content">
          <Outlet context={{ user }} />
        </main>
        <footer className="workspace-footer"><span>Stockroom</span><span>Changes are recorded as they happen.</span></footer>
      </div>
    </div>
  )
}

export function ManagerOnly({ children }) {
  const { user } = useOutletContext()
  return user?.role === 'MANAGER' ? children : (
    <section className="access-denied"><span className="eyebrow">MANAGER AREA</span><h1>This space is for your manager.</h1><Link className="button button-outline" to="/dashboard">Back to your stockroom</Link></section>
  )
}
