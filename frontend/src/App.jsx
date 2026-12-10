import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import HomePage from './pages/HomePage'
import LoginPage from './pages/LoginPage'
import SignupPage from './pages/SignupPage'
import OverviewPage from './pages/OverviewPage'
import ItemsPage from './pages/ItemsPage'
import ItemDetailPage from './pages/ItemDetailPage'
import MovementPage from './pages/MovementPage'
import LocationsTeamPage from './pages/LocationsTeamPage'
import AlertsPage from './pages/AlertsPage'
import { ManagerOnly, WorkspaceLayout } from './components/WorkspaceLayout'
import './workspace.css'
import './App.css'
import { ThemeProvider } from './components/ThemeContext'
import { ToastProvider } from './components/ToastContext'
import './theme.css'
import './experience.css'
import './responsive.css'

function App() {
  return (
    <ThemeProvider>
    <ToastProvider>
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/signup" element={<SignupPage />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/dashboard" element={<WorkspaceLayout />}>
          <Route index element={<OverviewPage />} />
          <Route path="items" element={<ItemsPage />} />
          <Route path="items/:itemId" element={<ItemDetailPage />} />
          <Route path="move" element={<MovementPage />} />
          <Route path="alerts" element={<ManagerOnly><AlertsPage /></ManagerOnly>} />
          <Route path="locations" element={<ManagerOnly><LocationsTeamPage /></ManagerOnly>} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
    </ToastProvider>
    </ThemeProvider>
  )
}

export default App
