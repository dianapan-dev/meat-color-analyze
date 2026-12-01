import { useState } from 'react'
import { loginUser } from '../supabase'

function Login({ onLogin }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  async function handleLogin() {
    if (!username || !password) {
      setError('Please enter username and password.')
      return
    }
    setLoading(true)
    setError('')
    try {
      const user = await loginUser(username, password)
      onLogin(user.username)
    } catch (err) {
      setError('Invalid username or password.')
    }
    setLoading(false)
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter') handleLogin()
  }

  return (
    <div style={styles.page}>
      <div style={styles.card}>
        <h1 style={styles.title}>Meat Color Analyzer</h1>
        <p style={styles.version}>Version 0.2.19</p>

        <label style={styles.label}>Username</label>
        <input
          style={styles.input}
          type="text"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={(e) => e.target.style.borderColor = '#2d6a4f'}
          onBlur={(e) => e.target.style.borderColor = '#ccc'}
        />

        <label style={styles.label}>Password</label>
        <input
          style={styles.input}
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          onKeyDown={handleKeyDown}
          onFocus={(e) => e.target.style.borderColor = '#2d6a4f'}
          onBlur={(e) => e.target.style.borderColor = '#ccc'}
        />

        {error && <p style={styles.error}>{error}</p>}

        <button
          style={{ ...styles.button, opacity: loading ? 0.7 : 1 }}
          onClick={handleLogin}
          disabled={loading}>
          {loading ? 'Logging in...' : 'Login'}
        </button>
      </div>
    </div>
  )
}

const styles = {
  page: {
    minHeight: '100vh',
    backgroundColor: '#f0efeb',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontFamily: 'sans-serif',
  },
  card: {
    backgroundColor: '#fff',
    padding: '40px',
    borderRadius: '12px',
    width: '380px',
    display: 'flex',
    flexDirection: 'column',
    boxShadow: '0 4px 20px rgba(0,0,0,0.08)',
  },
  title: { fontSize: '24px', fontWeight: 'bold', margin: '0 0 4px 0' },
  version: { color: '#2d6a4f', fontWeight: 'bold', fontSize: '14px', margin: '0 0 24px 0' },
  label: { fontSize: '14px', marginBottom: '6px' },
  input: {
    padding: '10px',
    fontSize: '14px',
    border: '1px solid #ccc',
    borderRadius: '6px',
    marginBottom: '16px',
    outline: 'none',
    transition: 'border-color 0.2s',
  },
  error: { color: 'red', fontSize: '13px', marginBottom: '10px' },
  button: {
    backgroundColor: '#2d6a4f',
    color: '#fff',
    padding: '12px',
    fontSize: '16px',
    fontWeight: 'bold',
    border: 'none',
    borderRadius: '6px',
    cursor: 'pointer',
    marginTop: '8px',
  },
}

export default Login