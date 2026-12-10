import type { Store } from './store.js';
import { qAdd, qNow } from '@vantage/shared';
/** Sample workspace: a fictional EV-charging company. Loaded once into an empty data directory (SEED=sample, default). */
/** concept data: id, title, status, priority, summary, other fields */
/** empty fields every sample item starts from */
const blank = {
  spec: { goal: '', why: '', who: '', scope: [], ac: [], success: [], out: [], notes: '' },
  legal: { state: '', changes: '', tasks: '', owner: '', due: '', next: '' },
  prereqs: [],
  deliverables: [],
};
type ConceptSeed = [string, string, string, number, Record<string, string>, Record<string, unknown>];
const SAMPLE_CONCEPTS: ConceptSeed[] = [
  [
    'plugcharge',
    'Plug & Charge',
    'Accepted',
    1,
    {
      pill: 'Drivers plug in and charging starts — no app, no card.',
      problem: 'Starting a session takes an app, a card or a QR code; a third of first sessions fail.',
      goal: 'Charging starts by plugging in at our chargers and partner networks.',
      why: 'Competitors announced Plug & Charge for next year; we lead if we ship first.',
      value: 'First moment drivers can charge without opening the app.',
    },
    {
      kpis: [
        {
          name: 'Sessions started by plugging in',
          what: 'share of sessions of compatible cars',
          base: '0%',
          target: '60%',
        },
        {
          name: 'Failed first sessions',
          what: 'share of first sessions that do not start',
          base: '31%',
          target: '[to clarify]',
        },
      ],
      vision: 'Every charge point recognises the car; drivers never think about how to start charging.',
      elements: [
        {
          id: 'e1',
          name: 'Contract certificate',
          desc: 'The car carries a certificate that identifies the driver’s contract.',
          caps: [
            { cardId: 'c02', role: 'core' },
            { cardId: 'c04', role: 'core' },
          ],
        },
        {
          id: 'e2',
          name: 'Charger recognition',
          desc: 'The charger reads the certificate and starts the session.',
          caps: [{ cardId: 'c03', role: 'condition' }],
        },
        {
          id: 'e3',
          name: 'Roaming',
          desc: 'Partner networks accept the certificate.',
          caps: [{ cardId: 'c05', role: 'extension' }],
        },
      ],
      flow: [
        'Driver plugs in',
        'Car presents its contract certificate',
        'Charger validates it with the platform',
        'Charging starts; the session appears in the app',
      ],
      notDoing: ['Cars without ISO 15118 support', 'Hardware retrofits'],
      deliverables: [
        {
          id: 'pc1',
          name: 'Beta in 3 cities',
          type: 'first-release',
          content: 'Plug & Charge for compatible cars on our own chargers.',
          exit: '1,000 sessions without manual help',
          deps: 'Certificate authority contract',
        },
        {
          id: 'pc2',
          name: 'Roaming partners',
          type: 'extension',
          content: 'Plug & Charge also on partner networks.',
          exit: '3 partner networks live',
          deps: 'Roaming hub contract',
        },
      ],
      followOns: [
        {
          id: 'f1',
          title: 'Automatic fleet billing by car',
          desc: 'Fleet cars charge on the fleet contract without driver cards.',
          value: 'No lost or shared cards',
          prereq: 'Fleet portal',
        },
      ],
      external: ['Certificate authority accreditation (expected next year Q1)', 'Car makers installing certificates'],
      legal: { state: 'yellow', notes: 'Data processing agreement with the certificate authority is in draft.' },
      questions: [
        {
          id: 'q1',
          q: 'Which certificate authority do we contract?',
          impact: 'Without it no certificate can be issued; the launch slips.',
          decision: '',
          state: 'open',
        },
      ],
    },
  ],
  [
    'fleet',
    'Fleet portal',
    'Reviewed',
    2,
    {
      pill: 'One console for fleets: drivers, limits, invoices and cost insight.',
      problem: 'Fleets manage charging in spreadsheets and pay invoices per driver.',
      goal: 'Fleets sign up and manage charging online.',
      why: 'Fleet demand doubled this year.',
      value: 'B2B revenue line opens to all fleet customers.',
    },
    {
      deliverables: [
        {
          id: 'fl1',
          name: 'Fleet MVP',
          type: 'first-release',
          content: 'Onboarding, driver cards, limits.',
          exit: '20 paying fleets',
          deps: 'Pricing decision',
        },
        {
          id: 'fl2',
          name: 'Invoicing',
          type: 'extension',
          content: 'Consolidated monthly invoice.',
          exit: 'Invoices accepted by finance teams',
          deps: '',
        },
      ],
      questions: [
        {
          id: 'q1',
          q: 'Per seat or per kWh margin?',
          impact: 'Sales cannot sign contracts without a price list.',
          decision: '',
          state: 'open',
        },
      ],
    },
  ],
  [
    'offpeak',
    'Smart off-peak charging',
    'Drafted',
    3,
    {
      pill: 'Charge when energy is cheap; the driver only sets a departure time.',
      problem: 'Most charging happens at peak price.',
      goal: 'Most home and depot charging moves off-peak.',
      why: 'Grid fees rise at peak next year.',
      value: 'Lower cost per kWh and less grid stress.',
    },
    {
      deliverables: [
        {
          id: 'op1',
          name: 'Optimiser pilot',
          type: 'preparation',
          content: 'Price feed and optimiser for depot chargers.',
          exit: 'Savings measured on 2 depots',
          deps: '',
        },
      ],
    },
  ],
];

