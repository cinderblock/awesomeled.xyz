import { Plus } from 'lucide-react';
import { useId, useState } from 'react';
import type { CompareItem } from '~/lib/compare';
import {
  cleanName,
  createShortlist,
  findByName,
  getShortlists,
  SHORTLIST_NAME_MAX,
} from '~/lib/shortlists';
import { toast } from '~/lib/toast';
import { reportKept } from './report';

const NO_ITEMS: CompareItem[] = [];

/** Name a new shortlist, starting it with these entries (or empty). */
export function NewShortlist({ items = NO_ITEMS }: { items?: CompareItem[] }) {
  const id = useId();
  const [name, setName] = useState('');
  const clean = cleanName(name);

  return (
    <form
      className="shortlist-new"
      onSubmit={(event) => {
        event.preventDefault();
        if (!clean) return;
        const existing = findByName(getShortlists(), clean);
        if (existing && items.length === 0) {
          toast(`You already have “${existing.name}”`, 'error');
          return;
        }
        const message =
          items.length > 0 ? `Saved to “${existing?.name ?? clean}”` : `Created “${clean}”`;
        if (reportKept(createShortlist(clean, items), message)) setName('');
      }}
    >
      <label htmlFor={id}>New shortlist</label>
      <div className="shortlist-new-row">
        <input
          id={id}
          className="input"
          type="text"
          value={name}
          maxLength={SHORTLIST_NAME_MAX}
          placeholder="e.g., Porch lights"
          autoComplete="off"
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit" className="btn btn--primary btn--sm" disabled={!clean}>
          <Plus size={15} aria-hidden="true" />
          Create
        </button>
      </div>
    </form>
  );
}
