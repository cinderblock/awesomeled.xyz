import { Search as SearchIcon } from 'lucide-react';
import { useEffect, useMemo, useRef } from 'react';
import { Link, useSearchParams } from 'react-router';
import { PageWrapper } from '~/components/layout/PageWrapper';
import { useHydrated } from '~/hooks/useHydrated';
import { useUrlText } from '~/hooks/useUrlText';
import { Breadcrumb } from '~/components/ui/Breadcrumb';
import { resultPath, SearchResult } from '~/components/search/SearchResult';
import { pageMeta } from '~/lib/meta';
import { newIssueUrl, SITE_NAME } from '~/lib/site';
import { SEARCH_EXAMPLES, searchIndex, shorterQueries, type SearchHit } from '~/lib/search';
import { useSearchIndex } from '~/lib/search-client';
import { CATEGORIES } from '~/lib/types';
import type { Route } from './+types/search';

// More than anyone will read, few enough to render instantly
const RESULT_LIMIT = 300;

export function meta(_args: Route.MetaArgs) {
  return pageMeta({
    title: 'Search',
    description: `Search every category on ${SITE_NAME} at once.`,
    path: '/search',
    // Result pages are not content: keep them out of search engines
    noindex: true,
  });
}

/**
 * /search?q=… — every match across all categories, grouped by category.
 * The same engine as the Ctrl/⌘+K palette, with room for the full list and a
 * URL that can be shared.
 */
export default function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  // The page is prerendered without a query: hydrate that way, then read ?q=
  const hydrated = useHydrated();
  const urlQuery = hydrated ? (searchParams.get('q') ?? '') : '';
  const [text, setText, sent] = useUrlText(urlQuery);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const { index, failed } = useSearchIndex(true);

  useEffect(
    () => () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    },
    []
  );

  const onChange = (value: string) => {
    setText(value);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      const q = value.trim();
      sent(q);
      setSearchParams(q ? { q } : {}, { replace: true });
    }, 200);
  };

  const query = text.trim();
  const hits = useMemo(
    () => (index && query ? searchIndex(index, query, RESULT_LIMIT) : []),
    [index, query]
  );

  const nothing = index != null && query !== '' && hits.length === 0;
  const shorter = useMemo(
    () => (index && nothing ? shorterQueries(index, query) : []),
    [index, nothing, query]
  );

  // Categories in order of their best hit
  const groups = useMemo(() => {
    const byCategory = new Map<string, SearchHit[]>();
    for (const hit of hits) {
      const list = byCategory.get(hit.doc.c);
      if (list) list.push(hit);
      else byCategory.set(hit.doc.c, [hit]);
    }
    return [...byCategory.entries()]
      .map(([id, list]) => ({ category: CATEGORIES.find((c) => c.id === id), hits: list }))
      .filter((group) => group.category)
      .sort((a, b) => b.hits[0].score - a.hits[0].score);
  }, [hits]);

  return (
    <PageWrapper>
      <Breadcrumb items={[{ label: 'Home', path: '/' }, { label: 'Search' }]} />

      <header className="page-header">
        <h1 className="page-title">Search</h1>
        <div className="search-page-input">
          <SearchIcon size={18} aria-hidden="true" />
          <input
            type="search"
            // The page exists to be typed into
            autoFocus
            aria-label="Search every category"
            placeholder="A part number, a maker, a protocol…"
            autoComplete="off"
            spellCheck={false}
            value={text}
            onChange={(e) => onChange(e.target.value)}
          />
        </div>
        <p className="search-page-status" aria-live="polite">
          {failed
            ? 'The search index could not be loaded. Check your connection and reload.'
            : !index
              ? 'Loading the index…'
              : !query
                ? `${index.docs.length} entries in ${CATEGORIES.length} categories.`
                : hits.length === 0
                  ? `Nothing matches “${query}”.`
                  : `${hits.length === RESULT_LIMIT ? `${RESULT_LIMIT}+` : hits.length} ${
                      hits.length === 1 ? 'result' : 'results'
                    } in ${groups.length} ${groups.length === 1 ? 'category' : 'categories'}.`}
        </p>
      </header>

      <div className="search-page-results">
        {nothing && (
          <div className="search-page-empty">
            <p className="search-page-suggestions">
              <span>{shorter.length > 0 ? 'Try fewer words:' : 'Try one of these:'}</span>
              {(shorter.length > 0 ? shorter : SEARCH_EXAMPLES).map((suggestion) => (
                <Link
                  key={suggestion}
                  className="search-example"
                  to={`/search?q=${encodeURIComponent(suggestion)}`}
                >
                  {suggestion}
                </Link>
              ))}
            </p>
            <p>
              Not on the list?{' '}
              <a
                href={newIssueUrl({
                  template: '2-new-entry.yml',
                  title: `Add: ${query}`,
                  name: query,
                })}
                target="_blank"
                rel="noopener noreferrer"
              >
                Tell us about it
              </a>{' '}
              or <Link to="/contribute">add it yourself</Link>.
            </p>
          </div>
        )}

        {groups.map(({ category, hits: categoryHits }) => (
          <section
            key={category!.id}
            className="search-page-group"
            style={{ '--chip-hue': category!.color.hue } as React.CSSProperties}
          >
            <h2 className="search-page-group-title">
              <Link to={category!.path}>{category!.name}</Link>
              <span className="search-page-group-count">{categoryHits.length}</span>
              <Link
                className="search-page-group-table"
                to={`${category!.path}?q=${encodeURIComponent(query)}`}
              >
                Open in the table
              </Link>
            </h2>
            <ul className="search-page-list">
              {categoryHits.map((hit) => (
                <li key={hit.doc.i}>
                  <Link className="search-result" to={resultPath(hit.doc)}>
                    <SearchResult doc={hit.doc} query={query} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}

        {index && !query && (
          <ul className="search-page-categories">
            {CATEGORIES.map((category) => (
              <li key={category.id}>
                <Link
                  to={category.path}
                  className="search-result-category"
                  style={{ '--chip-hue': category.color.hue } as React.CSSProperties}
                >
                  {category.name}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </PageWrapper>
  );
}
