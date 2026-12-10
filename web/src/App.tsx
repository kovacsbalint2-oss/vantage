import { useEffect, useState } from 'react';
import { api } from './api';
import { useApi } from './useApi';
import { ModalHost, confirmLeave, editName, openModal, toast } from './ui';
import { Roadmap } from './views/Roadmap';
import { CardDrawer, openCard } from './views/CardDrawer';
import {
  CalendarRange,
  CircleHelp,
  Compass,
  History,
  Flag,
  Inbox,
  Lightbulb,
  LogIn,
  LogOut,
  Megaphone,
  Network,
  Scale,
  Settings,
  Sparkles,
  Target,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { SignIn, accountMenu, useForcedPassword } from './views/Accounts';
import { AdminView } from './views/AdminView';
import { LogView } from './views/LogView';
import { TrashView } from './views/TrashView';
import { StrategyView } from './views/Strategy';
import { ConceptsView } from './views/Concepts';
import { DecisionsView, DecisionPanel, openDecision } from './views/Decisions';
import { DependenciesView } from './views/Dependencies';
import { ProposalsView } from './views/Proposals';
import { Search } from './views/Search';
import { HelpView, WhatsNewView } from './views/About';
import { PiScopeView } from './views/PiScope';
import { PiGoalsView } from './views/PiGoals';
import { SkillsView } from './views/AiGuidelines';

const VIEWS = {
  strategy: StrategyView,
  roadmap: Roadmap,
  decisions: DecisionsView,
  concepts: ConceptsView,
  dependencies: DependenciesView,
  proposals: ProposalsView,
  pigoals: PiGoalsView,
  pi: PiScopeView,
  skills: SkillsView,
  news: WhatsNewView,
  help: HelpView,
  log: LogView,
  trash: TrashView,
  admin: AdminView,
} as const;
type View = keyof typeof VIEWS;
const fromHash = (): View => {
  const v = location.hash.replace(/^#\/?/, '').split('/')[0] as View;
  return v in VIEWS ? v : 'roadmap';
};
const TITLES: Record<View, string> = {
  strategy: 'Strategy',
  roadmap: 'Roadmap',
  decisions: 'Decisions',
  concepts: 'Concepts',
  dependencies: 'Dependencies',
  proposals: 'Proposals',
  pigoals: 'PI goals',
  pi: 'PI input scope',
  skills: 'AI guidelines',
  news: 'What’s new',
  help: 'Help',
  log: 'Log',
  trash: 'Trash',
  admin: 'Admin',
};

/** state and actions of App */
function useAppState() {
  const a = useApi();
  const [view, setView] = useState<View>(fromHash);
  const [menu, setMenu] = useState(false);
  const [theme, setTheme] = useState<string>(() => {
    try {
      return localStorage.getItem('vantage-theme') || '';
    } catch {
      return '';
    }
  });
  useEffect(() => {
    api.load().catch(e => toast(`Could not load the workspace: ${e.message}`));
    return api.startPolling();
  }, []);
  useEffect(() => {
    let last = location.hash;
    const h = () => {
      if (!confirmLeave()) {
        history.replaceState(null, '', last);
        return;
      }
      const seg = (x: string) => x.replace(/^#\/?/, '').split('/')[0];
      if (seg(last) !== seg(location.hash)) openCard(null);
      last = location.hash;
      setView(fromHash());
      setMenu(false);
      openDecision(null);
    };
    window.addEventListener('hashchange', h);
    return () => window.removeEventListener('hashchange', h);
  }, []);
  useEffect(() => {
    document.title = `${TITLES[view]} · Vantage`;
  }, [view]);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem('vantage-theme', theme);
    } catch {
      /* ignore */
    }
  }, [theme]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      const typing = /INPUT|TEXTAREA|SELECT/.test(t.tagName) || t.isContentEditable;
      const modal = !!document.querySelector('.modal');
      if (((e.key === '/' && !typing) || (e.key === 'k' && (e.metaKey || e.ctrlKey))) && !modal) {
        e.preventDefault();
        openModal(close => <Search onPick={close} />, true);
      } else if (e.key === 'n' && !typing && !modal && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        document.getElementById('new-item')?.click();
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  useForcedPassword();
  const V = VIEWS[view];
  const pending = [...a.data.proposals.values()].filter(p => p.status === 'pending').length;
  const open = [...a.data.decisions.values()].filter(
    d => !['Accepted', 'Rejected', 'Obsolete'].includes(d.status),
  ).length;
  const nav: [View, string, number | null][] = [
    ['strategy', 'Strategy', null],
    ['roadmap', 'Roadmap', [...a.data.cards.values()].filter(c => c.kind !== 'moment').length],
    ['decisions', 'Decisions', open],
    ['concepts', 'Concepts', a.data.concepts.size],
    ['dependencies', 'Dependencies', null],
  ];
  return { a, view, menu, setMenu, theme, setTheme, V, pending, nav };
}
type AppState = ReturnType<typeof useAppState>;

export function App() {
  const state = useAppState();
  if (state.a.me.auth === 'accounts' && !state.a.me.signedIn)
    return (
      <>
        <SignIn />
        <ModalHost />
      </>
    );
  const { a, view, V } = state;
  return (
    <div className="shell">
      <a className="skip" href="#main">
        Skip to content
      </a>
      <TopBar state={state} />
      <SideNav state={state} />
      <main id="main" tabIndex={-1}>
        {a.ready ? <V /> : <p className="hint pad">Loading…</p>}
      </main>
      <CardDrawer />
      {view !== 'decisions' && <DecisionPanel />}
      <ModalHost />
    </div>
  );
}

/** asks for the admin password (open mode) */
async function adminLogin() {
  const pw = await openModal<string>(close => (
    <form
      onSubmit={e => {
        e.preventDefault();
        close(String(new FormData(e.currentTarget).get('p') || ''));
      }}
    >
      <h3>Admin login</h3>
      <label className="field">
        Password
        <input name="p" type="password" autoFocus required autoComplete="current-password" />
      </label>
      <div className="acts">
        <button type="button" className="btn ghost" onClick={() => close()}>
          Cancel
        </button>
        <button className="btn pri">Log in</button>
      </div>
    </form>
  ));
  if (pw) {
    try {
      await api.login(pw);
      toast('Logged in as admin.');
    } catch (e) {
      toast((e as Error).message);
    }
  }
}

/** brand, search, account and theme */
function TopBar({ state }: { state: AppState }) {
  const { a, view, menu, setMenu, theme, setTheme } = state;
  return (
    <header className="top">
      <button type="button" className="burger" aria-label="Menu" aria-expanded={menu} onClick={() => setMenu(!menu)}>
        ☰
      </button>
      <a className="brand" href="#/strategy">
        <span className="logo" aria-hidden="true">
          V
        </span>
        <span className="bname">Vantage</span>
      </a>
      <button type="button" className="searchbtn" onClick={() => openModal(close => <Search onPick={close} />, true)}>
        Search everything <kbd>/</kbd>
      </button>
      <span className="sp" />
      {a.me.auth === 'accounts' ? (
        <button type="button" className="who" onClick={() => accountMenu()} title="Your account">
          {a.me.role === 'admin' ? `Admin: ${a.name}` : a.me.role === 'reader' ? `${a.name} · read only` : a.name}
        </button>
      ) : (
        <button type="button" className="who" onClick={() => editName()} title="Change your name">
          {a.me.role === 'reader'
            ? 'Read only'
            : a.me.role === 'admin'
              ? `Admin: ${a.name || 'no name'}`
              : a.name || 'Set your name'}
        </button>
      )}
      <button
        type="button"
        className="btn sm ghost"
        onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        aria-label="Toggle dark mode"
      >
        {theme === 'dark' ? 'Light' : 'Dark'}
      </button>
      {a.canWrite && view === 'roadmap' && (
        <button
          id="new-item"
          type="button"
          className="btn sm pri"
          onClick={async () => {
            const { qNow } = await import('@vantage/shared');
            const r = await api
              .create('cards', {
                kind: 'capability',
                title: 'New capability',
                q: qNow(),
                lanes: [],
                status: 'backlog',
                concepts: [],
                deliverables: [],
                prereqs: [],
                spec: { goal: '', why: '', who: '', scope: [], ac: [], success: [], out: [], notes: '' },
                legal: { state: '', changes: '', tasks: '', owner: '', due: '', next: '' },
              } as never)
              .catch(e => {
                toast(e.message);
                return null;
              });
            if (r) openCard(r.id, true);
          }}
        >
          + New item <kbd>N</kbd>
        </button>
      )}
    </header>
  );
}

/** main navigation with counts */
/** menu icons; the label always stays visible, so the icons are decorative */
const ICONS: Partial<Record<View, LucideIcon>> = {
  strategy: Compass,
  roadmap: CalendarRange,
  decisions: Scale,
  concepts: Lightbulb,
  dependencies: Network,
  pigoals: Flag,
  pi: Target,
  proposals: Inbox,
  log: History,
  trash: Trash2,
  skills: Sparkles,
  news: Megaphone,
  help: CircleHelp,
  admin: Settings,
};
function NavLabel({ icon: Icon, label, n }: { icon?: LucideIcon; label: string; n?: number | null }) {
  return (
    <>
      {Icon && <Icon className="ico" size={18} strokeWidth={1.75} aria-hidden="true" />}
      <span className="lbl">{label}</span>
      {n != null && <span className="n">{n}</span>}
    </>
  );
}

function AdminLinks({ state }: { state: AppState }) {
  const { a, view } = state;
  return (
    <>
      {a.me.role === 'admin' && (
        <li>
          <a href="#/admin" aria-current={view === 'admin' ? 'page' : undefined}>
            <NavLabel icon={ICONS.admin} label="Admin" />
          </a>
        </li>
      )}
      <li>
        {a.me.auth === 'accounts' || a.me.role === 'admin' ? (
          <button type="button" className="linkish" onClick={() => api.logout()}>
            <NavLabel icon={LogOut} label={a.me.auth === 'accounts' ? 'Sign out' : 'Log out'} />
          </button>
        ) : (
          <button type="button" className="linkish" onClick={adminLogin}>
            <NavLabel icon={LogIn} label="Admin login" />
          </button>
        )}
      </li>
    </>
  );
}

function SideNav({ state }: { state: AppState }) {
  const { a, view, menu, pending, nav } = state;
  return (
    <nav className={`side${menu ? ' open' : ''}`} aria-label="Main">
      <p className="grp">Strategy</p>
      <ul>
        {nav.map(([v, l, n]) => (
          <li key={v}>
            <a href={`#/${v}`} aria-current={view === v ? 'page' : undefined}>
              <NavLabel icon={ICONS[v]} label={l} n={n} />
            </a>
          </li>
        ))}
      </ul>
      <p className="grp">Program increment</p>
      <ul>
        {(['pigoals', 'pi'] as View[]).map(v => (
          <li key={v}>
            <a href={`#/${v}`} aria-current={view === v ? 'page' : undefined}>
              <NavLabel icon={ICONS[v]} label={TITLES[v]} />
            </a>
          </li>
        ))}
      </ul>
      <p className="grp">Admin</p>
      <ul className="sec">
        {(['proposals', 'log', 'trash', 'news', 'help', 'skills'] as View[]).map(v => (
          <li key={v}>
            <a href={`#/${v}`} aria-current={view === v ? 'page' : undefined}>
              <NavLabel icon={ICONS[v]} label={TITLES[v]} n={v === 'proposals' && pending > 0 ? pending : null} />
            </a>
          </li>
        ))}
        <AdminLinks state={state} />
      </ul>
      <p className="ver">Vantage v{a.me.version}</p>
    </nav>
  );
}