export function seed(store: Store) {
  const by = 'sample',
    q0 = qNow(),
    Q = (k: number) => qAdd(q0, k);
  seedLanesAndStrategy(store, by);
  seedConcepts(store, by);
  seedCards(store, by, Q);
  seedMoments(store, by, Q);
  seedDecisions(store, by, Q);
  seedExternal(store, by, Q);
  seedGraph(store, by);
  seedPiGoals(store, by, Q);
}

/** PI goals: the current PI in progress, the previous one closed, the next one partly planned */
function seedPiGoals(store: Store, by: string, Q: (k: number) => string) {
  const goal = (pi: string, order: number, title: string, rest: Record<string, unknown>) =>
    store.create(
      'pigoals',
      { pi, order, title, context: '', priority: 'committed', krs: [], caps: [], goal: '', deps: '', ...rest },
      by,
    );
  goal(Q(-1), 1, 'Availability data from every partner network', {
    priority: 'must',
    context: 'Partner networks send charger status so the map shows what is free.',
    krs: ['Status feed live for all 4 partner networks'],
    goal: 'G1',
    closed: { outcome: 'success', note: 'All four feeds live two weeks before the end of the PI.', at: '', by },
  });
  goal(Q(-1), 2, 'Fleet pilot contract signed', {
    context: 'A first fleet customer agrees to pilot the fleet portal.',
    krs: ['Signed pilot contract with one fleet of 50+ cars'],
    goal: 'G2',
    closed: {
      outcome: 'failed',
      note: 'The pilot customer moved its decision to next quarter; the portal work continues as planned.',
      at: '',
      by,
    },
  });
  goal(Q(0), 1, 'Plug & Charge beta at our own chargers', {
    priority: 'must',
    context: 'Compatible cars start charging by plugging in at our chargers in three cities.',
    krs: ['1,000 sessions started by plugging in, without manual help', 'Contract certificates for 3 car brands'],
    caps: ['c02', 'c03'],
    goal: 'G1',
    deps: 'Decision: which certificate authority we contract',
  });
  goal(Q(0), 2, 'Drivers see where they can charge', {
    context: 'The map shows live availability for public chargers.',
    krs: ['Availability shown for 95% of public chargers'],
    caps: ['c01'],
    goal: 'G1',
  });
  goal(Q(0), 3, 'Prices ready for smart charging', {
    context: 'Day-ahead prices reach the platform so charging can follow cheap hours next PI.',
    krs: ['Day-ahead prices in the platform every day by 14:00'],
    caps: ['c11'],
    goal: 'G3',
  });
  goal(Q(1), 1, 'First fleet live on the portal', {
    priority: 'must',
    context: 'One fleet manages its drivers, cards and limits in the portal.',
    krs: ['One fleet with 50+ drivers onboarded', 'Spending limits used by the fleet manager'],
    caps: ['c07', 'c08'],
    goal: 'G2',
  });
}

