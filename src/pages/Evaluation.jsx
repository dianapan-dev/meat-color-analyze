import { useState, useEffect, useRef } from 'react'
import { supabase, getImageUrl } from '../supabase'

function CalibratedImage({ imageIndex, calibration }) {
  const canvasRef = useRef(null)

  useEffect(() => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      const canvas = canvasRef.current
      if (!canvas) return
      canvas.width = img.naturalWidth
      canvas.height = img.naturalHeight
      const ctx = canvas.getContext('2d')
      ctx.drawImage(img, 0, 0)
      const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height)
      const data = imageData.data
      const { redGain, greenGain, blueGain, saturation, brightness, contrast } = calibration || {
        redGain: 0, greenGain: 0, blueGain: 0,
        saturation: 100, brightness: 100, contrast: 100
      }
      for (let i = 0; i < data.length; i += 4) {
        let r = data[i], g = data[i + 1], b = data[i + 2]
        r = r * (brightness / 100)
        g = g * (brightness / 100)
        b = b * (brightness / 100)
        const factor = contrast / 100
        r = (r - 128) * factor + 128
        g = (g - 128) * factor + 128
        b = (b - 128) * factor + 128
        const avg = (r + g + b) / 3
        const sat = saturation / 100
        r = avg + (r - avg) * sat
        g = avg + (g - avg) * sat
        b = avg + (b - avg) * sat
        r = Math.min(255, Math.max(0, Math.round(r + redGain)))
        g = Math.min(255, Math.max(0, Math.round(g + greenGain)))
        b = Math.min(255, Math.max(0, Math.round(b + blueGain)))
        data[i] = r; data[i + 1] = g; data[i + 2] = b
      }
      ctx.putImageData(imageData, 0, 0)
    }
    img.src = getImageUrl(imageIndex)
  }, [imageIndex, calibration])

  return (
    <canvas ref={canvasRef} style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
  )
}

