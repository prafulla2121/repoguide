// Long LLM calls (20-60 s) go straight to the API when NEXT_PUBLIC_API_URL is set,
// so they are not cut off by serverless proxy time limits. Locally they use the /api/guide rewrite.
const BASE = process.env.NEXT_PUBLIC_API_URL ? `${process.env.NEXT_PUBLIC_API_URL}/guide` : '/api/guide';

export async function guidePost<T>(path: 'path' | 'pr', body: object): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Could not reach the RepoGuide API. It may be waking up; try again in a minute.');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = data?.detail;
    throw new Error(
      typeof detail === 'string' ? detail
        : Array.isArray(detail) ? detail.map((d: { msg?: string }) => (d.msg || '').replace(/^Value error, /, '')).join(' ')
        : `Request failed (${res.status}).`,
    );
  }
  return data as T;
}
