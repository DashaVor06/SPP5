import { useCallback, useMemo, useState } from 'react';
import { DetailContext, type Detail } from './components/DetailContext';
import { CountriesPage } from './pages/CountriesPage';
import { DetailHost } from './pages/DetailHost';
import { ShowsPage } from './pages/ShowsPage';
import { UniversitiesPage } from './pages/UniversitiesPage';

type Tab = 'shows' | 'universities' | 'countries';

const TABS: { id: Tab; label: string }[] = [
  { id: 'shows', label: 'Сериалы' },
  { id: 'universities', label: 'Университеты' },
  { id: 'countries', label: 'Страны' },
];

function initialTab(): Tab {
  const hash = window.location.hash.slice(1) as Tab;
  return TABS.some((tab) => tab.id === hash) ? hash : 'shows';
}

export function App() {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [stack, setStack] = useState<Detail[]>([]);
  const open = useCallback((detail: Detail) => setStack((current) => [...current, detail].slice(-10)), []);
  const navigation = useMemo(() => ({ open }), [open]);

  const selectTab = (next: Tab) => {
    setTab(next);
    window.location.hash = next;
  };

  return (
    <DetailContext.Provider value={navigation}>
      <header className="app-header">
        <div className="brand">
          <span className="logo">◆</span>
          <div>
            <h1>Медиа-атлас</h1>
            <p>GraphQL · 3 источника данных</p>
          </div>
        </div>
        <nav className="tabs">
          {TABS.map((item) => (
            <button
              type="button"
              key={item.id}
              className={item.id === tab ? 'active' : undefined}
              onClick={() => selectTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </header>
      <main>
        {tab === 'shows' && <ShowsPage />}
        {tab === 'universities' && <UniversitiesPage />}
        {tab === 'countries' && <CountriesPage />}
      </main>
      <DetailHost stack={stack} onBack={() => setStack((current) => current.slice(0, -1))} onClose={() => setStack([])} />
    </DetailContext.Provider>
  );
}
