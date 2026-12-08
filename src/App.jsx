import { useState } from 'react'
import { supabase } from './supabase'
import Login from './pages/Login'
import Calibration from './pages/Calibration'
import Evaluation from './pages/Evaluation'
import Annotation from './pages/Annotation'

const TOTAL_IMAGES = 8

function App() {
  const [page, setPage] = useState('login')
  const [user, setUser] = useState(null)
  const [calibration, setCalibration] = useState({
    redGain: 0, greenGain: 0, blueGain: 0,
    saturation: 100, brightness: 100, contrast: 100
  })
  const [annotatingIndex, setAnnotatingIndex] = useState(0)
  const [evaluationId, setEvaluationId] = useState(null)

  async function handleLogin(username) {
    setUser(username)
    try {
      const { data } = await supabase.from('calibrations').select('*').eq('user_name', username).single()
      if (data) setCalibration({
        redGain: data.red_gain, greenGain: data.green_gain, blueGain: data.blue_gain,
        saturation: data.saturation, brightness: data.brightness, contrast: data.contrast
      })
    } catch {}
    setPage('calibration')
  }

  function handleLogout() { setUser(null); setPage('login') }

  function handleAnnotate(imageIndex, evalId) {
    setAnnotatingIndex(imageIndex)
    setEvaluationId(evalId)
    setPage('annotation')
  }

  function handleAnnotationDone(returnIndex) {
    setAnnotatingIndex(returnIndex)
    setPage('evaluation')
  }

  if (page === 'login') return <Login onLogin={handleLogin} />
  if (page === 'calibration') return (
    <Calibration user={user} onLogout={handleLogout} calibration={calibration}
      onContinue={(settings) => { setCalibration(settings); setPage('evaluation') }} />
  )
  if (page === 'evaluation') return (
    <Evaluation
      user={user}
      onLogout={handleLogout}
      onRecalibrate={() => setPage('calibration')}
      calibration={calibration}
      onAnnotate={handleAnnotate}
      totalImages={TOTAL_IMAGES}
      initialIndex={annotatingIndex}
    />
  )
  if (page === 'annotation') return (
    <Annotation
      user={user}
      onLogout={handleLogout}
      calibration={calibration}
      onRecalibrate={() => setPage('calibration')}
      initialImageIndex={annotatingIndex}
      evaluationId={evaluationId}
      onDone={handleAnnotationDone}
    />
  )
}

export default App