'use client';

import { useState } from 'react';
import SiteHeader from '@/components/SiteHeader';
import { guidePost } from '@/utils/guideApi';

interface PrResult {
  title: string;
  url: string;
  author: string;
  state: string;
  additions: number;
  deletions: number;
  summary: string;
  risks: string[];
  files: { path: string; status: string; additions: number; deletions: number; note: string }[];
}

const STATUS_LINE: Record<string, string> = {
  added: 'var(--line-3)',
  removed: 'var(--line-1)',
  modified: 'var(--line-2)',
  renamed: 'var(--line-4)',
};

export default function PrExplainerPage() {
  const [url, setUrl] = useState('https://github.com/go-chi/chi/pull/1269');
  const [result, setResult] = useState<PrResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      setResult(await guidePost<PrResult>('pr', { pr_url: url.trim() }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen px-4 py-4 md:px-8 md:py-6 max-w-[1000px] mx-auto w-full">
      <SiteHeader current="/pr" />
      <main className="pt-10 pb-16">
        <h1 className="text-4xl sm:text-5xl font-black tracking-[-0.03em]">Explain a pull request</h1>
        <p className="mt-3 text-lg text-[var(--muted)] max-w-[40rem]">
          Paste a public GitHub pull request. RepoGuide reads the diff and tells you what changes, which files it touches,
          and what a reviewer should check.
        </p>

        <form onSubmit={submit} className="mt-8 max-w-[40rem]">
          <label htmlFor="pr" className="block text-sm font-bold mb-2">Pull request link</label>
          <div className="flex flex-col sm:flex-row gap-2">
            <input id="pr" type="url" required value={url} onChange={(e) => setUrl(e.target.value)}
              placeholder="https://github.com/owner/repo/pull/123" spellCheck={false}
              className="input-japanese flex-1 min-w-0 py-3 font-mono" />
            <button type="submit" className="btn-japanese py-3 disabled:opacity-50" disabled={loading}>
              {loading ? 'Reading the diff…' : 'Explain this PR'}
            </button>
          </div>
        </form>

        {loading && <p role="status" className="mt-8 text-[var(--muted)]">Reading the diff. Most PRs take 10 to 30 seconds.</p>}
        {error && (
          <div role="alert" className="mt-8 rounded-[10px] border-2 border-[var(--highlight)] p-5">
            <p className="font-bold text-[var(--highlight)]">Could not explain this pull request.</p>
            <p className="mt-1">{error}</p>
          </div>
        )}

        {result && (
          <article className="mt-12">
            <h2 className="text-2xl font-extrabold tracking-[-0.02em]">
              <a href={result.url} target="_blank" rel="noopener noreferrer" className="underline decoration-2 underline-offset-4">{result.title}</a>
            </h2>
            <p className="mt-2 text-sm text-[var(--muted)]">
              By {result.author}, {result.state}. <span className="text-[var(--line-3)] font-bold">+{result.additions}</span>{' '}
              <span className="text-[var(--line-1)] font-bold">−{result.deletions}</span> across {result.files.length} files.
            </p>

            <section aria-labelledby="summary" className="mt-8">
              <h3 id="summary" className="text-lg font-extrabold">What it does</h3>
              <p className="mt-2 text-lg leading-relaxed max-w-[44rem]">{result.summary}</p>
            </section>

            <section aria-labelledby="risks" className="mt-8">
              <h3 id="risks" className="text-lg font-extrabold">What to check</h3>
              <ul className="rg-line mt-3 space-y-3" style={{ ['--line' as string]: 'var(--line-1)' }}>
                {result.risks.map((r) => <li key={r} className="rg-station pl-2 leading-relaxed">{r}</li>)}
              </ul>
            </section>

            <section aria-labelledby="files" className="mt-8">
              <h3 id="files" className="text-lg font-extrabold">Files touched</h3>
              <ul className="mt-3 divide-y divide-[var(--border-color)] border-y border-[var(--border-color)]">
                {result.files.map((f) => (
                  <li key={f.path} className="py-3 grid grid-cols-[8px_1fr] gap-x-4">
                    <span aria-hidden="true" className="rounded-full" style={{ background: STATUS_LINE[f.status] || 'var(--line-5)' }} />
                    <div className="min-w-0">
                      <p className="flex flex-wrap gap-x-3 items-baseline">
                        <span className="font-mono font-semibold break-all">{f.path}</span>
                        <span className="text-sm text-[var(--muted)]">{f.status}, +{f.additions} −{f.deletions}</span>
                      </p>
                      {f.note && <p className="mt-1 text-[var(--muted)]">{f.note}</p>}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          </article>
        )}
      </main>
    </div>
  );
}
