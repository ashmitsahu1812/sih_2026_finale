const Database = require('better-sqlite3');
const path = require('path');
const db = new Database(path.join(__dirname, 'database.sqlite'));
const crypto = require('crypto');

db.pragma('journal_mode = WAL');

// Keep schema initialization non-destructive: starting the server must never erase study data.
db.exec(`
  CREATE TABLE IF NOT EXISTS studies (
    id TEXT PRIMARY KEY,
    title TEXT,
    site TEXT,
    ctri TEXT,
    ctriStatus TEXT,
    ethicsStatus TEXT,
    ethicsRenewal TEXT,
    target INTEGER,
    enrolled INTEGER,
    deviations INTEGER,
    lastVisit TEXT,
    nextVisit TEXT,
    organizationId TEXT
  );

  CREATE TABLE IF NOT EXISTS ae_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    study TEXT,
    subject TEXT,
    event TEXT,
    severity TEXT,
    meddra TEXT,
    namaste TEXT,
    icd11tm2 TEXT,
    api_ref TEXT,
    reported TEXT,
    status TEXT
  );

  CREATE TABLE IF NOT EXISTS audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    t TEXT,
    role TEXT,
    action TEXT,
    organizationId TEXT,
    previousHash TEXT,
    currentHash TEXT
  );
`);

// Upgrade older local demo databases in place. Adding nullable columns preserves
// existing study, event, and audit records instead of dropping their tables.
const columnsFor = (table) => new Set(db.prepare(`PRAGMA table_info(${table})`).all().map((column) => column.name));
const addColumnIfMissing = (table, column, definition) => {
  if (!columnsFor(table).has(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
};

for (const [column, definition] of [
  ['namaste', 'TEXT'], ['icd11tm2', 'TEXT'], ['api_ref', 'TEXT']
]) addColumnIfMissing('ae_records', column, definition);
addColumnIfMissing('studies', 'organizationId', 'TEXT');

const auditColumnsBeforeUpgrade = columnsFor('audit_log');
const needsAuditHashMigration = !auditColumnsBeforeUpgrade.has('previousHash') || !auditColumnsBeforeUpgrade.has('currentHash') || !auditColumnsBeforeUpgrade.has('organizationId');
addColumnIfMissing('audit_log', 'organizationId', 'TEXT');
addColumnIfMissing('audit_log', 'previousHash', 'TEXT');
addColumnIfMissing('audit_log', 'currentHash', 'TEXT');

const DEMO_ORGANIZATION_ID = process.env.DEMO_ORGANIZATION_ID || 'aiia-demo';
if (process.env.DEMO_MODE === 'true') {
  db.prepare('UPDATE studies SET organizationId = ? WHERE organizationId IS NULL').run(DEMO_ORGANIZATION_ID);
  db.prepare('UPDATE audit_log SET organizationId = ? WHERE organizationId IS NULL').run(DEMO_ORGANIZATION_ID);
}

const insertAudit = db.prepare(
  'INSERT INTO audit_log (t, role, action, organizationId, previousHash, currentHash) VALUES (?, ?, ?, ?, ?, ?)'
);

const GENESIS_HASH = "0000000000000000000000000000000000000000000000000000000000000000";

const rebuildAuditHashChains = () => db.transaction(() => {
  const rows = db.prepare('SELECT id, t, role, action, organizationId FROM audit_log ORDER BY id ASC').all();
  const updateHash = db.prepare('UPDATE audit_log SET previousHash = ?, currentHash = ? WHERE id = ?');
  const hashTailByOrganization = new Map();
  for (const row of rows) {
    const organizationId = row.organizationId || null;
    const previousHash = hashTailByOrganization.get(organizationId) || GENESIS_HASH;
    const content = JSON.stringify({ t: row.t, role: row.role, action: row.action, organizationId });
    const currentHash = crypto.createHash('sha256').update(previousHash + content).digest('hex');
    updateHash.run(previousHash, currentHash, row.id);
    hashTailByOrganization.set(organizationId, currentHash);
  }
})();

if (needsAuditHashMigration) {
  // Legacy audit entries had no complete hashes. Establish new org-scoped chains
  // over stored text; this does not prove historical entries were unchanged.
  rebuildAuditHashChains();
}

const logAudit = (t, role, action, organizationId = null) => {
  // Read the current tail from storage so the chain remains linked after a restart.
  const lastRow = db.prepare('SELECT currentHash FROM audit_log WHERE organizationId IS ? ORDER BY id DESC LIMIT 1').get(organizationId);
  const previousHash = lastRow ? lastRow.currentHash : GENESIS_HASH;
  const content = JSON.stringify({ t, role, action, organizationId });
  const currentHash = crypto.createHash('sha256').update(previousHash + content).digest('hex');
  insertAudit.run(t, role, action, organizationId, previousHash, currentHash);
};

// Synthetic sample records belong only to an explicitly enabled demo database.
if (process.env.DEMO_MODE === 'true' && db.prepare('SELECT COUNT(*) AS count FROM studies').get().count === 0) {
  const insertStudy = db.prepare(
    `INSERT INTO studies (id, title, site, ctri, ctriStatus, ethicsStatus, ethicsRenewal, target, enrolled, deviations, lastVisit, nextVisit, organizationId) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const seedStudies = [
    ["AIIA-CT-01", "Ashwagandha extract in generalized anxiety", "AIIA, New Delhi", "CTRI/2025/03/061234", "Registered", "Approved", "2026-10-14", 180, 132, 2, "2026-08-20", "2026-09-27"],
    ["AIIA-CT-02", "Guggulu formulation in dyslipidaemia (multi-centre)", "AIIA + 3 sites", "CTRI/2024/11/059870", "Amendment pending", "Approved", "2026-09-30", 300, 171, 5, "2026-07-30", "2026-09-24"]
  ];
  for (const row of seedStudies) insertStudy.run(...row, DEMO_ORGANIZATION_ID);

  logAudit("2026-09-24T08:00", "System", "Demo system initialized.", DEMO_ORGANIZATION_ID);
  logAudit("2026-09-24T08:15", "Principal Investigator", "Created demo study AIIA-CT-01.", DEMO_ORGANIZATION_ID);

  const insertAE = db.prepare(
    `INSERT INTO ae_records (study, subject, event, severity, meddra, namaste, icd11tm2, api_ref, reported, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const reported = new Date(Date.now() - 10 * 60 * 60 * 1000).toISOString();
  insertAE.run("AIIA-CT-02", "S-0142", "Elevated liver enzymes", "SAE", "10024690", "NM-234", "TM2-45A", "API-VOL2-110", reported, "Open");
}

module.exports = { db, logAudit, rebuildAuditHashChains };
