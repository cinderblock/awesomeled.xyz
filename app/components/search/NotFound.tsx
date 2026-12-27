import { Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { withBase } from '~/lib/base';
import { entryAtAddress, queryFromPath, searchIndex } from '~/lib/search';
import { openSearch, useSearchIndex } from '~/lib/search-client';
import { CATEGORIES } from '~/lib/types';
import { resultPath, SearchResult } from './SearchResult';

/**
 * Every address here is in lower case, and a static host takes "/Pixels" for
 * another page. True until the lower-case address has turned out to be missing
 * as well; where it exists, the visitor is taken there.
 */
function useLowerCaseAddress(): boolean {
  const { pathname, search, hash } = useLocation();
  const navigate = useNavigate();
  const lower = pathname.toLowerCase();
  const [missing, setMissing] = useState<string | null>(null);
  const trying = lower !== pathname && missing !== lower;
  useEffect(() => {
    if (!trying) return;
    let left = false;
    fetch(withBase(lower), { method: 'HEAD' })
      .then((res) => res.ok)
      .catch(() => false)
      .then((exists) => {
        if (left) return;
        if (exists) navigate(lower + search + hash, { replace: true });
        else setMissing(lower);
      });
    return () => {
      left = true;
    };
  }, [trying, lower, search, hash, navigate]);
  return trying;
}

/**
 * The page for a URL that leads nowhere. Entries get renamed and links get
 * mistyped, so an address that names one entry in another way goes to it, and
 * any other is searched for, to offer the closest entries.
 */
export function NotFound() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const query = queryFromPath(pathname);
  const tryingLowerCase = useLowerCaseAddress();
  const { index, failed } = useSearchIndex(query !== '' && !tryingLowerCase);
  const meant = useMemo(() => index && entryAtAddress(index, pathname), [index, pathname]);
  useEffect(() => {
    if (meant && !tryingLowerCase) navigate(resultPath(meant), { replace: true });
  }, [meant, tryingLowerCase, navigate]);
  const suggestions = useMemo(
    () => (index && query ? searchIndex(index, query, 6) : []),
    [index, query]
  );

  if (tryingLowerCase || meant || (query && !index && !failed)) {
    return (
      <div className="container page-section">
        <div className="not-found" role="status">
          <h1 className="not-found-title">Looking for this page…</h1>
        </div>
      </div>
    );
  }

  return (
    <div className="container page-section">
      <div className="not-found">
        <p className="not-found-code">404</p>
        <h1 className="not-found-title">There is nothing at this address</h1>
        <p className="not-found-text">
          The page may have been renamed, or the link may be mistyped.
        </p>

        {suggestions.length > 0 && (
          <section className="not-found-suggestions" aria-label="Closest entries">
            <h2>Were you looking for one of these?</h2>
            <ul className="search-page-list">
              {suggestions.map((hit) => (
                <li key={`${hit.doc.c}/${hit.doc.i}`}>
                  <Link className="search-result" to={resultPath(hit.doc)}>
                    <SearchResult doc={hit.doc} query={query} />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

        <div className="not-found-actions">
          <button type="button" className="btn btn--primary" onClick={() => openSearch(query)}>
            <Search size={16} />
            Search the whole list
          </button>
          <Link to="/" className="btn btn--outline">
            Go to the home page
          </Link>
        </div>

        <nav className="not-found-categories" aria-label="Browse by category">
          {CATEGORIES.map((category) => (
            <Link
              key={category.id}
              to={category.path}
              className="search-result-category"
              style={{ '--chip-hue': category.color.hue } as React.CSSProperties}
            >
              {category.name}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
