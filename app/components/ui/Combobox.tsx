import * as Popover from '@radix-ui/react-popover';
import { Check, ChevronsUpDown } from 'lucide-react';
import { useId, useMemo, useRef, useState } from 'react';
import { listFilter } from '~/lib/search';

export interface ComboboxOption {
  value: string;
  label: string;
}

const searchFields = (option: ComboboxOption) => ({ n: option.label });

/**
 * One choice out of a long list, found by typing part of its name. The box
 * holds the chosen option's name; typing filters the list below it, and
 * leaving without choosing puts the name back.
 */
export function Combobox({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: ComboboxOption[];
  value: string;
  onChange: (value: string) => void;
}) {
  const id = useId();
  const listId = `${id}-list`;
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [open, setOpen] = useState(false);
  // Null until something is typed: an opened list starts with every option
  const [query, setQuery] = useState<string | null>(null);
  const [active, setActive] = useState(0);

  const chosen = options.find((option) => option.value === value);
  const search = useMemo(() => listFilter(options, searchFields), [options]);
  const shown = useMemo(() => {
    const found = search(query ?? '');
    return options.filter((option) => found.has(option));
  }, [options, search, query]);
  const activeOption = open ? shown[active] : undefined;

  const scrollTo = (index: number) =>
    listRef.current?.children[index]?.scrollIntoView({ block: 'nearest' });

  const openList = () => {
    if (open) return;
    setOpen(true);
    setQuery(null);
    setActive(Math.max(0, options.indexOf(chosen!)));
    inputRef.current?.select();
  };
  const close = () => {
    setOpen(false);
    setQuery(null);
  };
  const choose = (option: ComboboxOption) => {
    onChange(option.value);
    close();
  };
  const move = (index: number) => {
    const next = Math.max(0, Math.min(shown.length - 1, index));
    setActive(next);
    scrollTo(next);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (open) move(active + (e.key === 'ArrowDown' ? 1 : -1));
      else openList();
    } else if (e.key === 'Enter' && activeOption) {
      e.preventDefault();
      choose(activeOption);
    } else if (e.key === 'Tab') {
      close();
    }
  };

  return (
    <Popover.Root open={open} onOpenChange={(next) => !next && close()}>
      <div className="combobox">
        <label htmlFor={id}>{label}</label>
        <Popover.Anchor asChild>
          <div className="combobox-field">
            <input
              ref={inputRef}
              id={id}
              type="text"
              role="combobox"
              autoComplete="off"
              spellCheck={false}
              aria-autocomplete="list"
              aria-expanded={open}
              aria-controls={open ? listId : undefined}
              aria-activedescendant={activeOption ? `${id}-${active}` : undefined}
              value={query ?? chosen?.label ?? ''}
              onClick={openList}
              onKeyDown={onKeyDown}
              onChange={(e) => {
                setOpen(true);
                setQuery(e.target.value);
                setActive(0);
              }}
            />
            <ChevronsUpDown size={14} aria-hidden="true" />
          </div>
        </Popover.Anchor>
      </div>
      <Popover.Portal>
        <Popover.Content
          className="menu combobox-list"
          // A list under its input, not a dialog
          role="presentation"
          align="start"
          sideOffset={4}
          collisionPadding={8}
          // The input keeps the focus; the list only shows what it would choose
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            scrollTo(active);
          }}
          onCloseAutoFocus={(e) => e.preventDefault()}
          onInteractOutside={(e) => {
            if (inputRef.current?.contains(e.target as Node)) e.preventDefault();
          }}
        >
          <ul ref={listRef} id={listId} role="listbox" aria-label={label}>
            {shown.map((option, i) => (
              <li
                key={option.value}
                id={`${id}-${i}`}
                role="option"
                aria-selected={option.value === value}
                data-highlighted={i === active ? '' : undefined}
                className="menu-item"
                // The input keeps the focus
                onMouseDown={(e) => e.preventDefault()}
                onPointerMove={() => setActive(i)}
                onClick={() => choose(option)}
              >
                <span className="menu-item-check" aria-hidden="true">
                  {option.value === value && <Check size={14} />}
                </span>
                {option.label}
              </li>
            ))}
          </ul>
          {shown.length === 0 && (
            <p className="combobox-empty" role="status">
              Nothing matches “{query}”.
            </p>
          )}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
