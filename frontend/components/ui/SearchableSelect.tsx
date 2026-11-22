'use client';

import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search } from 'lucide-react';
import { Field } from './Input';
import { cn } from '../../utils/cn';

export interface SearchableOption {
  value: string;
  label: string;
  /** Secondary line, e.g. account type or khata code. */
  hint?: string;
  /** Extra lowercase-friendly text to match (phone, code, aliases). */
  keywords?: string;
}

interface SearchableSelectProps {
  label?: string;
  hint?: string;
  required?: boolean;
  className?: string;
  options: SearchableOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** When set, an extra "no selection" row is shown with this label. */
  emptyOptionLabel?: string;
  disabled?: boolean;
}

/**
 * A searchable replacement for a long <select>. Type a name/code/phone to
 * filter, or use ↑/↓ + Enter. Designed for the khata pickers where scrolling a
 * native select with 50+ accounts is painful on desktop and mobile.
 */
export function SearchableSelect({
  label,
  hint,
  required,
  className,
  options,
  value,
  onChange,
  placeholder = 'Search…',
  emptyOptionLabel,
  disabled,
}: SearchableSelectProps) {
  const autoId = useId();
  const listId = `${autoId}-list`;
  const wrapRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);

  const selected = options.find((option) => option.value === value);

  // Keep the input showing the chosen label whenever the dropdown is closed.
  useEffect(() => {
    if (!open) setQuery(selected?.label ?? '');
  }, [selected?.label, open]);

  useEffect(() => {
    if (!open) return;
    const onOutside = (event: MouseEvent) => {
      if (!wrapRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setQuery(selected?.label ?? '');
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, [open, selected?.label]);

  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term || term === (selected?.label ?? '').toLowerCase()) return options;
    return options.filter((option) =>
      [option.label, option.hint, option.keywords].some((part) =>
        part?.toLowerCase().includes(term)
      )
    );
  }, [options, query, selected?.label]);

  useEffect(() => setActive(0), [query]);

  function choose(option: SearchableOption) {
    onChange(option.value);
    setQuery(option.label);
    setOpen(false);
  }

  function clear() {
    onChange('');
    setQuery('');
    setOpen(false);
  }

  function onKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) {
        setOpen(true);
        setQuery('');
        return;
      }
      setActive((index) => Math.min(index + 1, filtered.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter') {
      if (open && filtered[active]) {
        event.preventDefault();
        choose(filtered[active]);
      }
    } else if (event.key === 'Escape') {
      if (open) {
        event.preventDefault();
        setOpen(false);
        setQuery(selected?.label ?? '');
      }
    }
  }

  return (
    <Field label={label} htmlFor={autoId} hint={hint} required={required} className={className}>
      <div ref={wrapRef} className="relative">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" aria-hidden />
          <input
            id={autoId}
            type="text"
            role="combobox"
            aria-expanded={open}
            aria-controls={listId}
            aria-autocomplete="list"
            aria-activedescendant={open && filtered[active] ? `${autoId}-opt-${active}` : undefined}
            autoComplete="off"
            disabled={disabled}
            value={query}
            placeholder={placeholder}
            onFocus={() => {
              setOpen(true);
              setQuery('');
              setActive(0);
            }}
            onChange={(event) => {
              setQuery(event.target.value);
              setOpen(true);
              setActive(0);
            }}
            onKeyDown={onKeyDown}
            onBlur={(event) => {
              if (!wrapRef.current?.contains(event.relatedTarget as Node)) {
                setOpen(false);
                setQuery(selected?.label ?? '');
              }
            }}
            className={cn(
              'w-full rounded-md border border-gray-300 bg-white py-2 pl-9 pr-9 text-sm text-gray-900',
              'placeholder:text-gray-400 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100',
              'disabled:cursor-not-allowed disabled:bg-gray-50 disabled:text-gray-500'
            )}
          />
          <ChevronDown
            className={cn(
              'pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400 transition-transform',
              open && 'rotate-180'
            )}
            aria-hidden
          />
        </div>

        {open ? (
          <div
            id={listId}
            role="listbox"
            className="absolute z-30 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-gray-200 bg-white py-1 shadow-lg"
          >
            {emptyOptionLabel ? (
              <button
                type="button"
                role="option"
                aria-selected={!value}
                onMouseDown={(event) => event.preventDefault()}
                onClick={clear}
                className="flex min-h-11 w-full items-center justify-between px-3 py-2.5 text-left text-sm text-gray-600 hover:bg-gray-50"
              >
                <span>{emptyOptionLabel}</span>
                {!value ? <Check className="h-4 w-4 text-brand-700" /> : null}
              </button>
            ) : null}

            {filtered.length === 0 ? (
              <p className="px-3 py-3 text-center text-sm text-gray-500">No matches found</p>
            ) : (
              filtered.map((option, index) => (
                <button
                  key={option.value}
                  id={`${autoId}-opt-${index}`}
                  type="button"
                  role="option"
                  aria-selected={option.value === value}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActive(index)}
                  onClick={() => choose(option)}
                  className={cn(
                    'flex min-h-11 w-full items-center justify-between gap-2 px-3 py-2.5 text-left text-sm hover:bg-gray-50',
                    index === active && 'bg-brand-50'
                  )}
                >
                  <span className="min-w-0">
                    <span className="block truncate font-medium text-gray-900">{option.label}</span>
                    {option.hint ? (
                      <span className="block truncate text-xs text-gray-500">{option.hint}</span>
                    ) : null}
                  </span>
                  {option.value === value ? <Check className="h-4 w-4 shrink-0 text-brand-700" /> : null}
                </button>
              ))
            )}
          </div>
        ) : null}
      </div>
    </Field>
  );
}
