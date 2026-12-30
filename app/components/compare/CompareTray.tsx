import { Scale, X } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { SaveMenu } from '~/components/shortlist/SaveMenu';
import {
  clearCompare,
  COMPARE_MAX,
  compareHref,
  entryRef,
  getCompareItems,
  toggleCompare,
  useCompareItems,
  type CompareItem,
} from '~/lib/compare';
import { isOverlayOpen, isTyping } from '~/lib/keyboard';
import { toast } from '~/lib/toast';

/**
 * The entries picked for comparison, docked at the bottom of every page so
 * picks can be gathered across tables and categories. Hidden while nothing is
 * picked, and on the compare page itself.
 *
 * It comes last in the page, hundreds of Tab stops after the table row that
 * brought it up. So "c" opens the comparison from anywhere, and every pick is
 * announced along with that key.
 */
export function CompareTray() {
  const items = useCompareItems();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const shown = items.length > 0 && !pathname.startsWith('/compare');
  const href = items.length >= 2 ? compareHref(items.map((item) => item.ref)) : null;

  useEffect(() => {
    if (!shown) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'c' || e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTyping(e.target) || isOverlayOpen()) return;
      e.preventDefault();
      if (href) navigate(href);
      else toast('Pick one more to compare');
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [shown, href, navigate]);

  return (
    <>
      <PickAnnouncer items={items} />
      {shown && <Tray items={items} href={href} />}
    </>
  );
}

/**
 * Says what was just picked or removed. Written to the page by hand: only a
 * change is news, not the picks a page loads with.
 */
function PickAnnouncer({ items }: { items: CompareItem[] }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const beforeRef = useRef<CompareItem[] | null>(null);
  useEffect(() => {
    // The first render does not have this device's picks yet; the store does
    const before = beforeRef.current ?? getCompareItems();
    beforeRef.current = items;
    if (!ref.current) return;
    const text = describePick(before, items);
    if (text) ref.current.textContent = text;
  }, [items]);
  return <p ref={ref} className="sr-only" role="status" />;
}

function describePick(before: CompareItem[], now: CompareItem[]): string | null {
  const missingFrom = (list: CompareItem[], item: CompareItem) =>
    !list.some((other) => other.ref === item.ref);
  const added = now.filter((item) => missingFrom(before, item));
  const removed = before.filter((item) => missingFrom(now, item));
  if (now.length === 0 && removed.length > 0) return 'Comparison cleared.';
  // More than one at once is a page loading its picks, not a person picking
  if (added.length + removed.length !== 1) return null;
  const what = added[0]
    ? `${added[0].name} added to comparison, ${now.length} of ${COMPARE_MAX}.`
    : `${removed[0].name} removed from comparison.`;
  return `${what} ${now.length >= 2 ? 'Press C to compare.' : 'Pick one more to compare.'}`;
}

function Tray({ items, href }: { items: CompareItem[]; href: string | null }) {
  return (
    <aside className="compare-tray" aria-label="Entries picked for comparison">
      <span className="compare-tray-title">
        <Scale size={16} aria-hidden="true" />
        Compare
      </span>
      <ul className="compare-tray-items">
        {items.map((item) => (
          <li key={item.ref} className="compare-tray-item">
            <Link to={`/${item.ref}`}>{item.name}</Link>
            <button
              type="button"
              aria-label={`Remove ${item.name} from the comparison`}
              onClick={() => toggleCompare(item)}
            >
              <X size={12} />
            </button>
          </li>
        ))}
      </ul>
      {href ? (
        <Link className="btn btn--primary btn--sm" to={href} aria-keyshortcuts="c">
          Compare {items.length}
          <kbd className="compare-tray-kbd" aria-hidden="true">
            c
          </kbd>
        </Link>
      ) : (
        <span className="compare-tray-hint">Pick one more to compare</span>
      )}
      <SaveMenu items={items} className="btn btn--ghost btn--sm" />
      <button type="button" className="btn btn--ghost btn--sm" onClick={clearCompare}>
        Clear
      </button>
    </aside>
  );
}

/**
 * Add an entry to (or take it out of) the comparison. Used on entry pages;
 * tables have a checkbox per row for the same thing.
 */
export function CompareButton({
  categoryId,
  entryId,
  name,
  className = 'btn btn--outline btn--sm',
}: {
  categoryId: string;
  entryId: string;
  name: string;
  className?: string;
}) {
  const items = useCompareItems();
  const ref = entryRef(categoryId, entryId);
  const picked = items.some((item) => item.ref === ref);

  return (
    <button
      type="button"
      className={`${className} compare-button${picked ? ' compare-button--on' : ''}`}
      aria-pressed={picked}
      onClick={() => {
        if (!toggleCompare({ ref, name })) {
          toast(`A comparison holds ${COMPARE_MAX} entries. Remove one to add another.`, 'error');
        }
      }}
    >
      <Scale size={15} aria-hidden="true" />
      {picked ? 'In comparison' : 'Compare'}
    </button>
  );
}
