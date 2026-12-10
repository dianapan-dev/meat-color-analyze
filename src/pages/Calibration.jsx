import { useState } from 'react'
import { supabase } from '../supabase'

const PATCHES = [
  { name: 'White', color: '#F9F2EE', tip: 'Use this to set Brightness only. It should match the brightness of the physical white patch. It may appear slightly warm — this is normal. Do not adjust RGB sliders based on this patch.' },
  { name: 'Cyan', color: '#007F9F', tip: 'Visual confirmation only. It should look like a balanced blue-green matching the physical card. If it looks off, go back and re-adjust using the Gray patches.' },
  { name: 'Orange', color: '#DE7620', tip: 'Visual confirmation only. It should look like a warm, saturated orange matching the physical card. If it looks off, go back and re-adjust using the Gray patches.' },
  { name: 'Aqua (Bluish green)', color: '#62BBA6', tip: 'Visual confirmation only. It should look like a soft teal matching the physical card. If it looks off, go back and re-adjust using the Gray patches.' },
  { name: '20% Gray', color: '#CAC6C3', tip: 'Primary calibration reference. This light gray patch should look neutral with no color tint. If it looks pinkish or reddish, reduce Red gain. If it looks greenish, reduce Green gain. If it looks bluish, reduce Blue gain.' },
  { name: 'Magenta', color: '#C04B91', tip: 'Visual confirmation only. It should look like a vivid pink-purple matching the physical card. If it looks off, go back and re-adjust using the Gray patches.' },
  { name: 'Blueprint', color: '#3A589F', tip: 'Visual confirmation only. It should look like a medium-dark blue matching the physical card. If it looks off, go back and re-adjust using the Gray patches.' },
  { name: 'Lavender', color: '#7E7DAE', tip: 'Visual confirmation only. It should look like a soft muted blue-purple matching the physical card. If it looks off, go back and re-adjust using the Gray patches.' },
  { name: '40% Gray', color: '#A19D9A', tip: 'Primary calibration reference. This medium gray patch should look perfectly neutral with no color tint. If it looks pinkish, reduce Red gain. If it looks greenish, reduce Green gain. If it looks bluish, reduce Blue gain.' },
  { name: 'Yellow', color: '#F5CD00', tip: 'Visual confirmation only. It should look like a pure bright yellow matching the physical card. If it looks off, go back and re-adjust using the Gray patches.' },
  { name: 'Pink', color: '#C34F5F', tip: 'Visual confirmation only. It should look like a muted brick red-pink matching the physical card. If it looks off, go back and re-adjust using the Gray patches.' },
  { name: 'Evergreen', color: '#526A3C', tip: 'Visual confirmation only. It should look like a dark forest green matching the physical card. If it looks off, go back and re-adjust using the Gray patches.' },
  { name: '60% Gray', color: '#7A7674', tip: 'Primary calibration reference. This dark gray patch should look neutral with no color tint. If it looks reddish, reduce Red gain. If it looks greenish, reduce Green gain. If it looks bluish, reduce Blue gain.' },
  { name: 'Red', color: '#BA1A33', tip: 'Visual confirmation only. It should look like a deep saturated red matching the physical card. If it looks off, go back and re-adjust using the Gray patches.' },
  { name: 'Violet', color: '#533A6A', tip: 'Visual confirmation only. It should look like a deep dark purple matching the physical card. If it looks off, go back and re-adjust using the Gray patches.' },
  { name: 'Steel Blue', color: '#57789B', tip: 'Visual confirmation only. It should look like a natural medium sky blue matching the physical card. If it looks off, go back and re-adjust using the Gray patches.' },
  { name: '80% Gray', color: '#50504E', tip: 'Primary calibration reference. This very dark gray patch should look nearly black with no color tint. If it looks reddish, reduce Red gain. If it looks greenish, reduce Green gain. If it looks bluish, reduce Blue gain.' },
  { name: 'Green', color: '#399240', tip: 'Visual confirmation only. It should look like a natural mid-tone green matching the physical card. If it looks off, go back and re-adjust using the Gray patches.' },
  { name: 'Apple green', color: '#9DBC36', tip: 'Visual confirmation only. It should look like a fresh yellow-green matching the physical card. If it looks off, go back and re-adjust using the Gray patches.' },
  { name: 'Light skin', color: '#C5917D', tip: 'Visual confirmation only. It should look like a warm peach-beige matching the physical card. If it looks off, go back and re-adjust using the Gray patches.' },
  { name: 'Black', color: '#2B292B', tip: 'Use this to set Contrast only. It should look nearly black matching the physical black patch. Do not adjust RGB sliders based on this patch.' },
  { name: 'Blue', color: '#193787', tip: 'Visual confirmation only. It should look like a deep navy blue matching the physical card. If it looks off, go back and re-adjust using the Gray patches.' },
  { name: 'Sunflower', color: '#EE9E19', tip: 'Visual confirmation only. It should look like a warm golden yellow matching the physical card. If it looks off, go back and re-adjust using the Gray patches.' },
  { name: 'Dark skin', color: '#704C3C', tip: 'Visual confirmation only. It should look like a warm dark brown matching the physical card. If it looks off, go back and re-adjust using the Gray patches.' },
]

