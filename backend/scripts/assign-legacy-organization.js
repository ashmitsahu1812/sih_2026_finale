const { db, rebuildAuditHashChains } = require('../database');

const [organizationId, confirmation] = process.argv.slice(2);

if (!organizationId || organizationId.length > 100 || confirmation !== '--confirm-single-org') {
  console.error('Usage: node scripts/assign-legacy-organization.js <organization-id> --confirm-single-org');
  process.exitCode = 1;
} else {
  const result = db.transaction(() => {
    const studies = db.prepare('UPDATE studies SET organizationId = ? WHERE organizationId IS NULL').run(organizationId);
    const auditRows = db.prepare('UPDATE audit_log SET organizationId = ? WHERE organizationId IS NULL').run(organizationId);
    return { studies: studies.changes, auditRows: auditRows.changes };
  })();

  rebuildAuditHashChains();
  console.log(`Assigned ${result.studies} unscoped studies and ${result.auditRows} audit entries to ${organizationId}.`);
  console.log('This treats the entire legacy database as one organization; review that mapping before running it.');
}
