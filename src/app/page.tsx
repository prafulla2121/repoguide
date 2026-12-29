'use client';

import React, { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import SiteHeader from '@/components/SiteHeader';
import TransitMap from '@/components/TransitMap';
import ConfigurationModal from '@/components/ConfigurationModal';
import ProcessedProjects from '@/components/ProcessedProjects';
import { extractUrlPath, extractUrlDomain } from '@/utils/urlDecoder';
import { useProcessedProjects } from '@/hooks/useProcessedProjects';

import { useLanguage } from '@/contexts/LanguageContext';

export default function Home() {
  const router = useRouter();
  const { language, setLanguage, messages, supportedLanguages } = useLanguage();
  const { projects, isLoading: projectsLoading } = useProcessedProjects();

  const [repositoryInput, setRepositoryInput] = useState('https://github.com/go-chi/chi');

  // Provider-based model selection state
  const [provider, setProvider] = useState<string>('');
  const [model, setModel] = useState<string>('');
  const [isCustomModel, setIsCustomModel] = useState<boolean>(false);
  const [customModel, setCustomModel] = useState<string>('');

  // Wiki type state - default to comprehensive view
  const [isComprehensiveView, setIsComprehensiveView] = useState<boolean>(true);

  const [excludedDirs, setExcludedDirs] = useState('');
  const [excludedFiles, setExcludedFiles] = useState('');
  const [includedDirs, setIncludedDirs] = useState('');
  const [includedFiles, setIncludedFiles] = useState('');
  const [selectedPlatform, setSelectedPlatform] = useState<'github' | 'gitlab' | 'bitbucket'>('github');
  const [accessToken, setAccessToken] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState<string>(language);

  const REPO_CONFIG_CACHE_KEY = 'repoguideRepoConfigCache';

  const loadConfigFromCache = (repoUrl: string) => {
    if (!repoUrl) return;
    try {
      const cachedConfigs = localStorage.getItem(REPO_CONFIG_CACHE_KEY);
      if (cachedConfigs) {
        const configs = JSON.parse(cachedConfigs);
        const config = configs[repoUrl.trim()];
        if (config) {
          setSelectedLanguage(config.selectedLanguage || language);
          setIsComprehensiveView(config.isComprehensiveView === undefined ? true : config.isComprehensiveView);
          setProvider(config.provider || '');
          setModel(config.model || '');
          setIsCustomModel(config.isCustomModel || false);
          setCustomModel(config.customModel || '');
          setSelectedPlatform(config.selectedPlatform || 'github');
          setExcludedDirs(config.excludedDirs || '');
          setExcludedFiles(config.excludedFiles || '');
          setIncludedDirs(config.includedDirs || '');
          setIncludedFiles(config.includedFiles || '');
        }
      }
    } catch (error) {
      console.error('Error loading config from localStorage:', error);
    }
  };

  const handleRepositoryInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const newRepoUrl = e.target.value;
    setRepositoryInput(newRepoUrl);
    if (newRepoUrl.trim() === "") {
      // Optionally reset fields if input is cleared
    } else {
        loadConfigFromCache(newRepoUrl);
    }
  };

  useEffect(() => {
    if (repositoryInput) {
      loadConfigFromCache(repositoryInput);
    }
  }, []);


  // Authentication state
  const [authRequired, setAuthRequired] = useState<boolean>(false);
  const [authCode, setAuthCode] = useState<string>('');
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);

  // Sync the language context with the selectedLanguage state
  useEffect(() => {
    setLanguage(selectedLanguage);
  }, [selectedLanguage, setLanguage]);

  // Fetch authentication status on component mount
  useEffect(() => {
    const fetchAuthStatus = async () => {
      try {
        setIsAuthLoading(true);
        const response = await fetch('/api/auth/status');
        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }
        const data = await response.json();
        setAuthRequired(data.auth_required);
      } catch (err) {
        console.error("Failed to fetch auth status:", err);
        // Assuming auth is required if fetch fails to avoid blocking UI for safety
        setAuthRequired(true);
      } finally {
        setIsAuthLoading(false);
      }
    };

    fetchAuthStatus();
  }, []);

  // Parse repository URL/input and extract owner and repo
  const parseRepositoryInput = (input: string): {
    owner: string,
    repo: string,
    type: string,
    fullPath?: string,
    localPath?: string
  } | null => {
    input = input.trim();

    let owner = '', repo = '', type = 'github', fullPath;
    let localPath: string | undefined;

    const customGitRegex = /^(?:https?:\/\/)?([^\/]+)\/(.+?)\/([^\/]+)(?:\.git)?\/?$/;

    // owner/repo shorthand means GitHub
    if (/^[\w.-]+\/[\w.-]+$/.test(input)) input = `https://github.com/${input}`;

    if (customGitRegex.test(input)) {
      // Detect repository type based on domain
      const domain = extractUrlDomain(input);
      if (domain?.includes('github.com')) {
        type = 'github';
      } else if (domain?.includes('gitlab.com') || domain?.includes('gitlab.')) {
        type = 'gitlab';
      } else if (domain?.includes('bitbucket.org') || domain?.includes('bitbucket.')) {
        type = 'bitbucket';
      } else {
        type = 'web'; // fallback for other git hosting services
      }

      fullPath = extractUrlPath(input)?.replace(/\.git$/, '');
      const parts = fullPath?.split('/') ?? [];
      if (parts.length >= 2) {
        repo = parts[parts.length - 1] || '';
        owner = parts[parts.length - 2] || '';
      }
    }
    // Unsupported URL formats
    else {
      console.error('Unsupported URL format:', input);
      return null;
    }

    if (!owner || !repo) {
      return null;
    }

    // Clean values
    owner = owner.trim();
    repo = repo.trim();

    // Remove .git suffix if present
    if (repo.endsWith('.git')) {
      repo = repo.slice(0, -4);
    }

    return { owner, repo, type, fullPath, localPath };
  };

  // State for configuration modal
  const [isConfigModalOpen, setIsConfigModalOpen] = useState(false);

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    // Parse repository input to validate
    const parsedRepo = parseRepositoryInput(repositoryInput);

    if (!parsedRepo) {
      setError('Invalid repository format. Use "owner/repo", GitHub/GitLab/BitBucket URL, or a local folder path like "/path/to/folder" or "C:\\path\\to\\folder".');
      return;
    }

    // If valid, open the configuration modal
    setError(null);
    setIsConfigModalOpen(true);
  };

  const validateAuthCode = async () => {
    try {
      if(authRequired) {
        if(!authCode) {
          return false;
        }
        const response = await fetch('/api/auth/validate', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({'code': authCode})
        });
        if (!response.ok) {
          return false;
        }
        const data = await response.json();
        return data.success || false;
      }
    } catch {
      return false;
    }
    return true;
  };

  const handleGenerateWiki = async () => {

    // Check authorization code
    const validation = await validateAuthCode();
    if(!validation) {
      setError(`Failed to validate the authorization code`);
      console.error(`Failed to validate the authorization code`);
      setIsConfigModalOpen(false);
      return;
    }

    // Prevent multiple submissions
    if (isSubmitting) {
      console.log('Form submission already in progress, ignoring duplicate click');
      return;
    }

    try {
      const currentRepoUrl = repositoryInput.trim();
      if (currentRepoUrl) {
        const existingConfigs = JSON.parse(localStorage.getItem(REPO_CONFIG_CACHE_KEY) || '{}');
        const configToSave = {
          selectedLanguage,
          isComprehensiveView,
          provider,
          model,
          isCustomModel,
          customModel,
          selectedPlatform,
          excludedDirs,
          excludedFiles,
          includedDirs,
          includedFiles,
        };
        existingConfigs[currentRepoUrl] = configToSave;
        localStorage.setItem(REPO_CONFIG_CACHE_KEY, JSON.stringify(existingConfigs));
      }
    } catch (error) {
      console.error('Error saving config to localStorage:', error);
    }

    setIsSubmitting(true);

    // Parse repository input
    const parsedRepo = parseRepositoryInput(repositoryInput);

    if (!parsedRepo) {
      setError('Invalid repository format. Use "owner/repo", GitHub/GitLab/BitBucket URL, or a local folder path like "/path/to/folder" or "C:\\path\\to\\folder".');
      setIsSubmitting(false);
      return;
    }

    const { owner, repo, type, localPath } = parsedRepo;

    // Store tokens in query params if they exist
    const params = new URLSearchParams();
    if (accessToken) {
      params.append('token', accessToken);
    }
    // Always include the type parameter
    params.append('type', (type === 'local' || type === 'web' ? selectedPlatform : type) || 'github');
    // Add local path if it exists
    if (localPath) {
      params.append('local_path', encodeURIComponent(localPath));
    } else {
      const url = repositoryInput.trim();
      params.append('repo_url', encodeURIComponent(/^[\w.-]+\/[\w.-]+$/.test(url) ? `https://github.com/${url}` : url));
    }
    // Add model parameters
    params.append('provider', provider);
    params.append('model', model);
    if (isCustomModel && customModel) {
      params.append('custom_model', customModel);
    }
    // Add file filters configuration
    if (excludedDirs) {
      params.append('excluded_dirs', excludedDirs);
    }
    if (excludedFiles) {
      params.append('excluded_files', excludedFiles);
    }
    if (includedDirs) {
      params.append('included_dirs', includedDirs);
    }
    if (includedFiles) {
      params.append('included_files', includedFiles);
    }

    // Add language parameter
    params.append('language', selectedLanguage);

    // Add comprehensive parameter
    params.append('comprehensive', isComprehensiveView.toString());

    const queryString = params.toString() ? `?${params.toString()}` : '';

    // Navigate to the dynamic route
    router.push(`/${owner}/${repo}${queryString}`);

    // The isSubmitting state will be reset when the component unmounts during navigation
  };

  const examples = ['pallets/itsdangerous', 'go-chi/chi', 'sindresorhus/ky'];

  const trip = [
    { title: 'Paste a link', body: 'Any public GitHub, GitLab or Bitbucket repo under 30 MB and 2,000 files.' },
    { title: 'RepoGuide reads the code', body: 'It clones the repo and indexes every file with free Gemini embeddings.' },
    { title: 'Read the map', body: 'A wiki with architecture diagrams, plus the ten files to read first and a short quiz.' },
    { title: 'Ask anything', body: 'Chat answers come from the code itself and link to the file and line.' },
  ];

  const tools = [
    { line: 'var(--line-2)', title: 'Wiki and diagrams', body: 'Pages for each part of the system, with flow and sequence diagrams drawn as transit lines.', href: null },
    { line: 'var(--line-3)', title: 'New-joiner path', body: 'The ten files to read first, in order, with one line on why, then five questions to check you got it.', href: null },
    { line: 'var(--line-1)', title: 'PR explainer', body: 'Paste a pull request. Get a plain-English summary, every file it touches, and what a reviewer should worry about.', href: '/pr' },
  ];

  return (
    <div className="min-h-screen flex flex-col px-4 py-4 md:px-8 md:py-6 max-w-[1200px] mx-auto w-full">
      <SiteHeader current="/" />

      <main className="flex-1">
        <section className="grid lg:grid-cols-[1fr_1.1fr] gap-10 lg:gap-14 items-center pt-10 md:pt-16 pb-12">
          <div>
            <h1 className="text-[2.4rem] leading-[1.05] sm:text-6xl font-black tracking-[-0.035em] text-[var(--foreground)]">
              Find your way around any codebase.
            </h1>
            <p className="mt-5 text-lg leading-relaxed text-[var(--muted)] max-w-[34rem]">
              Paste a repository link. RepoGuide reads the code and draws it as a transit map: a wiki with
              architecture diagrams, a reading path for your first week, and a chat that answers with the file and line.
            </p>

            <form onSubmit={handleFormSubmit} className="mt-8 max-w-[36rem]">
              <label htmlFor="repo" className="block text-sm font-bold mb-2">Repository link</label>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="repo"
                  type="text"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  value={repositoryInput}
                  onChange={handleRepositoryInputChange}
                  placeholder="https://github.com/owner/repo"
                  aria-invalid={!!error}
                  aria-describedby={error ? 'repo-error' : 'repo-hint'}
                  className="input-japanese flex-1 min-w-0 py-3 text-base font-mono"
                />
                <button type="submit" className="btn-japanese py-3 disabled:opacity-50" disabled={isSubmitting}>
                  {isSubmitting ? 'Opening the map…' : 'Map this repo'}
                </button>
              </div>
              {error ? (
                <p id="repo-error" role="alert" className="mt-2 text-sm font-semibold text-[var(--highlight)]">{error}</p>
              ) : (
                <p id="repo-hint" className="mt-2 text-sm text-[var(--muted)]">
                  Free demo on the Gemini free tier: public repos only, three new maps a day per visitor.
                </p>
              )}
              <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
                <span className="text-[var(--muted)]">Try</span>
                {examples.map((ex) => (
                  <button
                    key={ex}
                    type="button"
                    onClick={() => { setRepositoryInput(`https://github.com/${ex}`); setError(null); }}
                    className="font-mono px-2.5 py-1 rounded-md border border-[var(--border-color)] bg-[var(--card-bg)] hover:border-[var(--accent-primary)]"
                  >
                    {ex}
                  </button>
                ))}
              </div>
            </form>
          </div>

          <div className="rounded-[14px] border border-[var(--border-color)] bg-[var(--card-bg)] p-4 sm:p-6 shadow-custom">
            <TransitMap />
          </div>
        </section>

        <section aria-labelledby="trip" className="py-10 border-t-2 border-[var(--border-color)]">
          <h2 id="trip" className="text-2xl font-extrabold tracking-[-0.02em]">How a trip works</h2>
          <ol className="mt-8 grid gap-8 md:grid-cols-4 md:gap-4 relative">
            <span aria-hidden="true" className="hidden md:block absolute left-3 right-3 top-[13px] h-[6px] rounded-full bg-[var(--line-2)]" />
            <span aria-hidden="true" className="md:hidden absolute left-[13px] top-3 bottom-3 w-[6px] rounded-full bg-[var(--line-2)]" />
            {trip.map((step, i) => (
              <li key={step.title} className="relative pl-12 md:pl-0">
                <span className="absolute left-0 md:static inline-flex w-8 h-8 rounded-full items-center justify-center bg-[var(--station-fill)] border-4 border-[var(--line-2)] text-sm font-black">
                  {i + 1}
                </span>
                <h3 className="md:mt-4 font-extrabold text-lg">{step.title}</h3>
                <p className="mt-1 text-[var(--muted)] leading-relaxed">{step.body}</p>
              </li>
            ))}
          </ol>
        </section>

        <section aria-labelledby="lines" className="py-10 border-t-2 border-[var(--border-color)]">
          <h2 id="lines" className="text-2xl font-extrabold tracking-[-0.02em]">Three lines from one link</h2>
          <ul className="mt-6 divide-y divide-[var(--border-color)]">
            {tools.map((tool) => (
              <li key={tool.title} className="py-5 grid grid-cols-[10px_1fr] sm:grid-cols-[10px_16rem_1fr] gap-x-5 gap-y-1 items-start">
                <span aria-hidden="true" className="row-span-2 sm:row-span-1 self-stretch rounded-full" style={{ background: tool.line }} />
                <h3 className="font-extrabold text-lg">
                  {tool.href ? <Link href={tool.href} className="underline decoration-2 underline-offset-4 hover:text-[var(--accent-primary)]">{tool.title}</Link> : tool.title}
                </h3>
                <p className="text-[var(--muted)] leading-relaxed">{tool.body}</p>
              </li>
            ))}
          </ul>
        </section>

        {!projectsLoading && projects.length > 0 && (
          <section aria-labelledby="recent" className="py-10 border-t-2 border-[var(--border-color)]">
            <h2 id="recent" className="text-2xl font-extrabold tracking-[-0.02em] mb-6">Recently mapped</h2>
            <ProcessedProjects showHeader={false} maxItems={6} messages={messages} className="w-full" />
          </section>
        )}
      </main>

      <footer className="mt-6 py-6 border-t-2 border-[var(--border-color)] text-sm text-[var(--muted)] flex flex-wrap gap-x-6 gap-y-2 justify-between">
        <p>
          Built on <a className="underline" href="https://github.com/AsyncFuncAI/deepwiki-open" target="_blank" rel="noopener noreferrer">deepwiki-open</a> (MIT).
          RepoGuide additions by Prafulla Purohit.
        </p>
        <a className="underline" href="https://github.com/prafulla2121/repoguide" target="_blank" rel="noopener noreferrer">Source on GitHub</a>
      </footer>

      <ConfigurationModal
        isOpen={isConfigModalOpen}
        onClose={() => setIsConfigModalOpen(false)}
        repositoryInput={repositoryInput}
        selectedLanguage={selectedLanguage}
        setSelectedLanguage={setSelectedLanguage}
        supportedLanguages={supportedLanguages}
        isComprehensiveView={isComprehensiveView}
        setIsComprehensiveView={setIsComprehensiveView}
        provider={provider}
        setProvider={setProvider}
        model={model}
        setModel={setModel}
        isCustomModel={isCustomModel}
        setIsCustomModel={setIsCustomModel}
        customModel={customModel}
        setCustomModel={setCustomModel}
        selectedPlatform={selectedPlatform}
        setSelectedPlatform={setSelectedPlatform}
        accessToken={accessToken}
        setAccessToken={setAccessToken}
        excludedDirs={excludedDirs}
        setExcludedDirs={setExcludedDirs}
        excludedFiles={excludedFiles}
        setExcludedFiles={setExcludedFiles}
        includedDirs={includedDirs}
        setIncludedDirs={setIncludedDirs}
        includedFiles={includedFiles}
        setIncludedFiles={setIncludedFiles}
        onSubmit={handleGenerateWiki}
        isSubmitting={isSubmitting}
        authRequired={authRequired}
        authCode={authCode}
        setAuthCode={setAuthCode}
        isAuthLoading={isAuthLoading}
      />
    </div>
  );
}