const VISIBLE_PATCHES = new Set([
  'White', '20% Gray', '40% Gray', '60% Gray', '80% Gray', 'Black',
//  'Red', 'Violet', 'Dark skin'
])

const PATCH_SIZE = 170

function hexToRgb(hex) {
  const num = parseInt(hex.slice(1), 16)
  return { r: (num >> 16) & 0xff, g: (num >> 8) & 0xff, b: num & 0xff }
}

function applyAdjustments(hex, redGain, greenGain, blueGain, saturation, brightness, contrast) {
  let { r, g, b } = hexToRgb(hex)
  r = r * (brightness / 100)
  g = g * (brightness / 100)
  b = b * (brightness / 100)
  const factor = contrast / 100
  r = (r - 128) * factor + 128
  g = (g - 128) * factor + 128
  b = (b - 128) * factor + 128
  const avg = (r + g + b) / 3
  r = avg + (r - avg) * (saturation / 100)
  g = avg + (g - avg) * (saturation / 100)
  b = avg + (b - avg) * (saturation / 100)
  r = Math.min(255, Math.max(0, Math.round(r + redGain)))
  g = Math.min(255, Math.max(0, Math.round(g + greenGain)))
  b = Math.min(255, Math.max(0, Math.round(b + blueGain)))
  return `rgb(${r},${g},${b})`
}

