import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, NavLink, Navigate, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router'
import { clearToken, getCurrentUser, getLowStockAlerts, getToken, logoutAccount } from '../api'
import Brand from './Brand'
import Icon from './Icon'
import { ThemeToggle } from './ThemeContext'
import AlertSoundToggle, { isAlertSoundEnabled, playAlertSound } from './AlertSound'
import AskStockroom from './AskStockroom'
import { useToast } from './ToastContext'

const MIN_WORKSPACE_LOADER_MS = 750

function LoadingWorkspace() {
  return (
    <main className="workspace-loading stockroom-loading-screen" aria-busy="true" aria-live="polite">
      <div className="stockroom-loader-mark"><Icon name="package" size={20} /></div>
      <svg className="stockroom-loader-scene" viewBox="0 0 280 190" role="img" aria-label="A stock box opening and filling on a trolley">
        <path className="loader-ground" d="M35 158h216" />
        <g className="loader-trolley-motion">
          <path className="loader-trolley-handle" d="m205 134 38-69h13" />
          <path className="loader-trolley-base" d="M63 137h144l-7 13H75z" />
          <circle className="loader-wheel" cx="91" cy="157" r="8" />
          <circle className="loader-wheel-inner" cx="91" cy="157" r="2.5" />
          <circle className="loader-wheel" cx="187" cy="157" r="8" />
          <circle className="loader-wheel-inner" cx="187" cy="157" r="2.5" />
          <g className="loader-open-box">
            <path className="loader-box-back" d="m79 87 48-24 48 24-48 24z" />
            <g className="loader-box-items">
              <rect x="105" y="66" width="15" height="25" rx="2" />
              <rect x="124" y="56" width="17" height="35" rx="2" />
              <rect x="145" y="69" width="14" height="22" rx="2" />
            </g>
            <path className="loader-box-left" d="M79 87v43l48 25v-44z" />
            <path className="loader-box-right" d="M175 87v43l-48 25v-44z" />
            <path className="loader-box-flap loader-box-flap-left" d="m79 87 8-31 40 20v35z" />
            <path className="loader-box-flap loader-box-flap-right" d="m175 87-8-31-40 20v35z" />
          </g>
          <g className="loader-small-box">
            <path d="m166 105 21-11 22 11-22 11z" />
            <path d="M166 105v25l21 11v-25z" />
            <path d="M209 105v25l-22 11v-25z" />
          </g>
        </g>
        <path className="loader-sparkle" d="m65 75 3 7 7 3-7 3-3 7-3-7-7-3 7-3z" />
        <path className="loader-sparkle loader-sparkle-two" d="m215 45 2 5 5 2-5 2-2 5-2-5-5-2 5-2z" />
      </svg>
      <div className="stockroom-loader-copy"><strong>Opening your stockroom…</strong><span>Getting your shelves ready</span></div>
    </main>
  )
}

export function WorkspaceLayout() {
  const toast = useToast()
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
    const startedAt = Date.now()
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
      const remainingLoaderTime = MIN_WORKSPACE_LOADER_MS - (Date.now() - startedAt)
      if (remainingLoaderTime > 0) {
        await new Promise((resolve) => window.setTimeout(resolve, remainingLoaderTime))
      }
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
    // Let the first screen's main request get a turn on the small database
    // pool before starting the manager-only alert scan.
    const initialRefresh = window.setTimeout(refresh, 1500)
    const timer = window.setInterval(refresh, 60_000)
    window.addEventListener('stockroom-alert-count', updateFromPage)
    return () => {
      live = false
      window.clearTimeout(initialRefresh)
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
      toast('You’ve been signed out.')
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
            {user.role === 'MANAGER' && <NavLink className={({ isActive }) => `topbar-alert-link${isActive ? ' active' : ''}`} to="/dashboard/alerts" aria-label={`Low-stock alerts${alertCount ? `, ${alertCount} active` : ''}`} title={`Low-stock alerts${alertCount ? ` (${alertCount})` : ''}`}>
              <Icon name="bell" size={18} />{alertCount > 0 && <span className="topbar-alert-badge" aria-hidden="true">{alertCount > 99 ? '99+' : alertCount}</span>}
            </NavLink>}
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
      <AskStockroom user={user} />
    </div>
  )
}

export function ManagerOnly({ children }) {
  const { user } = useOutletContext()
  return user?.role === 'MANAGER' ? children : (
    <section className="access-denied"><span className="eyebrow">MANAGER AREA</span><h1>This space is for your manager.</h1><Link className="button button-outline" to="/dashboard">Back to your stockroom</Link></section>
  )
}
