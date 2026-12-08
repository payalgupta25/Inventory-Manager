import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router'
import { clearToken, getCurrentUser, getLowStockAlerts, getToken, logoutAccount } from '../api'
import Brand from './Brand'
import Icon from './Icon'
import { ThemeToggle } from './ThemeContext'
import AlertSoundToggle, { isAlertSoundEnabled, playAlertSound } from './AlertSound'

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
  const [alertCount, setAlertCount] = useState(0)
  const faviconHref = useRef(null)
  const activeAlertKeys = useRef(null)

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

  useEffect(() => {
    const icon = document.querySelector('link[rel~="icon"]')
    faviconHref.current = icon?.href ?? null
    return () => {
      document.title = 'Stockroom'
      if (icon && faviconHref.current) icon.href = faviconHref.current
    }
  }, [])

  useEffect(() => {
    if (user?.role !== 'MANAGER') {
      setAlertCount(0)
      return undefined
    }
    let live = true
    const applySnapshot = (result) => {
      const keys = new Set(result.alerts.map((alert) => `${alert.itemId}:${alert.locationId}`))
      const previous = activeAlertKeys.current
      if (previous && isAlertSoundEnabled(user.id) && [...keys].some((key) => !previous.has(key))) playAlertSound()
      activeAlertKeys.current = keys
      setAlertCount(result.count)
    }
    const refresh = () => getLowStockAlerts().then((result) => { if (live) applySnapshot(result) }).catch(() => {})
    const updateFromPage = (event) => {
      if (Array.isArray(event.detail?.alerts)) applySnapshot(event.detail)
      else setAlertCount(Number(event.detail) || 0)
    }
    refresh()
    const timer = window.setInterval(refresh, 60_000)
    window.addEventListener('stockroom-alert-count', updateFromPage)
    return () => {
      live = false
      window.clearInterval(timer)
      window.removeEventListener('stockroom-alert-count', updateFromPage)
    }
  }, [user?.id, user?.role])

  useEffect(() => {
    const isManager = user?.role === 'MANAGER'
    document.title = isManager && alertCount > 0 ? `(${alertCount}) Stockroom` : 'Stockroom'
    const icon = document.querySelector('link[rel~="icon"]')
    if (icon && isManager && alertCount > 0) {
      const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect x="4" y="4" width="56" height="56" rx="18" fill="#285d49"/><path d="M32 15 49 25v18L32 53 15 43V25l17-10Z" fill="none" stroke="#f4f4e8" stroke-width="4"/><circle cx="50" cy="14" r="11" fill="#df584d" stroke="#fffefa" stroke-width="3"/></svg>'
      icon.href = `data:image/svg+xml,${encodeURIComponent(svg)}`
    } else if (icon && faviconHref.current) icon.href = faviconHref.current
  }, [user?.role, alertCount])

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
    { to: '/dashboard/alerts', label: 'Alerts', icon: 'bell', count: alertCount },
    { to: '/dashboard/locations', label: 'Locations & team', icon: 'team' },
  ]
  const staffLinks = [
    { to: '/dashboard', label: 'My stockroom', icon: 'home', end: true },
    { to: '/dashboard/items', label: 'Find an item', icon: 'items' },
  ]
  const links = user.role === 'MANAGER' ? managerLinks : staffLinks
  const title = location.pathname.includes('/locations')
    ? 'Locations & team'
    : location.pathname.includes('/alerts') ? 'Low stock alerts'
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
              {link.count > 0 && <span className="sidebar-alert-count">{link.count > 99 ? '99+' : link.count}</span>}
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
            {user.role === 'MANAGER' && <AlertSoundToggle userId={user.id} />}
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
