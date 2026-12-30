import { StrictMode, Suspense, lazy } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App.jsx'
import './styles/portfolio.css'

// eslint-disable-next-line react-refresh/only-export-components
const AnalyticsDashboard = lazy(() =>
  import('./components/AnalyticsDashboard.jsx').then((mod) => ({
    default: mod.AnalyticsDashboard,
  }))
)

const isAnalyticsRoute =
  typeof window !== 'undefined' && /^\/analytics(\/|$)/i.test(window.location.pathname)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    {isAnalyticsRoute ? (
      <Suspense fallback={null}>
        <AnalyticsDashboard />
      </Suspense>
    ) : (
      <App />
    )}
  </StrictMode>
)
