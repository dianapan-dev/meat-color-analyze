import { useState } from 'react'
import { supabase } from './supabase'
import Login from './pages/Login'
import Calibration from './pages/Calibration'
import Annotation from './pages/Annotation'

function App() {
  const [page, setPage] = useState('login')
  const [user, setUser] = useState(null)
  const [calibration, setCalibration] = useState({
    redGain: 0, greenGain: 0, blueGain: 0,
    saturation: 100, brightness: 100, contrast: 100
  })

  async function handleLogin(username) {
    setUser(username)

    // Load saved calibration for this user
    try {
      const { data } = await supabase
        .from('calibrations')
        .select('*')
        .eq('user_name', username)
        .single()

      if (data) {
        setCalibration({
          redGain: data.red_gain,
          greenGain: data.green_gain,
          blueGain: data.blue_gain,
          saturation: data.saturation,
          brightness: data.brightness,
          contrast: data.contrast,
        })
      }
    } catch {
      // No saved calibration yet, use defaults
    }
    setPage('calibration')
  }

  function handleLogout() {
    setUser(null)
    setPage('login')
  }

  if (page === 'login') return (
    <Login onLogin={handleLogin} />
  )
  if (page === 'calibration') return (
    <Calibration
      user={user}
      onLogout={handleLogout}
      calibration={calibration}
      onContinue={(settings) => {
        setCalibration(settings)
        setPage('annotation')
      }}
    />
  )
  if (page === 'annotation') return (
    <Annotation
      user={user}
      onLogout={handleLogout}
      calibration={calibration}
      onRecalibrate={() => setPage('calibration')}
    />
  )
}

export default App