import { createClient } from '@supabase/supabase-js'

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY)

export function getImageUrl(imageIndex) {
  const timestamp = new Date().getTime()
  return `${SUPABASE_URL}/storage/v1/object/public/steak-images/${imageIndex + 1}.jpg?t=${timestamp}`
}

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