/** lanes and the strategy with three goals */
function seedLanesAndStrategy(store: Store, by: string) {
  const lanes: [string, string, string][] = [
    ['app', 'Driver app', 'mobile experience'],
    ['web', 'Web portal', 'self-service on the web'],
    ['fleet', 'Fleet portal', 'B2B customers'],
    ['platform', 'Charging platform', 'backend services'],
    ['energy', 'Energy & pricing', 'tariffs and smart charging'],
  ];
  lanes.forEach(([id, name, hint], i) => store.create('lanes', { name, hint, order: i }, by, undefined, id));
  store.create(
    'strategy',
    {
      vision: 'Charging an electric car should be as easy as parking it: plug in, walk away, pay the fair price.',
      goals: [
        {
          id: 'G1',
          title: 'Make public charging invisible',
          outcome: 'Drivers start charging without an app, a card or a tariff choice.',
          measure: 'Share of sessions started by plugging in',
          target: '60%',
          by: '2028',
        },
        {
          id: 'G2',
          title: 'Grow fleet revenue',
          outcome: 'Fleets run charging, limits and invoices in one place.',
          measure: 'Paying fleets',
          target: '400',
          by: '2028',
        },
        {
          id: 'G3',
          title: 'Cheapest kWh through smart energy',
          outcome: 'Most charging happens when energy is cheap and clean.',
          measure: 'Share of kWh charged off-peak',
          target: '45%',
          by: '2028',
        },
      ],
      principles: [
        'One account for drivers and fleets',
        'Open standards before proprietary integrations',
        'Every price is explainable to the driver',
      ],
      nonGoals: ['Selling charging hardware', 'Running our own energy trading desk'],
    },
    by,
    undefined,
    'main',
  );
}

/** three concepts at different maturity */
function seedConcepts(store: Store, by: string) {
  const con = (
    id: string,
    title: string,
    status: string,
    priority: number,
    summary: Record<string, string>,
    more: Record<string, unknown>,
  ) =>
    store.create(
      'concepts',
      {
        title,
        status,
        priority,
        summary,
        kpis: [],
        vision: '',
        elements: [],
        flow: [],
        notDoing: [],
        deliverables: [],
        followOns: [],
        external: [],
        legal: { state: '', notes: '' },
        questions: [],
        ...more,
      },
      by,
      undefined,
      id,
    );
  SAMPLE_CONCEPTS.forEach(c => con(...c));
}

/** creates sample items with the empty fields filled in */
function cardMaker(store: Store, by: string) {
  return (
    id: string,
    title: string,
    q: string,
    lanes: string[],
    status: string,
    goal: string,
    concepts: string[],
    extra: Record<string, unknown> = {},
  ) =>
    store.create(
      'cards',
      { ...structuredClone(blank), kind: 'capability', title, q, lanes, status, goal, concepts, ...extra },
      by,
      undefined,
      id,
    );
}