export default function Evaluation({ user, onLogout, onRecalibrate, calibration, onAnnotate, totalImages, initialIndex }) {
  const [imageIndex, setImageIndex] = useState(initialIndex ?? 0)
  const [evaluations, setEvaluations] = useState({})
  const [inputValue, setInputValue] = useState('')
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(true)

  useEffect(() => {
    async function loadAll() {
      setLoading(true)
      const { data: evalData } = await supabase
        .from('evaluations')
        .select('*')
        .eq('user_name', user)
        .order('updated_at', { ascending: false })

      const { data: annoData } = await supabase
        .from('annotations')
        .select('image_index')
        .eq('user_name', user)

      const annoSet = new Set((annoData || []).map(a => a.image_index))
      const evalMap = {}
      ;(evalData || []).forEach(e => {
        if (!evalMap[e.image_index]) {
          evalMap[e.image_index] = {
            id: e.id,
            pct: e.discoloration_pct,
            saved: true,
            maskDone: annoSet.has(e.image_index)
          }
        }
      })
      annoSet.forEach(idx => {
        if (!evalMap[idx]) evalMap[idx] = { pct: null, saved: false, maskDone: true }
        else evalMap[idx].maskDone = true
      })
      setEvaluations(evalMap)

      if (initialIndex == null) {
        let firstIncomplete = -1
        for (let i = 0; i < totalImages; i++) {
          if (!(evalMap[i]?.saved && evalMap[i]?.maskDone)) {
            firstIncomplete = i
            break
          }
        }
        setImageIndex(firstIncomplete === -1 ? 0 : firstIncomplete)
      }

      setLoading(false)
    }
    loadAll()
  }, [user, totalImages])

  useEffect(() => {
    const existing = evaluations[imageIndex]
    setInputValue(existing?.pct != null ? String(existing.pct) : '')
  }, [imageIndex, evaluations])

  const allDone = Array.from({ length: totalImages }, (_, i) => i)
    .every(i => evaluations[i]?.saved && evaluations[i]?.maskDone)

  const current = evaluations[imageIndex] || {}

  async function handleSaveAndAnnotate() {
    const pct = parseFloat(inputValue)
    if (isNaN(pct) || pct < 0 || pct > 100) {
      alert('Please enter a number between 0 and 100.')
      return
    }
    setSaving(true)
    const now = new Date()
    const localTime = now.toLocaleString('en-US', {
      timeZone: 'America/Chicago',
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    })

    const payload = {
      user_name: user,
      image_index: imageIndex,
      image_filename: `${imageIndex + 1}.jpg`,
      discoloration_pct: pct,
      updated_at: now.toISOString(),
      local_time: localTime,
    }

    const res = await supabase
      .from('evaluations')
      .insert(payload)
      .select('id')
      .single()

    if (res.error) {
      alert('Save failed: ' + res.error.message)
      setSaving(false)
      return
    }

    const newId = res.data.id
    setEvaluations(prev => ({
      ...prev,
      [imageIndex]: { id: newId, pct, saved: true, maskDone: false }
    }))
    setSaving(false)
    onAnnotate(imageIndex, newId)
  }

  function handleEdit(idx) {
    setEvaluations(prev => ({
      ...prev,
      [idx]: { ...prev[idx], saved: false, maskDone: false }
    }))
    setImageIndex(idx)
    setInputValue(evaluations[idx]?.pct != null ? String(evaluations[idx].pct) : '')
  }

  function getStatusLabel(idx) {
    const e = evaluations[idx] || {}
    if (e.saved && e.maskDone) return { text: '✓ Completed', color: '#2d6a4f' }
    if (e.saved && !e.maskDone) return { text: '% saved — mask pending', color: '#b45309' }
    return { text: 'Not started', color: '#999' }
  }

  if (loading) return (
    <div style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', fontFamily: 'sans-serif' }}>
      <p style={{ fontSize: '18px', color: '#666' }}>Loading...</p>
    </div>
  )

  return (
    <div style={{ minHeight: '100vh', backgroundColor: '#f0efeb', fontFamily: 'sans-serif' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 32px', backgroundColor: '#fff', borderBottom: '1px solid #ddd' }}>
        <h1 style={{ fontSize: '22px', fontWeight: 'bold', margin: 0 }}>Meat Color Analyzer</h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span style={{ fontSize: '16px', color: '#444' }}>{user}</span>
          <button onClick={onRecalibrate} style={{ padding: '10px 20px', border: '1px solid #2d6a4f', borderRadius: '6px', backgroundColor: '#fff', cursor: 'pointer', fontWeight: 'bold', fontSize: '16px', color: '#2d6a4f' }}>Recalibrate</button>
          <button onClick={onLogout} style={{ padding: '10px 20px', border: '1px solid #ccc', borderRadius: '6px', backgroundColor: '#fff', cursor: 'pointer', fontWeight: 'bold', fontSize: '16px' }}>Logout</button>
        </div>
      </div>

      <div style={{ margin: '24px', display: 'flex', gap: '16px', alignItems: 'flex-start' }}>

        {/* Collapsible sidebar */}
        <div style={{
          flexShrink: 0, backgroundColor: '#fff', borderRadius: '12px',
          border: '1px solid #ddd', padding: '12px',
          width: sidebarOpen ? '175px' : '48px',
          transition: 'width 0.2s ease', overflow: 'hidden'
        }}>
          <div style={{ display: 'flex', justifyContent: sidebarOpen ? 'space-between' : 'center', alignItems: 'center', marginBottom: '12px' }}>
            {sidebarOpen && <p style={{ fontWeight: 'bold', fontSize: '15px', margin: 0, color: '#333' }}>Progress</p>}
            <button
              onClick={() => setSidebarOpen(prev => !prev)}
              style={{ border: '1px solid #ccc', borderRadius: '6px', backgroundColor: '#f5f5f5', cursor: 'pointer', fontSize: '14px', padding: '2px 6px', flexShrink: 0 }}>
              {sidebarOpen ? '◀' : '▶'}
            </button>
          </div>
          {Array.from({ length: totalImages }, (_, i) => {
            const status = getStatusLabel(i)
            const isActive = i === imageIndex
            return (
              <div key={i} onClick={() => setImageIndex(i)}
                style={{
                  padding: sidebarOpen ? '8px 10px' : '8px 4px',
                  borderRadius: '8px', marginBottom: '6px', cursor: 'pointer',
                  backgroundColor: isActive ? '#f0faf4' : '#fafafa',
                  border: isActive ? '1.5px solid #2d6a4f' : '1px solid #eee',
                  textAlign: sidebarOpen ? 'left' : 'center',
                }}>
                {sidebarOpen ? (
                  <>
                    <div style={{ fontWeight: 'bold', fontSize: '14px', color: '#333' }}>Image {i + 1}</div>
                    <div style={{ fontSize: '12px', color: status.color, marginTop: '2px' }}>{status.text}</div>
                  </>
                ) : (
                  <div style={{ fontWeight: 'bold', fontSize: '13px', color: status.color === '#2d6a4f' ? '#2d6a4f' : isActive ? '#2d6a4f' : '#666' }}>
                    {i + 1}
                  </div>
                )}
              </div>
            )
          })}
        </div>

        {/* Right panel */}
        <div style={{ flex: 1 }}>
          {allDone && (
            <div style={{ backgroundColor: '#f0faf4', borderRadius: '12px', border: '1px solid #b7e4c7', padding: '20px', marginBottom: '16px', display: 'flex', alignItems: 'center', gap: '12px' }}>
              <span style={{ fontSize: '28px' }}>🎉</span>
              <div>
                <div style={{ fontSize: '18px', fontWeight: 'bold', color: '#2d6a4f' }}>The end of the test.</div>
                <div style={{ fontSize: '14px', color: '#555', marginTop: '2px' }}>All {totalImages} images completed. You may logout or review any image using the list on the left.</div>
              </div>
            </div>
          )}

          <div style={{ backgroundColor: '#fff', borderRadius: '12px', border: '1px solid #ddd', padding: '24px' }}>
            <h2 style={{ fontSize: '18px', fontWeight: 'bold', margin: '0 0 4px 0' }}>
              Step 2. Discoloration Evaluation — Image {imageIndex + 1} of {totalImages}
            </h2>
            <p style={{ fontSize: '15px', color: '#666', margin: '0 0 20px 0' }}>
              Enter the % discoloration for this image, then click <strong>Save and annotate</strong> to proceed to the marking step.
            </p>

            <div style={{ display: 'flex', gap: '32px', alignItems: 'flex-start' }}>
              <div style={{ flexShrink: 0 }}>
                <div style={{ width: '730px', height: '380px', backgroundColor: '#111', borderRadius: '10px', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <CalibratedImage key={imageIndex} imageIndex={imageIndex} calibration={calibration} />
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: '10px' }}>
                  <button onClick={() => setImageIndex(Math.max(0, imageIndex - 1))} disabled={imageIndex === 0}
                    style={{ padding: '8px 18px', border: '1px solid #ccc', borderRadius: '6px', backgroundColor: '#fff', cursor: imageIndex === 0 ? 'not-allowed' : 'pointer', fontWeight: 'bold', fontSize: '14px', opacity: imageIndex === 0 ? 0.4 : 1 }}>
                    ← Previous
                  </button>
                  <button onClick={() => setImageIndex(Math.min(totalImages - 1, imageIndex + 1))} disabled={imageIndex === totalImages - 1}
                    style={{ padding: '8px 18px', border: '1px solid #ccc', borderRadius: '6px', backgroundColor: '#fff', cursor: imageIndex === totalImages - 1 ? 'not-allowed' : 'pointer', fontWeight: 'bold', fontSize: '14px', opacity: imageIndex === totalImages - 1 ? 0.4 : 1 }}>
                    Next →
                  </button>
                </div>
              </div>

              <div style={{ flex: 1, paddingTop: '8px' }}>
                {current.saved && current.maskDone ? (
                  <div style={{ padding: '24px', backgroundColor: '#f0faf4', borderRadius: '10px', border: '1px solid #b7e4c7' }}>
                    <div style={{ fontSize: '22px', fontWeight: 'bold', color: '#2d6a4f', marginBottom: '12px' }}>✓ Completed</div>
                    <div style={{ fontSize: '17px', color: '#444', marginBottom: '20px' }}>
                      Discoloration: <strong>{current.pct}%</strong>
                    </div>
                    <p style={{ fontSize: '14px', color: '#666', margin: '0 0 16px 0' }}>
                      Click <strong>Edit</strong> to change the % or redo the mask.<br/>
                      Previous data will be kept and a new version will be saved.
                    </p>
                    <button onClick={() => handleEdit(imageIndex)}
                      style={{ padding: '12px 28px', border: '1px solid #2d6a4f', borderRadius: '8px', backgroundColor: '#fff', color: '#2d6a4f', cursor: 'pointer', fontWeight: 'bold', fontSize: '16px' }}>
                      Edit
                    </button>
                  </div>
                ) : (
                  <div>
                    {current.saved && !current.maskDone && (
                      <div style={{ padding: '12px 16px', backgroundColor: '#fffbeb', borderRadius: '8px', border: '1px solid #fcd34d', marginBottom: '20px', fontSize: '14px', color: '#92400e' }}>
                        % saved. Click <strong>Save and annotate</strong> to continue to the mask step.
                      </div>
                    )}
                    <label style={{ fontSize: '17px', fontWeight: 'bold', color: '#333', display: 'block', marginBottom: '10px' }}>
                      % Discoloration
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px' }}>
                      <input type="number" min="0" max="100" step="0.1"
                        value={inputValue}
                        onChange={e => setInputValue(e.target.value)}
                        onKeyDown={e => e.key === 'Enter' && handleSaveAndAnnotate()}
                        placeholder="e.g. 12.5"
                        style={{ width: '150px', padding: '14px 16px', fontSize: '22px', border: '2px solid #ccc', borderRadius: '8px', outline: 'none' }} />
                      <span style={{ fontSize: '22px', color: '#555' }}>%</span>
                    </div>
                    <p style={{ fontSize: '13px', color: '#888', margin: '0 0 24px 0' }}>
                      Enter a value from 0 to 100. Press Enter or click the button below.
                    </p>
                    <button onClick={handleSaveAndAnnotate} disabled={saving}
                      style={{ padding: '14px 32px', border: 'none', borderRadius: '8px', backgroundColor: '#2d6a4f', color: '#fff', cursor: 'pointer', fontWeight: 'bold', fontSize: '17px', opacity: saving ? 0.7 : 1 }}>
                      {saving ? 'Saving...' : 'Save and annotate →'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}