function Calibration({ user, onLogout, onContinue, calibration }) {
  const [redGain, setRedGain] = useState(calibration?.redGain ?? 0)
  const [greenGain, setGreenGain] = useState(calibration?.greenGain ?? 0)
  const [blueGain, setBlueGain] = useState(calibration?.blueGain ?? 0)
  const [saturation, setSaturation] = useState(calibration?.saturation ?? 100)
  const [brightness, setBrightness] = useState(calibration?.brightness ?? 100)
  const [contrast, setContrast] = useState(calibration?.contrast ?? 100)
  const [saving, setSaving] = useState(false)
  const [selectedPatch, setSelectedPatch] = useState(null)
  const [showInstructions, setShowInstructions] = useState(true)

  function handleReset() {
    setRedGain(0); setGreenGain(0); setBlueGain(0)
    setSaturation(100); setBrightness(100); setContrast(100)
    setSelectedPatch(null)
  }

  function handleContinue() {
    onContinue({ redGain, greenGain, blueGain, saturation, brightness, contrast })
  }

  async function handleSaveAndContinue() {
    setSaving(true)
    try {
      await supabase.from('calibrations').upsert({
        user_name: user,
        red_gain: redGain,
        green_gain: greenGain,
        blue_gain: blueGain,
        saturation,
        brightness,
        contrast,
        updated_at: new Date().toISOString(),
      }, { onConflict: 'user_name' })
    } catch {}
    setSaving(false)
    onContinue({ redGain, greenGain, blueGain, saturation, brightness, contrast })
  }

  return (
    <div style={styles.page}>
      <div style={styles.header}>
        <h1 style={styles.title}>Meat Color Analyzer</h1>
        <div style={styles.headerRight}>
          <span style={styles.username}>{user}</span>
          <button onClick={onLogout} style={styles.logoutBtn}>Logout</button>
        </div>
      </div>

      <div style={styles.card}>
        <div style={styles.cardHeader}>
          <div>
            <h2 style={styles.stepTitle}>Step 1. Screen calibration</h2>
            <p style={styles.stepDesc}>Place the SpyderCHECKR 24 card beside the screen and tune until the displayed patches look close.</p>
            <p style={styles.savedNote}>Adjust the sliders to match your physical color card.</p>
          </div>
          <div style={styles.cardButtons}>
            <button style={styles.outlineBtn} onClick={handleReset}>Reset</button>
            <button style={styles.outlineBtn} onClick={handleContinue}>Continue</button>
            <button
              style={{ ...styles.greenBtn, opacity: saving ? 0.7 : 1 }}
              onClick={handleSaveAndContinue}
              disabled={saving}>
              {saving ? 'Saving...' : 'Save and continue'}
            </button>
          </div>
        </div>

        {/* Main layout: patches on left, instructions+sliders on right */}
        <div style={{ display: 'flex', gap: '32px', alignItems: 'flex-start' }}>

          {/* Left — color patches */}
          <div style={{ flexShrink: 0 }}>
            <div style={{
              display: 'grid',
              gridTemplateColumns: `repeat(4, ${PATCH_SIZE}px)`,
              gap: '8px',
            }}>
              {PATCHES.map((patch) => {
                const visible = VISIBLE_PATCHES.has(patch.name)
                return (
                  <div
                    key={patch.name}
                    onClick={() => visible && setSelectedPatch(selectedPatch?.name === patch.name ? null : patch)}
                    style={{
                      width: `${PATCH_SIZE}px`,
                      height: `${PATCH_SIZE * 0.6}px`,
                      borderRadius: '4px',
                      backgroundColor: visible
                        ? applyAdjustments(patch.color, redGain, greenGain, blueGain, saturation, brightness, contrast)
                        : 'transparent',
                      display: 'flex',
                      alignItems: 'flex-end',
                      padding: '6px',
                      boxSizing: 'border-box',
                      cursor: visible ? 'pointer' : 'default',
                      outline: visible && selectedPatch?.name === patch.name ? '3px solid #2d6a4f' : 'none',
                      outlineOffset: '2px',
                      visibility: visible ? 'visible' : 'hidden',
                    }}
                  >
                    <span style={{ fontSize: '11px', color: '#fff', textShadow: '0 1px 2px rgba(0,0,0,0.8)' }}>
                      {patch.name}
                    </span>
                  </div>
                )
              })}
            </div>

            {selectedPatch && (
              <div style={styles.tipBox}>
                <p style={styles.tipTitle}>{selectedPatch.name} adjustment tips</p>
                <p style={styles.tipText}>{selectedPatch.tip}</p>
              </div>
            )}
            {!selectedPatch && (
              <div style={styles.tipBoxEmpty}>
                <p style={styles.tipText}>Click any color patch to see adjustment tips.</p>
              </div>
            )}
          </div>

          {/* Right — instructions stacked above sliders */}
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '24px' }}>

            {/* Collapsible instructions */}
            <div style={{ border: '1px solid #eee', borderRadius: '8px', overflow: 'hidden' }}>
              <div
                onClick={() => setShowInstructions(prev => !prev)}
                style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '12px 16px', backgroundColor: '#f9f9f9', cursor: 'pointer', userSelect: 'none' }}>
                <p style={{ fontSize: '15px', fontWeight: 'bold', margin: 0, color: '#333' }}>How to calibrate</p>
                <span style={{ fontSize: '13px', color: '#666' }}>{showInstructions ? '▲ Hide' : '▼ Show'}</span>
              </div>
              {showInstructions && (
                <div style={{ padding: '16px', backgroundColor: '#f9f9f9', borderTop: '1px solid #eee' }}>
                  <ol style={{ fontSize: '16px', color: '#555', margin: 0, paddingLeft: '20px', lineHeight: '2' }}>
                    <li>Place your SpyderCHECKR 24 card flat beside your screen in the same lighting as your evaluation environment.</li>
                    <li>Adjust <strong>Brightness</strong> until the <strong>White</strong> patch matches the physical card's white.</li>
                    <li>Adjust <strong>Contrast</strong> until the <strong>Black</strong> patch looks nearly black with no color cast.</li>
                    <li>Adjust <strong>Red</strong>, <strong>Green</strong>, and <strong>Blue</strong> sliders using the <strong>Gray patches</strong>. They should look neutral with no color tint.</li>
                    <li>Once the Gray patches look neutral, the white could look slightly warm (not pure white) since it matches the physical card white. Do not reduce Red to make it look more neutral.</li>
                    <li>Click <strong>Save and continue</strong> to save your settings, or <strong>Continue</strong> to proceed without saving.</li>
                  </ol>
                </div>
              )}
            </div>

            {/* Sliders */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '32px' }}>
              {[
                { label: 'Red gain',   value: redGain,    set: setRedGain,    min: -50, max: 50 },
                { label: 'Green gain', value: greenGain,  set: setGreenGain,  min: -50, max: 50 },
                { label: 'Blue gain',  value: blueGain,   set: setBlueGain,   min: -50, max: 50 },
                { label: 'Saturation', value: saturation, set: setSaturation, min: 0, max: 200 },
                { label: 'Brightness', value: brightness, set: setBrightness, min: 0, max: 200 },
                { label: 'Contrast',   value: contrast,   set: setContrast,   min: 0, max: 200 },
              ].map(({ label, value, set, min, max }) => (
                <div key={label} style={styles.sliderRow}>
                  <span style={styles.sliderLabel}>{label}</span>
                  <input
                    type="range" min={min} max={max} value={value}
                    onChange={(e) => set(Number(e.target.value))}
                    style={styles.slider}
                  />
                  <span style={styles.sliderValue}>{value}</span>
                </div>
              ))}
            </div>

          </div>
          {/* End right column */}

        </div>
        {/* End main layout */}

      </div>
    </div>
  )
}

