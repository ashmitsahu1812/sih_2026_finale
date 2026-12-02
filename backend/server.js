const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const { db, logAudit } = require('./database');
const { authenticate, requireRoles, ROLES } = require('./auth');

const app = express();
const allowedOrigins = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://127.0.0.1:5173').split(',').map((origin) => origin.trim()).filter(Boolean);
app.use(cors({
  origin(origin, callback) {
    if (!origin || allowedOrigins.includes(origin)) return callback(null, true);
    return callback(new Error('Origin is not allowed by CORS'));
  }
}));
app.use(express.json({ limit: '32kb' }));

const sendError = (res, status, message) => res.status(status).json({ error: message });
const validText = (value, max = 200) => typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max;

app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', mode: process.env.DEMO_MODE === 'true' ? 'demo' : 'standard', authRequired: process.env.DEMO_MODE !== 'true', timestamp: new Date().toISOString() });
});

app.use('/api', authenticate);

// STUDIES
app.get('/api/studies', requireRoles(...ROLES), (req, res) => {
  try {
    const rows = db.prepare('SELECT * FROM studies WHERE organizationId = ?').all(req.actor.organizationId);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/studies/:id', requireRoles('Ethics Committee', 'Admin'), (req, res) => {
  try {
    const { id } = req.params;
    const { ethicsStatus } = req.body;
    const allowedStatuses = ['Approved', 'Renewal due', 'Under review'];
    if (!allowedStatuses.includes(ethicsStatus)) return sendError(res, 400, 'Choose a supported ethics status.');
    const { role } = req.actor;
    const updated = db.transaction(() => {
      const result = db.prepare('UPDATE studies SET ethicsStatus = ? WHERE id = ? AND organizationId = ?').run(ethicsStatus, id, req.actor.organizationId);
      if (result.changes > 0) {
        logAudit(new Date().toISOString(), role, `Updated ethics status to ${ethicsStatus} for study ${id}`, req.actor.organizationId);
      }
      return result.changes;
    })();
    if (!updated) return sendError(res, 404, 'Study not found.');
    res.json({ updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// AE RECORDS
app.get('/api/ae', requireRoles('Principal Investigator', 'Ethics Committee', 'Pharmacovigilance Staff', 'Admin', 'Regulator (read-only)'), (req, res) => {
  try {
    const rows = db.prepare(`
      SELECT ae.* FROM ae_records ae
      INNER JOIN studies s ON s.id = ae.study
      WHERE s.organizationId = ?
      ORDER BY ae.reported DESC
    `).all(req.actor.organizationId);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/ae', requireRoles('Pharmacovigilance Staff', 'Admin'), (req, res) => {
  try {
    const { study, subject, event, severity, meddra, namaste, icd11tm2, api_ref, reported } = req.body;
    if (!validText(study, 80) || !validText(subject, 80) || !validText(event, 240)) {
      return sendError(res, 400, 'Study, subject ID, and event term are required.');
    }
    if (!['AE', 'SAE'].includes(severity)) return sendError(res, 400, 'Severity must be AE or SAE.');
    const { role } = req.actor;
    if (!db.prepare('SELECT id FROM studies WHERE id = ? AND organizationId = ?').get(study, req.actor.organizationId)) {
      return sendError(res, 400, 'Select a study that exists in this workspace.');
    }
    const reportedAt = reported ? new Date(reported) : new Date();
    if (Number.isNaN(reportedAt.getTime())) return sendError(res, 400, 'Reported time must be a valid date.');
    const id = db.transaction(() => {
      const result = db.prepare(
        `INSERT INTO ae_records (study, subject, event, severity, meddra, namaste, icd11tm2, api_ref, reported, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(study.trim(), subject.trim(), event.trim(), severity, meddra || '—', namaste || '—', icd11tm2 || '—', api_ref || '—', reportedAt.toISOString(), 'Open');
      logAudit(new Date().toISOString(), role, `Logged ${severity} event (${event.trim()}) for ${subject.trim()} in ${study.trim()}`, req.actor.organizationId);
      return result.lastInsertRowid;
    })();

    res.status(201).json({ id });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/ae/:id', requireRoles('Pharmacovigilance Staff', 'Admin'), (req, res) => {
  try {
    const { status } = req.body;
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return sendError(res, 400, 'Event ID is invalid.');
    if (status !== 'Closed') return sendError(res, 400, 'Only closing an open event is supported.');
    const { role } = req.actor;
    const updated = db.transaction(() => {
      const result = db.prepare(`
        UPDATE ae_records SET status = 'Closed'
        WHERE id = ? AND status = 'Open'
          AND study IN (SELECT id FROM studies WHERE organizationId = ?)
      `).run(id, req.actor.organizationId);
      if (result.changes) logAudit(new Date().toISOString(), role, `Closed safety event ${id}`, req.actor.organizationId);
      return result.changes;
    })();
    if (!updated) return sendError(res, 404, 'Open event not found.');
    res.json({ updated });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// AUDIT LOG
app.get('/api/audit', requireRoles('Principal Investigator', 'Monitor', 'Pharmacovigilance Staff', 'Admin', 'Regulator (read-only)'), (req, res) => {
  try {
    const rows = db.prepare('SELECT * FROM audit_log WHERE organizationId = ? ORDER BY id DESC').all(req.actor.organizationId);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/audit/verify', requireRoles('Principal Investigator', 'Monitor', 'Pharmacovigilance Staff', 'Admin', 'Regulator (read-only)'), (req, res) => {
  try {
    const rows = db.prepare('SELECT * FROM audit_log WHERE organizationId = ? ORDER BY id ASC').all(req.actor.organizationId);
    let expectedLastHash = "0000000000000000000000000000000000000000000000000000000000000000";
    let isValid = true;
    let brokenAtId = null;

    for (const row of rows) {
      if (row.previousHash !== expectedLastHash) {
        isValid = false;
        brokenAtId = row.id;
        break;
      }
      const content = JSON.stringify({ t: row.t, role: row.role, action: row.action, organizationId: row.organizationId || null });
      const computedHash = crypto.createHash('sha256').update(row.previousHash + content).digest('hex');
      if (computedHash !== row.currentHash) {
        isValid = false;
        brokenAtId = row.id;
        break;
      }
      expectedLastHash = row.currentHash;
    }

    res.json({ valid: isValid, brokenAtId });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// Demo-only endpoint for showing that hash verification detects altered records.
app.post('/api/audit/corrupt', (req, res) => {
  if (process.env.DEMO_MODE !== 'true') return res.sendStatus(404);
  try {
    // Pick the last record and change its action without updating the hash
    const lastRow = db.prepare('SELECT * FROM audit_log WHERE organizationId = ? ORDER BY id DESC LIMIT 1').get(req.actor.organizationId);
    if (lastRow) {
      db.prepare('UPDATE audit_log SET action = ? WHERE id = ? AND organizationId = ?').run(lastRow.action + ' (TAMPERED)', lastRow.id, req.actor.organizationId);
    }
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.use((req, res) => sendError(res, 404, 'API route not found.'));
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || err.statusCode || 500;
  sendError(res, status, status === 500 ? 'Unexpected server error.' : err.message);
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`Backend server running on http://localhost:${PORT}`);
});
