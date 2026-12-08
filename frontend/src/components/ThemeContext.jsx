import { createContext, useContext, useEffect, useState } from 'react'
import Icon from './Icon'

const ThemeContext = createContext(null)

export function ThemeProvider({ children }) {
  const [theme, setTheme] = useState(() => {
    try {
      return localStorage.getItem('stockroom-theme') === 'dark' ? 'dark' : 'light'
    } catch {
      return 'light'
    }
  })

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    document.documentElement.style.colorScheme = theme
    try { localStorage.setItem('stockroom-theme', theme) } catch { /* Storage can be unavailable in private browsing. */ }
  }, [theme])

  return <ThemeContext.Provider value={{ theme, toggleTheme: () => setTheme((current) => current === 'dark' ? 'light' : 'dark') }}>{children}</ThemeContext.Provider>
}

export function ThemeToggle() {
  const { theme, toggleTheme } = useContext(ThemeContext)
  const nextTheme = theme === 'dark' ? 'light' : 'dark'
  return (
    <button className="theme-toggle" type="button" onClick={toggleTheme} aria-label={`Switch to ${nextTheme} mode`} title={`Switch to ${nextTheme} mode`}>
      <Icon name={theme === 'dark' ? 'sun' : 'moon'} size={16} />
      <span>{theme === 'dark' ? 'Light' : 'Dark'} mode</span>
    </button>
  )
}