const styles = {
  page: { minHeight: '100vh', backgroundColor: '#f0efeb', fontFamily: 'sans-serif' },
  header: { display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '16px 32px', backgroundColor: '#fff', borderBottom: '1px solid #ddd' },
  title: { fontSize: '22px', fontWeight: 'bold', margin: 0 },
  headerRight: { display: 'flex', alignItems: 'center', gap: '12px' },
  username: { fontSize: '16px', color: '#444' },
  logoutBtn: { padding: '10px 20px', border: '1px solid #ccc', borderRadius: '6px', backgroundColor: '#fff', cursor: 'pointer', fontWeight: 'bold', fontSize: '16px' },
  card: { margin: '24px', backgroundColor: '#fff', borderRadius: '12px', padding: '24px', border: '1px solid #ddd' },
  cardHeader: { display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '20px' },
  stepTitle: { fontSize: '18px', fontWeight: 'bold', margin: '0 0 4px 0' },
  stepDesc: { fontSize: '16px', color: '#444', margin: '0 0 4px 0' },
  savedNote: { fontSize: '16px', fontWeight: 'bold', color: '#333', margin: 0 },
  cardButtons: { display: 'flex', gap: '10px', flexShrink: 0 },
  outlineBtn: { padding: '10px 20px', border: '1px solid #ccc', borderRadius: '6px', backgroundColor: '#fff', cursor: 'pointer', fontWeight: 'bold', fontSize: '16px' },
  greenBtn: { padding: '10px 20px', border: 'none', borderRadius: '6px', backgroundColor: '#2d6a4f', color: '#fff', cursor: 'pointer', fontWeight: 'bold', fontSize: '16px' },
  sliderRow: { display: 'flex', alignItems: 'center', gap: '16px' },
  sliderLabel: { width: '130px', fontSize: '17px' },
  slider: { flex: 1, accentColor: '#8b2020', height: '8px' },
  sliderValue: { width: '44px', textAlign: 'right', fontSize: '17px' },
  tipBox: { marginTop: '12px', backgroundColor: '#f9f9f9', border: '1px solid #ddd', borderRadius: '8px', padding: '18px', maxWidth: '668px' },
  tipBoxEmpty: { marginTop: '12px', backgroundColor: '#f9f9f9', border: '1px dashed #ccc', borderRadius: '8px', padding: '18px', maxWidth: '668px' },
  tipTitle: { fontSize: '18px', fontWeight: 'bold', margin: '0 0 8px 0' },
  tipText: { fontSize: '16px', color: '#555', margin: 0, lineHeight: '1.5' },
}

export default Calibration