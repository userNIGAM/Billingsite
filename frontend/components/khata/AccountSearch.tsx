'use client';

import Link from 'next/link';
import { Search } from 'lucide-react';
import { useState } from 'react';
import { Card } from '../ui/Card';
import { Badge, statusTone } from '../ui/Badge';
import { Spinner } from '../ui/Spinner';
import { useAsync } from '../../hooks/useAsync';
import { useDebounced } from '../../hooks/useDebounce';
import { accountService } from '../../lib/services/insightService';
import type { AccountSearchResult } from '../../types/api';
import { formatNPR } from '../../utils/money';

function accountHref(account: AccountSearchResult): string {
  switch (account.accountType) {
    case 'BOSS':
      return `/offices/${account.accountId}`;
    case 'STAFF':
      return `/office-staff/${account.accountId}`;
    default:
      return `/khatas/${account.accountId}`;
  }
}

/**
 * Dashboard-wide "Search khata" box. Matches name, phone and khata code across
 * individuals, offices, bosses and staff, and shows each account's own due so
 * the right record is easy to pick.
 */
export function AccountSearch() {
  const [query, setQuery] = useState('');
  const debounced = useDebounced(query, 300);
  const term = debounced.trim();

  const results = useAsync(
    (signal) => accountService.search(term, true, signal),
    [term],
    { enabled: term.length >= 2 }
  );

  const rows = results.data ?? [];
  const open = term.length >= 2;

  return (
    <Card className="overflow-hidden">
      <div className="flex items-center gap-2 border-b border-gray-100 px-3 py-2.5 sm:px-4">
        <Search className="h-4 w-4 shrink-0 text-gray-400" aria-hidden />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search khata by name, phone, khata ID, or office…"
          aria-label="Search khata"
          className="min-h-9 w-full bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400"
        />
        {results.loading ? <Spinner /> : null}
      </div>

      {open ? (
        <div className="max-h-80 overflow-y-auto">
          {!results.loading && rows.length === 0 ? (
            <p className="px-4 py-6 text-center text-sm text-gray-500">
              No khata matches “{term}”.
            </p>
          ) : (
            <ul className="divide-y divide-gray-100">
              {rows.map((account) => (
                <li key={`${account.accountType}:${account.accountId}`}>
                  <Link
                    href={accountHref(account)}
                    className="flex flex-col gap-1 px-3 py-3 transition-colors hover:bg-gray-50 sm:flex-row sm:items-center sm:justify-between sm:px-4"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium text-gray-900">{account.name}</span>
                        <Badge tone={account.accountType === 'OFFICE' ? 'blue' : 'gray'}>
                          {account.accountType}
                        </Badge>
                        {account.status !== 'ACTIVE' ? (
                          <Badge tone={statusTone(account.status)}>{account.status}</Badge>
                        ) : null}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-gray-500">
                        {account.context}
                        {account.phone ? ` · ${account.phone}` : ''}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3 text-right">
                      <div>
                        <p className="text-[10px] uppercase tracking-wide text-gray-400">Due</p>
                        <p
                          className={`text-sm font-semibold tabular-nums ${
                            account.duePaisa > 0 ? 'text-amber-700' : 'text-gray-700'
                          }`}
                        >
                          {formatNPR(account.duePaisa)}
                        </p>
                      </div>
                      <span className="font-mono text-[10px] text-gray-400">{account.khataCode}</span>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      <div className="flex items-center justify-between border-t border-gray-100 px-3 py-2 text-xs text-gray-500 sm:px-4">
        <span>Search name, phone, khata ID or office name.</span>
        <Link href="/khatas" className="font-medium text-brand-700 hover:underline">
          View all khatas
        </Link>
      </div>
    </Card>
  );
}
