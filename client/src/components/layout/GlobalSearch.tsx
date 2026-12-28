import { useEffect, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  Building2,
  CalendarClock,
  FileText,
  FolderKanban,
  Inbox,
  ListChecks,
  Search,
  X,
  type LucideIcon,
} from 'lucide-react';
import { api, getErrorMessage } from '../../lib/api';
import type { SearchGroupType, SearchItem, SearchResult } from '../../types';
import { Spinner } from '../ui/Spinner';

const TYPE_ICONS: Record<SearchGroupType, LucideIcon> = {
  clients: Building2,
  enquiries: Inbox,
  projects: FolderKanban,
  tasks: ListChecks,
  'follow-ups': CalendarClock,
  documents: FileText,
};

interface ResultsProps {
  query: string;
  loading: boolean;
  error: string | null;
  results: SearchResult | null;
  onSelect: (item: SearchItem) => void;
}

function SearchResults({ query, loading, error, results, onSelect }: ResultsProps) {
  if (loading) {
    return (
      <div className="flex items-center gap-2 px-3 py-4 text-sm text-muted" role="status">
        <Spinner className="h-4 w-4 text-brand" />
        Searching…
      </div>
    );
  }
  if (error) {
    return <p className="px-3 py-4 text-sm text-danger">{error}</p>;
  }
  if (!results) return null;
  const groups = results.groups.filter((group) => group.items.length > 0);
  if (groups.length === 0) {
    return <p className="px-3 py-4 text-sm text-muted">No results for “{query}”.</p>;
  }
  return (
    <div className="divide-y divide-line">
      {groups.map((group) => {
        const Icon = TYPE_ICONS[group.type];
        return (
          <div key={group.type} className="py-1.5">
            <p className="flex items-center justify-between px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-muted">
              <span>{group.label}</span>
              <span>{group.total}</span>
            </p>
            <ul>
              {group.items.map((item) => (
                <li key={`${group.type}:${item.id}`}>
                  <button
                    type="button"
                    onClick={() => onSelect(item)}
                    className="flex w-full items-start gap-2.5 px-3 py-2 text-left hover:bg-surface-muted focus-visible:bg-surface-muted focus-visible:outline-none"
                  >
                    <Icon className="mt-0.5 h-4 w-4 shrink-0 text-ink-soft" aria-hidden="true" />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium text-ink">{item.title}</span>
                      <span className="block truncate text-[12px] text-muted">{item.subtitle}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Global search across clients, enquiries, projects, tasks, follow-ups and
 * documents. Results come from the server and already respect access rules.
 */
export function GlobalSearch() {
  const navigate = useNavigate();
  const location = useLocation();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<SearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const mobileInputRef = useRef<HTMLInputElement>(null);

  // Close and clear after navigation.
  useEffect(() => {
    setOpen(false);
    setMobileOpen(false);
    setQuery('');
    setResults(null);
    setError(null);
  }, [location.pathname, location.search]);

  // Debounced server search. Stale responses are ignored.
  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults(null);
      setLoading(false);
      setError(null);
      return;
    }
    let active = true;
    setLoading(true);
    setError(null);
    const timer = window.setTimeout(() => {
      api<SearchResult>(`/api/search?q=${encodeURIComponent(trimmed)}&limit=5`)
        .then((result) => {
          if (active) setResults(result);
        })
        .catch((err) => {
          if (active) {
            setError(getErrorMessage(err));
            setResults(null);
          }
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    }, 250);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [query]);

  // Close when clicking outside the search area.
  useEffect(() => {
    const onMouseDown = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
        setMobileOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, []);

  useEffect(() => {
    if (mobileOpen) mobileInputRef.current?.focus();
  }, [mobileOpen]);

  const selectItem = (item: SearchItem) => {
    navigate(item.targetPath);
  };

  const firstItem = results?.groups.find((group) => group.items.length > 0)?.items[0];

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Escape') {
      setOpen(false);
      setMobileOpen(false);
    } else if (event.key === 'Enter' && firstItem && query.trim().length >= 2) {
      event.preventDefault();
      selectItem(firstItem);
    }
  };

  const showResults = query.trim().length >= 2;

  return (
    <div ref={containerRef} className="flex min-w-0 flex-1 items-center sm:justify-start">
      <button
        type="button"
        onClick={() => setMobileOpen((value) => !value)}
        aria-label={mobileOpen ? 'Close search' : 'Open search'}
        aria-expanded={mobileOpen}
        className="inline-flex h-11 w-11 items-center justify-center rounded-md p-1.5 text-ink-soft hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/30 sm:hidden"
      >
        {mobileOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Search className="h-5 w-5" aria-hidden="true" />}
      </button>

      {/* Desktop search box */}
      <div className="relative hidden w-full max-w-xs sm:block">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
        <input
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder="Search clients, projects, tasks…"
          aria-label="Global search"
          autoComplete="off"
          className="input-base py-1.5 pl-9 text-sm"
        />
        {open && showResults && (
          <div className="absolute left-0 right-0 top-full z-30 mt-1 max-h-[70dvh] overflow-y-auto rounded-lg border border-line bg-surface shadow-sm">
            <SearchResults
              query={query.trim()}
              loading={loading}
              error={error}
              results={results}
              onSelect={selectItem}
            />
          </div>
        )}
      </div>

      {/* Mobile search panel */}
      {mobileOpen && (
        <div className="fixed inset-x-0 top-14 z-40 border-b border-line bg-surface p-3 shadow-sm sm:hidden">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" aria-hidden="true" />
            <input
              ref={mobileInputRef}
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Search clients, projects, tasks…"
              aria-label="Global search"
              autoComplete="off"
              className="input-base py-2 pl-9 text-sm"
            />
          </div>
          {showResults && (
            <div className="mt-2 max-h-[65dvh] overflow-y-auto rounded-lg border border-line bg-surface">
              <SearchResults
                query={query.trim()}
                loading={loading}
                error={error}
                results={results}
                onSelect={selectItem}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
