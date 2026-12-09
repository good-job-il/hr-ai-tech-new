import {db} from './supabase';

export async function authorizedEmployerSearch(input: Record<string,unknown>) {
  const session = await db?.auth.getSession();
  const token = session?.data.session?.access_token;
  if (!token) throw new Error('Organization search needs a signed-in user');
  const response = await fetch('/api/employer-search', {
    method:'POST',
    headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify(input),
  });
  if (!response.ok) throw new Error('Organization search request failed');
  return response.json();
}
