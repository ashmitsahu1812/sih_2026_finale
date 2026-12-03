const STORAGE_KEY = 'pramana.synthetic-demo.v1';
const ORGANIZATION_ID = 'aiia-demo';
const GENESIS_HASH = '0'.repeat(64);

const seedStudies = [
  {
    id: 'AIIA-CT-01',
    title: 'Ashwagandha extract in generalized anxiety',
    site: 'AIIA, New Delhi',
    ctri: 'CTRI/2025/03/061234',
    ctriStatus: 'Registered',
    ethicsStatus: 'Approved',
    ethicsRenewal: '2026-10-14',
    target: 180,
    enrolled: 132,
    deviations: 2,
    lastVisit: '2026-08-20',
    nextVisit: '2026-09-27',
    organizationId: ORGANIZATION_ID,
  },
  {
    id: 'AIIA-CT-02',
    title: 'Guggulu formulation in dyslipidaemia (multi-centre)',
    site: 'AIIA + 3 sites',
    ctri: 'CTRI/2024/11/059870',
    ctriStatus: 'Registered',
    ethicsStatus: 'Approved',
    ethicsRenewal: '2026-09-30',
    target: 300,
    enrolled: 171,
    deviations: 5,
    lastVisit: '2026-07-30',
    nextVisit: '2026-09-24',
    organizationId: ORGANIZATION_ID,
  },
  {
    id: 'AIIA-CT-03',
    title: 'Panchakarma protocol in chronic low back pain',
    site: 'AIIA, New Delhi',
    ctri: 'CTRI/2026/01/062210',
    ctriStatus: 'Registered',
    ethicsStatus: 'Renewal due',
    ethicsRenewal: '2026-10-05',
    target: 120,
    enrolled: 44,
    deviations: 1,
    lastVisit: '2026-08-10',
    nextVisit: '2026-10-15',
    organizationId: ORGANIZATION_ID,
  },
  {
    id: 'AIIA-CT-04',
    title: 'Observational study — Rasayana in post-COVID fatigue',
    site: 'AIIA, New Delhi',
    ctri: 'Not yet submitted',
    ctriStatus: 'Pre-registration',
    ethicsStatus: 'Under review',
    ethicsRenewal: null,
    target: 250,
    enrolled: 0,
    deviations: 0,
    lastVisit: null,
    nextVisit: null,
    organizationId: ORGANIZATION_ID,
  },
  {
    id: 'AIIA-CT-05',
    title: 'Triphala in metabolic syndrome (pilot)',
    site: 'AIIA, New Delhi',
    ctri: 'CTRI/2025/06/063441',
    ctriStatus: 'Registered',
    ethicsStatus: 'Approved',
    ethicsRenewal: '2027-06-10',
    target: 60,
    enrolled: 58,
    deviations: 0,
    lastVisit: '2026-09-10',
    nextVisit: '2026-10-10',
    organizationId: ORGANIZATION_ID,
  },
];
let initializingState;

const createInitialState = () => ({
  studies: seedStudies,
  aeRecords: [
    {
      id: 1,
      study: 'AIIA-CT-02',
      subject: 'S-0142',
      event: 'Elevated liver enzymes',
      severity: 'SAE',
      meddra: '10024690',
      namaste: 'NM-234',
      icd11tm2: 'TM2-45A',
      api_ref: 'API-VOL2-110',
      reported: new Date(Date.now() - 10 * 60 * 60 * 1000).toISOString(),
      status: 'Open',
    },
  ],
  auditLog: [],
  nextAeId: 2,
});

const saveState = (state) => {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
};

const hashText = async (value) => {
  const bytes = new TextEncoder().encode(value);
  const digest = await window.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
};

const appendAudit = async (state, role, action) => {
  const t = new Date().toISOString();
  const previousHash = state.auditLog.at(-1)?.currentHash || GENESIS_HASH;
  const content = JSON.stringify({ t, role, action, organizationId: ORGANIZATION_ID });
  const currentHash = await hashText(previousHash + content);
  state.auditLog.push({ t, role, action, organizationId: ORGANIZATION_ID, previousHash, currentHash });
};

