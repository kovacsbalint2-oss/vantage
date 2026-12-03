import type { Store } from './store.js';
import { qAdd, qNow } from '@vantage/shared';
/** Sample workspace: a fictional EV-charging company. Loaded once into an empty data directory (SEED=sample, default). */
export function seed(store: Store) {
  const by = 'sample', q0 = qNow(), Q = (k: number) => qAdd(q0, k);
  const lanes: [string, string, string][] = [['app', 'Driver app', 'mobile experience'], ['web', 'Web portal', 'self-service on the web'], ['fleet', 'Fleet portal', 'B2B customers'], ['platform', 'Charging platform', 'backend services'], ['energy', 'Energy & pricing', 'tariffs and smart charging']];
  lanes.forEach(([id, name, hint], i) => store.create('lanes', { name, hint, order: i }, by, undefined, id));
  store.create('strategy', { vision: 'Charging an electric car should be as easy as parking it: plug in, walk away, pay the fair price.',
    goals: [{ id: 'G1', title: 'Make public charging invisible', outcome: 'Drivers start charging without an app, a card or a tariff choice.', measure: 'Share of sessions started by plugging in', target: '60%', by: '2028' },
      { id: 'G2', title: 'Grow fleet revenue', outcome: 'Fleets run charging, limits and invoices in one place.', measure: 'Paying fleets', target: '400', by: '2028' },
      { id: 'G3', title: 'Cheapest kWh through smart energy', outcome: 'Most charging happens when energy is cheap and clean.', measure: 'Share of kWh charged off-peak', target: '45%', by: '2028' }],
    principles: ['One account for drivers and fleets', 'Open standards before proprietary integrations', 'Every price is explainable to the driver'], nonGoals: ['Selling charging hardware', 'Running our own energy trading desk'] }, by, undefined, 'main');
  const con = (id: string, title: string, status: string, priority: number, pill: string, problem: string) => store.create('concepts', { title, status, priority, summary: { pill, problem, goal: pill, value: problem } }, by, undefined, id);
  con('plugcharge', 'Plug & Charge', 'Accepted', 1, 'Drivers plug in and charging starts — no app, no card.', 'First moment drivers can charge without opening the app.');
  con('fleet', 'Fleet portal', 'Reviewed', 2, 'One console for fleets: drivers, limits, invoices and cost insight.', 'B2B revenue line opens to all fleet customers.');
  con('offpeak', 'Smart off-peak charging', 'Drafted', 3, 'Charge when energy is cheap; the driver only sets a departure time.', 'Lower cost per kWh and less grid stress.');
  const blank = { spec: { goal: '', why: '', who: '', scope: [], ac: [], success: [], out: [], notes: '' }, legal: { state: '', changes: '', tasks: '', owner: '', due: '', next: '' }, prereqs: [], deliverables: [] };
  const card = (id: string, title: string, q: string, lanes: string[], status: string, goal: string, concepts: string[], extra: Record<string, unknown> = {}) =>
    store.create('cards', { ...structuredClone(blank), kind: 'capability', title, q, lanes, status, goal, concepts, ...extra }, by, undefined, id);
  card('c01', 'Live charger availability map', Q(0), ['app'], 'done', 'G1', []);
  card('c02', 'Plug & Charge contract certificates', Q(0), ['platform', 'app'], 'dev', 'G1', ['plugcharge'], { spec: { ...blank.spec, goal: 'Issue and install contract certificates so that a car can identify itself at the charger.', why: 'Plug & Charge is impossible without a certificate in the car.', who: 'Drivers of compatible cars', scope: ['Certificate issuing', 'Installation into the car', 'Renewal and revocation'], ac: ['A compatible car starts charging within 10 seconds of plugging in', 'A revoked certificate is refused at every charger'], success: ['60% of sessions of compatible cars start by plugging in'], out: ['Cars without ISO 15118 support'], notes: '' }, legal: { ...blank.legal, state: 'yellow', tasks: 'Data processing agreement with the certificate authority', owner: 'Legal counsel', due: '', next: 'Draft the agreement' } });
  card('c03', 'Charge point protocol 2.0 upgrade', Q(0), ['platform'], 'dev', 'G1', ['plugcharge']);
  card('c04', 'Certificate authority integration', Q(1), ['platform'], 'pre', 'G1', ['plugcharge'], { prereqs: ['c03'] });
  card('c05', 'Roaming partners accept Plug & Charge', Q(2), ['platform'], 'backlog', 'G1', ['plugcharge'], { prereqs: ['c04', 'c02'] });
  card('c06', 'In-app receipts and expense export', Q(1), ['app'], 'discovery', 'G2', []);
  card('c07', 'Fleet onboarding and driver cards', Q(1), ['fleet'], 'discovery', 'G2', ['fleet']);
  card('c08', 'Cost centres and spending limits', Q(1), ['fleet'], 'pre', 'G2', ['fleet'], { prereqs: ['c07'] });
  card('c09', 'Consolidated monthly invoicing', Q(2), ['fleet', 'web'], 'backlog', 'G2', ['fleet'], { prereqs: ['c10'] });
  card('c10', 'Billing engine with tariffs per country', Q(1), ['platform'], 'pre', 'G2', ['fleet'], { review: { flagged: true, reason: 'Scope grew after the pricing workshop' } });
  card('c11', 'Day-ahead price feed', Q(0), ['energy'], 'ready', 'G3', ['offpeak']);
  card('c12', 'Smart charging optimiser', Q(1), ['energy', 'platform'], 'discovery', 'G3', ['offpeak'], { prereqs: ['c11'] });
  card('c13', 'Departure time in the app', Q(2), ['app'], 'backlog', 'G3', ['offpeak'], { prereqs: ['c12'] });
  card('c14', 'Loyalty tiers and charging credits', Q(2), ['app'], 'backlog', '', []);
  card('c15', 'Account self-service on the web', Q(1), ['web'], 'blocked', 'G1', [], { blockedReason: 'Waiting for the identity provider contract' });
  const mo = (id: string, title: string, q: string, outcome: string, pair: { type: 'card' | 'concept'; id: string }) => store.create('cards', { ...structuredClone(blank), kind: 'moment', title, q, lanes: [], status: 'backlog', concepts: [], outcome, pair }, by, undefined, id);
  mo('m1', 'Plug & Charge launch in 3 cities', Q(1), 'Drivers of compatible cars charge by plugging in.', { type: 'card', id: 'c04' });
  mo('m2', 'Fleet portal general availability', Q(2), 'Any fleet signs up and manages charging online.', { type: 'card', id: 'c09' });
  mo('m3', 'Smart off-peak charging for everyone', Q(3), 'Drivers set a departure time; the app charges when it is cheapest.', { type: 'concept', id: 'offpeak' });
  const dec = (id: string, title: string, subject: string, status: string, maker: string, want: string, concepts: string[], cards: string[]) => store.create('decisions', { title, subject, status, maker, want, concepts, cards }, by, undefined, id);
  dec('d01', 'Which certificate authority do we contract for Plug & Charge?', 'Choose the authority that issues contract certificates.', 'In preparation', 'Head of Product', Q(0), ['plugcharge'], ['c04']);
  dec('d02', 'Fleet pricing model: per seat or per kWh margin?', 'Pricing model for the fleet portal.', 'Planned', 'Commercial director', Q(1), ['fleet'], ['c08', 'c09']);
  dec('d03', 'Make smart charging the default?', 'Should new drivers start with smart charging switched on?', 'Planned', 'Head of Product', Q(2), ['offpeak'], ['c13']);
}
