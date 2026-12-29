'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import SiteHeader from '@/components/SiteHeader';
import { guidePost } from '@/utils/guideApi';

interface PathResult {
  repo: string;
  files: { path: string; reason: string; url: string }[];
  quiz: { question: string; answer: string; file: string | null }[];
}

export default function JoinerPathPage() {
  const { owner, repo } = useParams<{ owner: string; repo: string }>();
  const search = useSearchParams();
  const type = search.get('type') || 'github';
  const repoUrl = decodeURIComponent(search.get('repo_url') || `https://github.com/${owner}/${repo}`);
  const wikiHref = `/${owner}/${repo}?${new URLSearchParams({ type, repo_url: encodeURIComponent(repoUrl) })}`;

  const [result, setResult] = useState<PathResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let live = true;
    guidePost<PathResult>('path', { repo_url: repoUrl, type })
      .then((r) => live && setResult(r))
      .catch((e: Error) => live && setError(e.message))
      .finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [repoUrl, type, attempt]);

  const retry = () => {
    setError(null);
    setLoading(true);
    setAttempt((n) => n + 1);
  };

  return (
    <div className="min-h-screen px-4 py-4 md:px-8 md:py-6 max-w-[1000px] mx-auto w-full">
      <SiteHeader />
      <main className="pt-8 pb-16">
        <Link href={wikiHref} className="text-sm font-semibold text-[var(--accent-primary)] underline underline-offset-4">
          Back to the {owner}/{repo} wiki
        </Link>
        <h1 className="mt-3 text-4xl sm:text-5xl font-black tracking-[-0.03em]">Your first week on {repo}</h1>
        <p className="mt-3 text-lg text-[var(--muted)] max-w-[40rem]">
          Read these ten files in order. Each stop says why it matters now. Then check your bearings with five questions.
        </p>

        {loading && (
          <div role="status" className="mt-10 flex items-center gap-4">
            <span aria-hidden="true" className="flex gap-2">
              {[0, 1, 2].map((i) => (
                <span key={i} className="w-4 h-4 rounded-full border-4 border-[var(--line-3)] bg-[var(--station-fill)] animate-pulse" style={{ animationDelay: `${i * 0.2}s` }} />
              ))}
            </span>
            <span>Planning your route through the code. This takes 20 to 60 seconds.</span>
          </div>
        )}

        {error && (
          <div role="alert" className="mt-10 rounded-[10px] border-2 border-[var(--highlight)] p-5">
            <p className="font-bold text-[var(--highlight)]">Could not build the reading path.</p>
            <p className="mt-1">{error}</p>
            <button type="button" onClick={retry} className="btn-japanese mt-4">Try again</button>
          </div>
        )}

        {result && !loading && (
          <>
            <section aria-labelledby="route" className="mt-10">
              <h2 id="route" className="text-2xl font-extrabold tracking-[-0.02em]">Reading order</h2>
              <ol className="rg-line mt-6 space-y-6" style={{ ['--line' as string]: 'var(--line-3)' }}>
                {result.files.map((f, i) => (
                  <li key={f.path} className="rg-station pl-2" data-current={i === 0 ? 'true' : undefined}>
                    <div className="flex flex-wrap items-baseline gap-x-3">
                      <span className="text-sm font-black text-[var(--muted)] w-6">{i + 1}</span>
                      <a href={f.url} target="_blank" rel="noopener noreferrer"
                        className="font-mono font-semibold break-all text-[var(--foreground)] underline decoration-[var(--line-3)] decoration-2 underline-offset-4 hover:text-[var(--accent-primary)]">
                        {f.path}
                      </a>
                    </div>
                    {f.reason && <p className="mt-1 ml-9 text-[var(--muted)] leading-relaxed">{f.reason}</p>}
                  </li>
                ))}
              </ol>
            </section>

            {result.quiz.length > 0 && (
              <section aria-labelledby="quiz" className="mt-14">
                <h2 id="quiz" className="text-2xl font-extrabold tracking-[-0.02em]">Check your bearings</h2>
                <p className="mt-2 text-[var(--muted)]">Answer in your head first, then open the answer.</p>
                <ol className="mt-6 space-y-4">
                  {result.quiz.map((q, i) => (
                    <li key={q.question} className="rounded-[10px] border border-[var(--border-color)] bg-[var(--card-bg)] p-4">
                      <p className="font-bold"><span className="text-[var(--muted)] mr-2">Q{i + 1}</span>{q.question}</p>
                      <details className="mt-3 group">
                        <summary className="cursor-pointer w-fit text-sm font-bold text-[var(--accent-primary)] underline underline-offset-4">
                          <span className="group-open:hidden">Show answer</span>
                          <span className="hidden group-open:inline">Hide answer</span>
                        </summary>
                        <p className="mt-2 leading-relaxed">{q.answer}</p>
                        {q.file && <p className="mt-1 text-sm text-[var(--muted)]">Proof in <span className="font-mono">{q.file}</span></p>}
                      </details>
                    </li>
                  ))}
                </ol>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
