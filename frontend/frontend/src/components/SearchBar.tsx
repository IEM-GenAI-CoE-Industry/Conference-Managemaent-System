import { useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';

export type SearchType = 'Conference' | 'Session' | 'Speaker';
export function normalizeSearchType(value: string | null): SearchType {
  return value?.toLowerCase() === 'session' ? 'Session' : value?.toLowerCase() === 'speaker' ? 'Speaker' : 'Conference';
}
interface SearchBarProps { onSearch?: (query: string, type: SearchType) => void; }
export function SearchBar({ onSearch }: SearchBarProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const params = new URLSearchParams(location.search);
  const [query, setQuery] = useState(() => params.get('q') ?? sessionStorage.getItem('cms_search_query') ?? '');
  const [type, setType] = useState<SearchType>(() => normalizeSearchType(params.get('type') ?? sessionStorage.getItem('cms_search_type')));
  function handleSearch(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    sessionStorage.setItem('cms_search_query', query);
    sessionStorage.setItem('cms_search_type', type);
    if (onSearch) onSearch(query.trim(), type);
    else navigate(`/search?${new URLSearchParams({ q: query.trim(), type })}`);
  }
  return (
    <form onSubmit={handleSearch} style={{ display: 'flex', flexWrap: 'wrap', gap: 10, alignItems: 'center', width: '100%', maxWidth: 700, padding: '10px 12px', borderRadius: 18, background: 'rgba(15,23,42,0.7)', border: '1px solid rgba(148,163,184,0.2)', boxShadow: '0 10px 30px rgba(15,23,42,0.32)', backdropFilter: 'blur(10px)' }}>
      <select aria-label="Search type" value={type} onChange={e => { const value = normalizeSearchType(e.target.value); setType(value); sessionStorage.setItem('cms_search_type', value); }} style={{ padding: '10px 12px', borderRadius: 12, border: '1px solid #475569', fontSize: '0.875rem', background: '#0f172a', color: '#e2e8f0', fontWeight: 700, cursor: 'pointer' }}>
        <option value="Conference">Conference</option><option value="Session">Session</option><option value="Speaker">Speaker</option>
      </select>
      <input type="text" placeholder="Search directory..." value={query} aria-label="Search conferences, sessions, or speakers" onChange={e => { setQuery(e.target.value); sessionStorage.setItem('cms_search_query', e.target.value); }} style={{ flex: 1, minWidth: 120, padding: '11px 14px', borderRadius: 12, border: '1px solid #475569', fontSize: '0.9rem', color: '#f8fafc', background: 'rgba(15,23,42,0.68)' }} />
      <button type="submit" style={{ background: 'linear-gradient(135deg,#38bdf8,#8b5cf6)', color: '#fff', border: 'none', borderRadius: 12, padding: '10px 18px', fontWeight: 800, fontSize: '0.875rem', cursor: 'pointer', whiteSpace: 'nowrap', boxShadow: '0 10px 20px rgba(59,130,246,0.25)' }}>Search</button>
    </form>
  );
}