/** fifteen roadmap items with bound deliverables */
function seedCards(store: Store, by: string, Q: (k: number) => string) {
  const card = cardMaker(store, by);
  card('c01', 'Live charger availability map', Q(0), ['app'], 'done', 'G1', []);
  card('c02', 'Plug & Charge contract certificates', Q(0), ['platform', 'app'], 'dev', 'G1', ['plugcharge'], {
    deliverables: ['pc1'],
    spec: {
      ...blank.spec,
      goal: 'Issue and install contract certificates so that a car can identify itself at the charger.',
      why: 'Plug & Charge is impossible without a certificate in the car.',
      who: 'Drivers of compatible cars',
      scope: ['Certificate issuing', 'Installation into the car', 'Renewal and revocation'],
      ac: [
        'A compatible car starts charging within 10 seconds of plugging in',
        'A revoked certificate is refused at every charger',
      ],
      success: ['60% of sessions of compatible cars start by plugging in'],
      out: ['Cars without ISO 15118 support'],
      notes: '',
    },
    legal: {
      ...blank.legal,
      state: 'yellow',
      tasks: 'Data processing agreement with the certificate authority',
      owner: 'Legal counsel',
      due: '',
      next: 'Draft the agreement',
    },
  });
  card('c03', 'Charge point protocol 2.0 upgrade', Q(0), ['platform'], 'dev', 'G1', ['plugcharge'], {
    deliverables: ['pc1'],
  });
  card('c04', 'Certificate authority integration', Q(1), ['platform'], 'pre', 'G1', ['plugcharge'], {
    prereqs: ['c03'],
    deliverables: ['pc1'],
  });
  card('c05', 'Roaming partners accept Plug & Charge', Q(2), ['platform'], 'backlog', 'G1', ['plugcharge'], {
    prereqs: ['c04', 'c02'],
    deliverables: ['pc2'],
  });
  card('c06', 'In-app receipts and expense export', Q(1), ['app'], 'discovery', 'G2', []);
  card('c07', 'Fleet onboarding and driver cards', Q(1), ['fleet'], 'discovery', 'G2', ['fleet'], {
    deliverables: ['fl1'],
  });
  card('c08', 'Cost centres and spending limits', Q(1), ['fleet'], 'pre', 'G2', ['fleet'], {
    prereqs: ['c07'],
    deliverables: ['fl1'],
  });
  card('c09', 'Consolidated monthly invoicing', Q(2), ['fleet', 'web'], 'backlog', 'G2', ['fleet'], {
    prereqs: ['c10'],
    deliverables: ['fl2'],
  });
  card('c10', 'Billing engine with tariffs per country', Q(1), ['platform'], 'pre', 'G2', ['fleet'], {
    review: { flagged: true, reason: 'Scope grew after the pricing workshop' },
  });
  card('c11', 'Day-ahead price feed', Q(0), ['energy'], 'ready', 'G3', ['offpeak'], { deliverables: ['op1'] });
  card('c12', 'Smart charging optimiser', Q(1), ['energy', 'platform'], 'discovery', 'G3', ['offpeak'], {
    prereqs: ['c11'],
    deliverables: ['op1'],
  });
  card('c13', 'Departure time in the app', Q(2), ['app'], 'backlog', 'G3', ['offpeak'], { prereqs: ['c12'] });
  card('c14', 'Loyalty tiers and charging credits', Q(2), ['app'], 'backlog', '', []);
  card('c15', 'Account self-service on the web', Q(1), ['web'], 'blocked', 'G1', [], {
    blockedReason: 'Waiting for the identity provider contract',
  });
}

/** marketable moments paired with items and concepts */
function seedMoments(store: Store, by: string, Q: (k: number) => string) {
  const mo = (id: string, title: string, q: string, outcome: string, pair: { type: 'card' | 'concept'; id: string }) =>
    store.create(
      'cards',
      {
        ...structuredClone(blank),
        kind: 'moment',
        title,
        q,
        lanes: [],
        status: 'backlog',
        concepts: [],
        outcome,
        pair,
      },
      by,
      undefined,
      id,
    );
  mo('m1', 'Plug & Charge launch in 3 cities', Q(1), 'Drivers of compatible cars charge by plugging in.', {
    type: 'card',
    id: 'c04',
  });
  mo('m2', 'Fleet portal general availability', Q(2), 'Any fleet signs up and manages charging online.', {
    type: 'card',
    id: 'c09',
  });
  mo(
    'm3',
    'Smart off-peak charging for everyone',
    Q(3),
    'Drivers set a departure time; the app charges when it is cheapest.',
    { type: 'concept', id: 'offpeak' },
  );
}

