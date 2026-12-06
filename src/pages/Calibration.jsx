import { useState } from 'react'
import { supabase } from '../supabase'

const PATCHES = [
  { name: 'White', color: '#f0f0f0', tip: 'Use this patch to set overall brightness. All RGB values should be equally high. If it looks yellowish, reduce Red gain.' },
  { name: 'Cyan', color: '#4a9a9a', tip: 'Use this patch to balance Green and Blue. If it looks too green, reduce Green gain. If too blue, reduce Blue gain.' },
  { name: 'Orange', color: '#c8821e', tip: 'Use this patch to check Red and Green balance. Increase Red if it looks brownish, reduce Red if it looks too yellow.' },
  { name: 'Bluish green', color: '#4a9a7a', tip: 'Use this patch to balance Green and Blue. Increase Blue if the screen looks yellow-green, increase Green if it looks too blue, and reduce Red if it looks muddy.' },
  { name: 'Neutral 8', color: '#aaaaaa', tip: 'This is a light gray patch. All RGB channels should be equal. If it looks tinted, adjust the gain of the dominant color downward.' },
  { name: 'Magenta', color: '#b05080', tip: 'Use this patch to check Red and Blue balance. Increase Red if it looks too purple, increase Blue if it looks too pink.' },
  { name: 'Purplish blue', color: '#4a4a9a', tip: 'Use this patch to check Blue. Increase Blue gain if it looks too gray, reduce Red if it looks too purple.' },
  { name: 'Blue flower', color: '#6a6aaa', tip: 'Use this patch to fine-tune Blue and Red balance. It should look like a soft lavender-blue.' },
  { name: 'Neutral 6.5', color: '#888888', tip: 'Medium gray patch. All RGB channels should be equal. Use it to check for color casts at mid-tones.' },
  { name: 'Yellow', color: '#c8b428', tip: 'Use this patch to check Red and Green balance. If it looks greenish, reduce Green. If it looks orange, reduce Red.' },
  { name: 'Moderate red', color: '#b05050', tip: 'Use this patch to calibrate Red channel. It should look like a muted brick red. Reduce Red if it looks too bright or orange.' },
  { name: 'Foliage', color: '#3a6a28', tip: 'Use this patch to check Green channel at dark tones. Increase Green if it looks too brown, reduce if it looks too lime.' },
  { name: 'Neutral 5', color: '#666666', tip: 'Dark gray patch. All RGB channels should be equal. Useful for checking contrast and shadow tones.' },
  { name: 'Red', color: '#8a2828', tip: 'Use this patch to calibrate the Red channel at high saturation. It should look like a deep red. Reduce Red gain if it looks too bright.' },
  { name: 'Purple', color: '#5a2878', tip: 'Use this patch to check Red and Blue at dark tones. It should look like a deep violet. Increase Blue if it looks too red.' },
  { name: 'Blue sky', color: '#5a7aaa', tip: 'Use this patch to check Blue at mid-tones. It should look like a natural sky blue. Reduce Red if it looks too purple.' },
  { name: 'Neutral 3.5', color: '#444444', tip: 'Very dark gray patch. Use this to check shadow rendering. All channels should be equal and very dark.' },
  { name: 'Green', color: '#2a7a2a', tip: 'Use this patch to calibrate the Green channel. It should look like a natural mid-green. Reduce Green if it looks too lime or neon.' },
  { name: 'Yellow green', color: '#7a9a28', tip: 'Use this patch to check Green and Red balance at mid-tones. If it looks too yellow, reduce Red. If too green, reduce Green gain.' },
  { name: 'Light skin', color: '#c8a882', tip: 'Use this patch to calibrate skin tones. It should look like a warm peach-beige. Increase Red slightly if it looks too pale or gray.' },
  { name: 'Black', color: '#1a1a1a', tip: 'Use this patch to set the black point. It should look nearly black. If it looks tinted, reduce the gain of the dominant color.' },
  { name: 'Blue', color: '#2a2a8a', tip: 'Use this patch to calibrate the Blue channel at high saturation. It should look like a deep navy blue. Reduce Blue if it looks too bright.' },
  { name: 'Orange yellow', color: '#c8a028', tip: 'Use this patch to check Red and Green at high brightness. It should look like a warm golden yellow. Reduce Red if it looks too orange.' },
  { name: 'Dark skin', color: '#6a4a28', tip: 'Use this patch to calibrate dark skin tones. It should look like a warm dark brown. Increase Red slightly if it looks too gray or green.' },
]

const VISIBLE_PATCHES = new Set([
  'White', 'Neutral 8', 'Neutral 6.5', 'Neutral 5', 'Neutral 3.5', 'Black',
  'Red', 'Purple', 'Dark skin'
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

        <div style={styles.body}>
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

          <div style={styles.sliders}>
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
  body: { display: 'flex', gap: '32px', alignItems: 'flex-start' },
  sliders: { flex: 1, display: 'flex', flexDirection: 'column', gap: '64px', justifyContent: 'center' },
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