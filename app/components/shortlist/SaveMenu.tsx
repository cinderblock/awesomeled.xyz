import * as Popover from '@radix-ui/react-popover';
import { Bookmark, BookmarkCheck } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { Checkbox } from '~/components/ui/Checkbox';
import type { CompareItem } from '~/lib/compare';
import {
  addToShortlist,
  coverage,
  removeFromShortlist,
  useShortlists,
  type Shortlist,
} from '~/lib/shortlists';
import { NewShortlist } from './NewShortlist';
import { reportKept } from './report';

const CHECKED = { all: true, some: 'indeterminate', none: false } as const;

/**
 * "Save": puts one entry, or a whole comparison, on named shortlists. Opens a
 * small panel with a checkbox per list and a box to start a new one.
 */
export function SaveMenu({
  items,
  className = 'btn btn--outline btn--sm',
  disabled = false,
}: {
  items: CompareItem[];
  className?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const lists = useShortlists();
  const saved = lists.some((list) => coverage(list, items) === 'all');
  const what = items.length === 1 ? items[0].name : `${items.length} entries`;

  const toggle = (list: Shortlist, on: boolean) => {
    const refs = items.map((item) => item.ref);
    reportKept(on ? addToShortlist(list.id, items) : removeFromShortlist(list.id, refs));
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <button
          type="button"
          className={`${className} shortlist-save${saved ? ' shortlist-save--on' : ''}`}
          disabled={disabled}
        >
          {saved ? (
            <BookmarkCheck size={15} aria-hidden="true" />
          ) : (
            <Bookmark size={15} aria-hidden="true" />
          )}
          {saved ? 'Saved' : 'Save'}
        </button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="menu shortlist-menu"
          aria-label={`Save ${what} to a shortlist`}
          align="start"
          sideOffset={5}
          collisionPadding={8}
        >
          <p className="shortlist-menu-title">
            Save <strong>{what}</strong> to a shortlist
          </p>
          {lists.length > 0 && (
            <ul className="shortlist-menu-lists">
              {lists.map((list) => (
                <li key={list.id}>
                  <Checkbox
                    checked={CHECKED[coverage(list, items)]}
                    onChange={(on) => toggle(list, on)}
                  >
                    <span>{list.name}</span>{' '}
                    <span className="shortlist-count">
                      {list.items.length}
                      <span className="sr-only">
                        {list.items.length === 1 ? ' entry' : ' entries'}
                      </span>
                    </span>
                  </Checkbox>
                </li>
              ))}
            </ul>
          )}
          <NewShortlist items={items} />
          <p className="shortlist-menu-foot">
            Kept in this browser only.{' '}
            <Link to="/shortlists" onClick={() => setOpen(false)}>
              Open shortlists
            </Link>
          </p>
          <Popover.Arrow className="menu-arrow" />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
