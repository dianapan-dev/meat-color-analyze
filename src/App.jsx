import { useState } from 'react'
import Login from './pages/Login'
import Calibration from './pages/Calibration'
import Annotation from './pages/Annotation'

function App() {
  const [page, setPage] = useState('login')
  const [user, setUser] = useState(null)

  function handleLogout() {
    setUser(null)
    setPage('login')
  }

  if (page === 'login') return <Login onLogin={(u) => { setUser(u); setPage('calibration') }} />
  if (page === 'calibration') return <Calibration user={user} onLogout={handleLogout} onContinue={() => setPage('annotation')} />
  if (page === 'annotation') return <Annotation user={user} onLogout={handleLogout} />
}

export default App