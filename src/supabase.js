import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = 'https://onvyyrkggfyeuhqmzsje.supabase.co'
const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Im9udnl5cmtnZ2Z5ZXVocW16c2plIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTYxNDA0NzIsImV4cCI6MjExMTcxNjQ3Mn0.n3tFJ_eVGsLpwj99wp5TxQMjGKR-hOZ0pt_i6WgF4AY'

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)

export function getImageUrl(imageIndex) {
  return `${SUPABASE_URL}/storage/v1/object/public/steak-images/${imageIndex + 1}.jpg`
}

// Login: check username + password against users table
export async function loginUser(username, password) {
  const { data, error } = await supabase
    .from('users')
    .select('*')
    .eq('username', username)
    .eq('password', password)
    .single()
  if (error || !data) throw new Error('Invalid username or password.')
  return data
}

// Test connection — remove after debugging
supabase.from('users').select('count').then(({ data, error }) => {
  console.log('Supabase connection test:', data, error)
})