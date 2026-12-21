import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SearchBar } from '../components/SearchBar';
import { normalizeSearchType, type SearchType } from '../components/searchTypes';
import api from '../api';

interface SearchResult { id: number | string; type: string; title: string; subtitle?: string; description?: string; }
interface SearchResponse {
  conferences?: Array<{ id: number | string; name: string; description?: string; venue?: string }>;
  sessions?: Array<{ id: number | string; title?: string; name?: string; description?: string; venue?: string }>;
  speakers?: Array<{ id: number | string; name: string; bio?: string; description?: string }>;
}
interface SearchState { key: string; results: SearchResult[]; error: string; }
export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q');
  const type = normalizeSearchType(params.get('type'));
  const key = JSON.stringify([q, type]);
  const [state, setState] = useState<SearchState | null>(null);
  const [attempt, setAttempt] = useState(0);
  const requestKey = `${key}:${attempt}`;
  useEffect(() => {
    if (q === null || !q.trim()) return;
    let active = true;
    sessionStorage.setItem('cms_search_query', q);
    sessionStorage.setItem('cms_search_type', type);
    async function load() {
      try {
        const { data } = await api.get<SearchResponse>('/search/', { params: { q: q!.trim(), type: type.toLowerCase() } });
        let results: SearchResult[];
        if (type === 'Conference') results = (data.conferences || []).map(item => ({ id: item.id, type, title: item.name, subtitle: item.venue ? `Venue: ${item.venue}` : undefined, description: item.description }));
        else if (type === 'Session') results = (data.sessions || []).map(item => ({ id: item.id, type, title: item.title || item.name || `Session #${item.id}`, subtitle: item.venue ? `Venue: ${item.venue}` : undefined, description: item.description }));
        else results = (data.speakers || []).map(item => ({ id: item.id, type, title: item.name, description: item.bio || item.description }));
        if (active) setState({ key: requestKey, results, error: '' });
      } catch (err: unknown) {
        if (active) setState({ key: requestKey, results: [], error: err instanceof Error ? err.message : 'Search failed. Please try again.' });
      }
    }
    void load();
    return () => { active = false; };
  }, [q, type, requestKey]);
  function executeSearch(query: string, searchType: SearchType) {
    setParams({ q: query, type: searchType });
    setAttempt(prev => prev + 1);
  }
  const current = state?.key === requestKey ? state : null;
  const loading = q !== null && !!q.trim() && !current;
  const error = q !== null && !q.trim() ? 'Enter a search term to find matching results.' : current?.error || '';
  const results = current?.results || [];
  return (
    <div style={{ backgroundColor: '#F8FAFC', minHeight: '100vh', padding: '32px 24px' }}>
      <div style={{ maxWidth: 1200, margin: '0 auto' }}>
        <div style={{ marginBottom: 28 }}><h1 style={{ fontSize: '1.75rem', fontWeight: 700, color: '#0F172A', margin: 0 }}>Search Directory</h1><p style={{ color: '#64748B', fontSize: '0.925rem', marginTop: 4 }}>Find conferences, sessions, and speakers across the platform.</p></div>
        <div style={{ backgroundColor: '#fff', borderRadius: 12, border: '1px solid #E2E8F0', boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)', padding: 20, marginBottom: 32 }}><SearchBar key={key} onSearch={executeSearch} /></div>
        {error && <p role="alert" style={{ color: '#b91c1c', marginBottom: 16 }}>{error}</p>}
        {loading && <p role="status" style={{ color: '#64748B' }}>Loading results...</p>}
        {q === null && <p style={{ color: '#64748B' }}>Enter a name or keyword and select a search type.</p>}
        {!loading && !error && current && <p role="status" style={{ color: '#64748B' }}>{results.length ? `${results.length} matching results.` : 'No matching results. Try a different spelling or search type.'}</p>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill,minmax(280px,1fr))', gap: 20 }}>
          {results.map(item => <div key={`${item.type}-${item.id}`} style={{ backgroundColor: '#fff', border: '1px solid #E2E8F0', borderRadius: 12, padding: 20, boxShadow: '0 4px 6px -1px rgba(0,0,0,0.05)', display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div><span style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', padding: '2px 8px', borderRadius: 9999, display: 'inline-block', backgroundColor: '#EFF6FF', color: '#1D4ED8', border: '1px solid #BFDBFE' }}>{item.type}</span></div>
            <h3 style={{ margin: '4px 0 0', fontSize: '1.125rem', color: '#0F172A', fontWeight: 600 }}>{item.title}</h3>
            {item.subtitle && <p style={{ color: '#64748B', fontSize: '0.875rem', margin: 0, fontWeight: 500 }}>{item.subtitle}</p>}
            {item.description && <p style={{ color: '#334155', fontSize: '0.875rem', margin: '4px 0 0', lineHeight: 1.5 }}>{item.description}</p>}
          </div>)}
        </div>
      </div>
    </div>
  );
}
