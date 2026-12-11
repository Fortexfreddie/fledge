export const origin = 'http://127.0.0.1:5173';

// Node fetch has no browser cookie jar. Each client keeps the session issued to
// it by this loopback server and sends the configured browser Origin.
export function client(api: string) {
  let cookie = '';
  return async (path: string, payload?: object, replayToken?: string, method?: 'PATCH') => {
    const headers = new Headers({ origin });
    if (cookie) headers.set('cookie', cookie);
    if (payload) headers.set('content-type', 'application/json');
    if (replayToken) headers.set('authorization', `Bearer ${replayToken}`);
    const response = await fetch(new URL(path, api), {
      method: method ?? (payload ? 'POST' : 'GET'), headers, body: payload ? JSON.stringify(payload) : undefined,
    });
    for (const header of response.headers.getSetCookie()) {
      const [pair] = header.split(';', 1);
      if (pair?.startsWith('fledge_session=')) cookie = pair === 'fledge_session=' ? '' : pair;
    }
    return response;
  };
}

export async function json<T>(response: Response, status = 200): Promise<T> {
  expect(response.status).toBe(status);
  expect(response.headers.get('content-type')).toMatch(/^application\/json\b/);
  return await response.json() as T;
}
