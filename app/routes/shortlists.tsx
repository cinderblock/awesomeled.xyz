import { Pencil, Plus, Scale, Trash2, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { CompareButton } from '~/components/compare/CompareTray';
import { resultPath, SearchResult } from '~/components/search/SearchResult';
import { NewShortlist } from '~/components/shortlist/NewShortlist';
import { reportKept } from '~/components/shortlist/report';
import { Breadcrumb } from '~/components/ui/Breadcrumb';
import { useHydrated } from '~/hooks/useHydrated';
import { COMPARE_MAX, compareHref, entryRef, splitRef, type CompareItem } from '~/lib/compare';
import { pageMeta } from '~/lib/meta';
import type { SearchDoc } from '~/lib/search';
import { openSearch, useSearchIndex } from '~/lib/search-client';
import {
  addToShortlist,
  cleanName,
  deleteShortlist,
  findByName,
  removeFromShortlist,
  renameShortlist,
  SHORTLIST_NAME_MAX,
  useShortlists,
  type Shortlist,
} from '~/lib/shortlists';
import { SITE_NAME } from '~/lib/site';
import { toast } from '~/lib/toast';
import type { Route } from './+types/shortlists';

export function meta(_args: Route.MetaArgs) {
  return pageMeta({
    title: 'Shortlists',
    description: `Your own named sets of entries on ${SITE_NAME}, kept in your browser.`,
    path: '/shortlists',
    // Everyone sees their own lists here: nothing for search engines
    noindex: true,
  });
}

const countOf = (n: number) => `${n} ${n === 1 ? 'entry' : 'entries'}`;

/**
 * /shortlists: every named shortlist this browser holds. The lists know only
 * names; pictures, makers and key facts come from the search index, so an
 * entry shows what the database says today.
 */
export default function ShortlistsPage() {
  const lists = useShortlists();
  // The prerendered page knows no lists: don't say "none yet" to someone who has some
  const hydrated = useHydrated();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const { index } = useSearchIndex(lists.some((list) => list.items.length > 0));
  const docs = useMemo(
    () => index && new Map(index.docs.map(({ doc }) => [entryRef(doc.c, doc.i), doc])),
    [index]
  );

  return (
    <div className="container page-section shortlists-page">
      <Breadcrumb items={[{ label: 'Home', path: '/' }, { label: 'Shortlists' }]} />

      <header className="page-header">
        <h1 className="page-title" ref={titleRef} tabIndex={-1}>
          Shortlists
        </h1>
        <p className="page-description">
          Saved lists of entries, kept in this browser only. Clearing site data deletes them.
        </p>
      </header>

      <NewShortlist />

      {hydrated && lists.length === 0 && (
        <p className="shortlists-empty">
          No shortlists yet. Create one above, or use <strong>Save</strong> on any entry page.
        </p>
      )}

      {lists.map((list) => (
        <ShortlistSection
          key={list.id}
          list={list}
          lists={lists}
          docs={docs}
          onDeleted={() => titleRef.current?.focus()}
        />
      ))}
    </div>
  );
}

function ShortlistSection({
  list,
  lists,
  docs,
  onDeleted,
}: {
  list: Shortlist;
  lists: Shortlist[];
  /** The search index by ref, once it has loaded */
  docs: Map<string, SearchDoc> | null;
  onDeleted: () => void;
}) {
  const [mode, setMode] = useState<'view' | 'rename' | 'delete'>('view');
  const headingRef = useRef<HTMLHeadingElement>(null);
  const refs = list.items.map((item) => item.ref);
  // An entry that has left the database has nothing to compare
  const live = docs ? refs.filter((ref) => docs.has(ref)) : refs;

  // The button that was pressed is gone: put the keyboard back on the list
  const toHeading = () => requestAnimationFrame(() => headingRef.current?.focus());
  const backToView = () => {
    setMode('view');
    toHeading();
  };

  const add = () => {
    openSearch('', {
      prompt: `Add an entry to ${list.name}`,
      accept: (doc) => !refs.includes(entryRef(doc.c, doc.i)),
      onPick: (doc) => {
        reportKept(addToShortlist(list.id, [{ ref: entryRef(doc.c, doc.i), name: doc.n }]));
      },
    });
  };

  return (
    <section className="shortlist" aria-label={list.name}>
      <header className="shortlist-header">
        {mode === 'rename' ? (
          <RenameForm list={list} lists={lists} onDone={backToView} />
        ) : (
          <h2 className="shortlist-name" ref={headingRef} tabIndex={-1}>
            {list.name}{' '}
            {refs.length > 0 && <span className="shortlist-count">{countOf(refs.length)}</span>}
          </h2>
        )}
        {mode === 'view' && (
          <div className="shortlist-actions">
            {live.length > COMPARE_MAX && (
              <span className="shortlist-hint">To compare, pick up to {COMPARE_MAX} below</span>
            )}
            {live.length >= 2 && live.length <= COMPARE_MAX && (
              <Link className="btn btn--primary btn--sm" to={compareHref(live)}>
                <Scale size={15} aria-hidden="true" />
                Compare all
              </Link>
            )}
            <button type="button" className="btn btn--outline btn--sm" onClick={add}>
              <Plus size={15} aria-hidden="true" />
              Add an entry
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setMode('rename')}
            >
              <Pencil size={15} aria-hidden="true" />
              Rename
            </button>
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setMode('delete')}
            >
              <Trash2 size={15} aria-hidden="true" />
              Delete
            </button>
          </div>
        )}
        {mode === 'delete' && (
          <DeleteConfirm
            name={list.name}
            onKeep={backToView}
            onDelete={() => {
              if (reportKept(deleteShortlist(list.id), `Deleted “${list.name}”`)) onDeleted();
            }}
          />
        )}
      </header>

      {refs.length === 0 ? (
        <p className="shortlist-nothing">Nothing on this list yet.</p>
      ) : (
        <ul className="shortlist-items">
          {list.items.map((item) => (
            <ShortlistRow
              key={item.ref}
              item={item}
              doc={docs?.get(item.ref)}
              missing={docs != null && !docs.has(item.ref)}
              onRemove={() => {
                if (reportKept(removeFromShortlist(list.id, [item.ref]))) toHeading();
              }}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function ShortlistRow({
  item,
  doc,
  missing,
  onRemove,
}: {
  item: CompareItem;
  doc: SearchDoc | undefined;
  /** The database no longer has it: renamed, merged or removed */
  missing: boolean;
  onRemove: () => void;
}) {
  const { category, id } = splitRef(item.ref)!;
  const shown: SearchDoc = doc ?? { c: category, i: id, n: item.name };
  return (
    <li className="shortlist-item">
      {missing ? (
        <span className="search-result shortlist-item-gone">
          <span className="search-result-thumb" aria-hidden="true" />
          <span className="search-result-main">
            <span className="search-result-name">{item.name}</span>
            <span className="search-result-facts">This entry is no longer in the database</span>
          </span>
        </span>
      ) : (
        <>
          <Link className="search-result" to={resultPath(shown)}>
            <SearchResult doc={shown} query="" />
          </Link>
          <CompareButton
            categoryId={category}
            entryId={id}
            name={shown.n}
            className="btn btn--ghost btn--sm"
          />
        </>
      )}
      <button
        type="button"
        className="column-picker-icon-btn"
        aria-label={`Remove ${shown.n} from this shortlist`}
        onClick={onRemove}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </li>
  );
}

function RenameForm({
  list,
  lists,
  onDone,
}: {
  list: Shortlist;
  lists: Shortlist[];
  onDone: () => void;
}) {
  const [name, setName] = useState(list.name);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);
  const clean = cleanName(name);

  return (
    <form
      className="shortlist-rename"
      onSubmit={(event) => {
        event.preventDefault();
        if (!clean) return;
        const other = findByName(lists, clean);
        if (other && other.id !== list.id) {
          toast(`You already have “${other.name}”`, 'error');
          return;
        }
        if (reportKept(renameShortlist(list.id, clean))) onDone();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onDone();
      }}
    >
      <input
        ref={inputRef}
        className="input"
        type="text"
        aria-label={`New name for ${list.name}`}
        value={name}
        maxLength={SHORTLIST_NAME_MAX}
        autoComplete="off"
        onChange={(event) => setName(event.target.value)}
      />
      <button type="submit" className="btn btn--primary btn--sm" disabled={!clean}>
        Rename
      </button>
      <button type="button" className="btn btn--ghost btn--sm" onClick={onDone}>
        Cancel
      </button>
    </form>
  );
}

function DeleteConfirm({
  name,
  onKeep,
  onDelete,
}: {
  name: string;
  onKeep: () => void;
  onDelete: () => void;
}) {
  const keepRef = useRef<HTMLButtonElement>(null);
  useEffect(() => keepRef.current?.focus(), []);
  return (
    <div className="shortlist-actions" role="group" aria-label={`Delete ${name}?`}>
      <span>Delete this list?</span>
      <button type="button" className="btn btn--outline btn--sm" ref={keepRef} onClick={onKeep}>
        Keep it
      </button>
      <button type="button" className="btn btn--sm shortlist-delete" onClick={onDelete}>
        <Trash2 size={15} aria-hidden="true" />
        Delete
      </button>
    </div>
  );
}