const readState = async () => {
  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (saved) return JSON.parse(saved);
  if (!initializingState) {
    initializingState = (async () => {
      const state = createInitialState();
      await appendAudit(state, 'System', 'Synthetic demo workspace initialized.');
      await appendAudit(state, 'Principal Investigator', 'Opened portfolio workspace.');
      saveState(state);
      return state;
    })();
  }
  return initializingState;
};

const jsonResponse = (body, status = 200) => ({
  ok: status >= 200 && status < 300,
  status,
  async json() { return body; },
});

const verifyAudit = async (records) => {
  let previousHash = GENESIS_HASH;
  for (const row of records) {
    if (row.previousHash !== previousHash) return { valid: false, brokenAtId: row.id || null };
    const content = JSON.stringify({
      t: row.t,
      role: row.role,
      action: row.action,
      organizationId: row.organizationId || null,
    });
    const currentHash = await hashText(previousHash + content);
    if (currentHash !== row.currentHash) return { valid: false, brokenAtId: row.id || null };
    previousHash = currentHash;
  }
  return { valid: true, brokenAtId: null };
};

export async function handleDemoApi(path, options = {}, role = 'Principal Investigator') {
  const state = await readState();
  const method = (options.method || 'GET').toUpperCase();
  const body = options.body ? JSON.parse(options.body) : {};

  if (path === '/studies' && method === 'GET') {
    return jsonResponse(state.studies);
  }
  if (path === '/ae' && method === 'GET') {
    return jsonResponse([...state.aeRecords].sort((a, b) => b.reported.localeCompare(a.reported)));
  }
  if (path === '/audit' && method === 'GET') {
    return jsonResponse([...state.auditLog].reverse());
  }
  if (path === '/audit/verify' && method === 'GET') {
    return jsonResponse(await verifyAudit(state.auditLog));
  }
  if (path === '/audit/corrupt' && method === 'POST') {
    const last = state.auditLog.at(-1);
    if (last) last.action += ' (TAMPERED)';
    saveState(state);
    return jsonResponse({ success: true });
  }

  const studyMatch = path.match(/^\/studies\/([^/]+)$/);
  if (studyMatch && method === 'PUT') {
    const study = state.studies.find((item) => item.id === decodeURIComponent(studyMatch[1]));
    if (!study) return jsonResponse({ error: 'Study not found.' }, 404);
    study.ethicsStatus = body.ethicsStatus;
    await appendAudit(state, role, `Updated ethics status to ${body.ethicsStatus} for study ${study.id}`);
    saveState(state);
    return jsonResponse({ updated: 1 });
  }

  if (path === '/ae' && method === 'POST') {
    const record = {
      id: state.nextAeId++,
      study: body.study,
      subject: body.subject,
      event: body.event,
      severity: body.severity,
      meddra: body.meddra || '—',
      namaste: body.namaste || '—',
      icd11tm2: body.icd11tm2 || '—',
      api_ref: body.api_ref || '—',
      reported: body.reported || new Date().toISOString(),
      status: 'Open',
    };
    state.aeRecords.push(record);
    await appendAudit(state, role, `Logged ${record.severity} event (${record.event}) for ${record.subject} in ${record.study}`);
    saveState(state);
    return jsonResponse({ id: record.id }, 201);
  }

  const eventMatch = path.match(/^\/ae\/(\d+)$/);
  if (eventMatch && method === 'PUT') {
    const record = state.aeRecords.find((item) => item.id === Number(eventMatch[1]) && item.status === 'Open');
    if (!record) return jsonResponse({ error: 'Open event not found.' }, 404);
    record.status = 'Closed';
    await appendAudit(state, role, `Closed safety event ${record.id}`);
    saveState(state);
    return jsonResponse({ updated: 1 });
  }

  return jsonResponse({ error: 'API route not found.' }, 404);
}