/** decisions with due quarters and preparation */
function seedDecisions(store: Store, by: string, Q: (k: number) => string) {
  const dec = (
    id: string,
    title: string,
    subject: string,
    status: string,
    maker: string,
    want: string,
    concepts: string[],
    cards: string[],
    more: Record<string, unknown> = {},
  ) =>
    store.create(
      'decisions',
      {
        title,
        subject,
        rationale: '',
        status,
        maker,
        preparer: '',
        proposal: '',
        want,
        consequence: '',
        mitigation: '',
        impact: '',
        legal: '',
        concepts,
        cards,
        goals: [],
        ...more,
      },
      by,
      undefined,
      id,
    );
  dec(
    'd01',
    'Which certificate authority do we contract for Plug & Charge?',
    'Choose the authority that issues contract certificates.',
    'In preparation',
    'Head of Product',
    Q(0),
    ['plugcharge'],
    ['c04'],
    {
      preparer: 'Plug & Charge lead',
      consequence: 'Plug & Charge cannot launch; the beta cities slip.',
      legal: 'yellow',
      goals: ['G1'],
    },
  );
  dec(
    'd02',
    'Fleet pricing model: per seat or per kWh margin?',
    'Pricing model for the fleet portal.',
    'Planned',
    'Commercial director',
    Q(1),
    ['fleet'],
    ['c08', 'c09'],
    { consequence: 'Sales cannot sign fleet contracts.', goals: ['G2'] },
  );
  dec(
    'd03',
    'Make smart charging the default?',
    'Should new drivers start with smart charging switched on?',
    'Planned',
    'Head of Product',
    Q(2),
    ['offpeak'],
    ['c13'],
    { goals: ['G3'] },
  );
}

/** external dependencies, one with a timing conflict */
function seedExternal(store: Store, by: string, Q: (k: number) => string) {
  const ext = (id: string, name: string, org: string, type: string, due: string, more: Record<string, unknown>) =>
    store.create(
      'extdeps',
      {
        name,
        org,
        type,
        desc: '',
        due,
        status: 'In progress',
        exposure: '',
        exposureWhy: '',
        cards: [],
        concepts: [],
        goals: [],
        decisions: [],
        contact: '',
        evidence: '',
        ...more,
      },
      by,
      undefined,
      id,
    );
  ext('x1', 'Contract certificates for compatible cars', 'Certificate pool operator', 'Service / data', Q(2), {
    concepts: ['plugcharge'],
    goals: ['G1'],
    desc: 'Cars need contract certificates before Plug & Charge works for them.',
    evidence: 'Kick-off call notes',
  });
  ext('x2', 'Identity provider contract', 'Identity vendor', 'Contract', Q(1), {
    cards: ['c15'],
    exposure: 'high',
    exposureWhy: 'Blocks account self-service; no workaround.',
    contact: 'Procurement',
  });
  ext('x3', 'Day-ahead price data licence', 'Energy exchange', 'Contract', Q(-1), {
    status: 'Delivered',
    concepts: ['offpeak'],
    exposure: 'low',
    exposureWhy: 'Licence signed; renewal only.',
  });
}

/** the concept map */
function seedGraph(store: Store, by: string) {
  store.create(
    'graph',
    {
      nodes: [
        { id: 'n1', ref: { type: 'concept', id: 'plugcharge' }, label: 'Plug & Charge', x: 80, y: 80, kind: 'concept' },
        { id: 'n2', ref: { type: 'concept', id: 'fleet' }, label: 'Fleet portal', x: 420, y: 60, kind: 'concept' },
        {
          id: 'n3',
          ref: { type: 'concept', id: 'offpeak' },
          label: 'Smart off-peak charging',
          x: 420,
          y: 260,
          kind: 'concept',
        },
        { id: 'n4', label: 'Certificate authority', x: 80, y: 280, kind: 'external' },
        { id: 'n5', label: 'Energy price provider', x: 760, y: 260, kind: 'external' },
      ],
      edges: [
        { id: 'e1', a: 'n4', b: 'n1', kind: 'prerequisite', label: 'accreditation' },
        { id: 'e2', a: 'n1', b: 'n2', kind: 'related', label: 'fleet cars charge by plugging in' },
        { id: 'e3', a: 'n5', b: 'n3', kind: 'prerequisite', label: 'day-ahead prices' },
      ],
    },
    by,
    undefined,
    'main',
  );
}
