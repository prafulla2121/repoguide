'use client';

import React, { useState } from 'react';

// Import interfaces from the page component
interface WikiPage {
  id: string;
  title: string;
  content: string;
  filePaths: string[];
  importance: 'high' | 'medium' | 'low';
  relatedPages: string[];
  parentId?: string;
  isSection?: boolean;
  children?: string[];
}

interface WikiSection {
  id: string;
  title: string;
  pages: string[];
  subsections?: string[];
}

interface WikiStructure {
  id: string;
  title: string;
  description: string;
  pages: WikiPage[];
  sections: WikiSection[];
  rootSections: string[];
}

interface WikiTreeViewProps {
  wikiStructure: WikiStructure;
  currentPageId: string | undefined;
  onPageSelect: (pageId: string) => void;
  messages?: {
    pages?: string;
    [key: string]: string | undefined;
  };
}

const WikiTreeView: React.FC<WikiTreeViewProps> = ({
  wikiStructure,
  currentPageId,
  onPageSelect,
}) => {
  const [expandedSections, setExpandedSections] = useState<Set<string>>(
    new Set(wikiStructure.rootSections)
  );

  const toggleSection = (sectionId: string, event: React.MouseEvent) => {
    event.stopPropagation();
    setExpandedSections(prev => {
      const newSet = new Set(prev);
      if (newSet.has(sectionId)) {
        newSet.delete(sectionId);
      } else {
        newSet.add(sectionId);
      }
      return newSet;
    });
  };

  // RepoGuide: each top-level section is a transit line; its pages are stations.
  const lineFor = (sectionId: string) => {
    const i = Math.max(0, wikiStructure.rootSections.indexOf(sectionId));
    return `var(--line-${(i % 5) + 1})`;
  };

  const renderSection = (sectionId: string, level = 0, line = lineFor(sectionId)) => {
    const section = wikiStructure.sections.find(s => s.id === sectionId);
    if (!section) return null;

    const isExpanded = expandedSections.has(sectionId);

    return (
      <div key={sectionId} className="mb-3" style={{ ['--line' as string]: line }}>
        <button
          aria-expanded={isExpanded}
          className={`flex items-center w-full text-left px-1 py-1.5 rounded-md text-sm text-[var(--foreground)] hover:bg-[var(--background)]/70 ${
            level === 0 ? 'font-extrabold' : 'font-bold'
          }`}
          onClick={(e) => toggleSection(sectionId, e)}
        >
          {level === 0 && <span aria-hidden="true" className="w-4 h-4 rounded-full mr-2 shrink-0" style={{ background: line }} />}
          <span className="truncate">{section.title}</span>
          <span aria-hidden="true" className="ml-auto pl-2 text-xs font-semibold text-[var(--muted)]">{isExpanded ? '−' : '+'}</span>
        </button>

        {isExpanded && (
          <div className="rg-line mt-1 space-y-0.5">
            {/* Render pages in this section */}
            {section.pages.map(pageId => {
              const page = wikiStructure.pages.find(p => p.id === pageId);
              if (!page) return null;

              return (
                <button
                  key={pageId}
                  aria-current={currentPageId === pageId ? 'page' : undefined}
                  className={`rg-station block w-full text-left px-2 py-1.5 rounded-md text-sm ${
                    currentPageId === pageId
                      ? 'font-extrabold text-[var(--foreground)] bg-[var(--background)]'
                      : 'text-[var(--foreground)] hover:bg-[var(--background)]'
                  }`}
                  onClick={() => onPageSelect(pageId)}
                >
                  <span className="line-clamp-2">{page.title}</span>
                </button>
              );
            })}

            {/* Render subsections recursively */}
            {section.subsections?.map(subsectionId =>
              renderSection(subsectionId, level + 1, line)
            )}
          </div>
        )}
      </div>
    );
  };

  // If there are no sections defined yet, or if sections/rootSections are empty arrays, fall back to the flat list view
  if (!wikiStructure.sections || wikiStructure.sections.length === 0 || !wikiStructure.rootSections || wikiStructure.rootSections.length === 0) {
    return (
      <ul className="rg-line space-y-0.5" style={{ ['--line' as string]: 'var(--line-2)' }}>
        {wikiStructure.pages.map(page => (
          <li key={page.id}>
            <button
              aria-current={currentPageId === page.id ? 'page' : undefined}
              className={`rg-station block w-full text-left px-2 py-1.5 rounded-md text-sm ${
                currentPageId === page.id
                  ? 'font-extrabold text-[var(--foreground)] bg-[var(--background)]'
                  : 'text-[var(--foreground)] hover:bg-[var(--background)]'
              }`}
              onClick={() => onPageSelect(page.id)}
            >
              <span className="line-clamp-2">{page.title}</span>
            </button>
          </li>
        ))}
      </ul>
    );
  }


  return (
    <div className="space-y-1">
      {wikiStructure.rootSections.map(sectionId => {
        const section = wikiStructure.sections.find(s => s.id === sectionId);
        if (!section) {
          console.warn(`WikiTreeView: Could not find section with id ${sectionId}`);
          return null;
        }
        return renderSection(sectionId);
      })}
    </div>
  );
};

export default WikiTreeView;
