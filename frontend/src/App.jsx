import { useState, useEffect } from 'react';
import { PieChart, Pie, Cell, BarChart, Bar, LineChart, Line, CartesianGrid, XAxis, YAxis, Tooltip, ResponsiveContainer } from 'recharts';
import './index.css';
import Analytics from './Analytics';
import AuthScreen from './AuthScreen';
import { firebaseAuth, firebaseConfigured, googleProvider, onAuthStateChanged, signInWithPopup, signOut } from './firebase';
import { handleDemoApi } from './demoStore';

const ROLE_PERMS = {
  "Principal Investigator": {edit:false, addAE:false, allowedTabs: ['portfolio', 'analytics', 'pv', 'audit'], defaultTab: 'portfolio', note:"Study oversight: enrollment progress, trial milestones, and safety overview."},
  "Study Coordinator": {edit:false, addAE:false, allowedTabs: ['portfolio'], defaultTab: 'portfolio', note:"Operations view: study progress, site schedules, and upcoming milestones."},
  "Monitor": {edit:false, addAE:false, allowedTabs: ['portfolio', 'audit'], defaultTab: 'portfolio', note:"Monitoring view: protocol deviations, visit schedules, and activity history."},
  "Ethics Committee": {edit:true, addAE:false, allowedTabs: ['regulatory', 'pv'], defaultTab: 'regulatory', note:"Safety & Ethics Oversight: Focus on approvals, renewals, and SAE safety signals."},
  "Pharmacovigilance Staff": {edit:false, addAE:true, allowedTabs: ['pv', 'audit'], defaultTab: 'pv', note:"Safety Intelligence: Focus on NPvCC logging, dual-coding (NAMASTE/MedDRA), and regulatory clocks."},
  "Admin": {edit:true, addAE:true, allowedTabs: ['portfolio', 'analytics', 'regulatory', 'pv', 'audit'], defaultTab: 'portfolio', note:"Demo workspace view: study oversight, ethics status, safety, and audit."},
  "Regulator (read-only)": {edit:false, addAE:false, allowedTabs: ['portfolio', 'analytics', 'regulatory', 'pv', 'audit'], defaultTab: 'portfolio', note:"Read-only demo view of study milestones and safety records."}
};

const ROLE_DASHBOARDS = {
  "Principal Investigator": { title: 'Investigator overview', subtitle: 'A portfolio view of enrollment, ethics milestones, monitoring, and safety.', focus: 'Trial progress and decisions that need investigator attention' },
  "Study Coordinator": { title: 'Site operations', subtitle: 'A practical view of study milestones and upcoming site activity.', focus: 'Visit schedules, enrollment progress, and operational follow-up' },
  "Monitor": { title: 'Monitoring overview', subtitle: 'A focused view of visit timeliness and protocol quality signals.', focus: 'Overdue visits and protocol deviations' },
  "Ethics Committee": { title: 'Ethics review queue', subtitle: 'Track approval status and upcoming renewal dates across demo studies.', focus: 'Renewals due and items under review' },
  "Pharmacovigilance Staff": { title: 'Safety operations', subtitle: 'Review open event records and their illustrative reporting clocks.', focus: 'Open AE/SAE cases and reporting deadlines' },
  "Admin": { title: 'Program overview', subtitle: 'A cross-functional view of study, ethics, monitoring, and safety activity.', focus: 'Portfolio exceptions and workflow status' },
  "Regulator (read-only)": { title: 'Oversight workspace', subtitle: 'Review synthetic milestones and safety records in a read-only demo view.', focus: 'Study milestones and recorded activity' }
};

const trendData = [
  { month: 'Jan', enrolled: 12 },
  { month: 'Feb', enrolled: 25 },
  { month: 'Mar', enrolled: 45 },
  { month: 'Apr', enrolled: 85 },
  { month: 'May', enrolled: 125 },
  { month: 'Jun', enrolled: 156 }
];

const DEMO_MODE = import.meta.env.VITE_DEMO_MODE !== 'false';
const isLocalHost = ['localhost', '127.0.0.1'].includes(window.location.hostname);
const API_URL = import.meta.env.VITE_API_URL || (isLocalHost ? 'http://localhost:3001/api' : '');
const USE_LOCAL_DEMO_STORE = DEMO_MODE && !API_URL;

function App() {
  const [demoRole, setDemoRole] = useState('Principal Investigator');
  const [firebaseUser, setFirebaseUser] = useState(null);
  const [firebaseClaims, setFirebaseClaims] = useState(null);
  const [authReady, setAuthReady] = useState(DEMO_MODE);
  const [authError, setAuthError] = useState('');
  const [tab, setTab] = useState('portfolio');
  const [studies, setStudies] = useState([]);
  const [aeRecords, setAeRecords] = useState([]);
  const [auditLog, setAuditLog] = useState([]);
  const [auditStatus, setAuditStatus] = useState(null); // null, 'checking', 'valid', 'invalid'
  const [loading, setLoading] = useState(true);
  const [apiError, setApiError] = useState('');
  const [notice, setNotice] = useState('');
  const [saving, setSaving] = useState(false);
  const role = DEMO_MODE ? demoRole : firebaseClaims?.role;
  const canReadSafety = ['Principal Investigator', 'Ethics Committee', 'Pharmacovigilance Staff', 'Admin', 'Regulator (read-only)'].includes(role);
  const canReadAudit = ['Principal Investigator', 'Monitor', 'Pharmacovigilance Staff', 'Admin', 'Regulator (read-only)'].includes(role);

  useEffect(() => {
    if (DEMO_MODE) return undefined;
    if (!firebaseConfigured || !firebaseAuth) {
      setAuthReady(true);
      return undefined;
    }

    return onAuthStateChanged(firebaseAuth, async (user) => {
      setFirebaseUser(user);
      setFirebaseClaims(null);
      if (user) {
        try {
          const token = await user.getIdTokenResult();
          setFirebaseClaims(token.claims);
          setAuthError('');
        } catch (error) {
          setAuthError(error.message);
        }
      }
      setAuthReady(true);
    });
  }, []);

  const apiFetch = async (path, options = {}) => {
    const headers = { ...(options.headers || {}) };
    if (DEMO_MODE) headers['X-Demo-Role'] = demoRole;
    else if (firebaseUser) headers.Authorization = `Bearer ${await firebaseUser.getIdToken()}`;
    if (USE_LOCAL_DEMO_STORE) return handleDemoApi(path, { ...options, headers }, demoRole);
    return fetch(`${API_URL}${path}`, { ...options, headers });
  };

  const loadData = async () => {
    setApiError('');
    try {
      const [stRes, aeRes, auRes] = await Promise.all([
        apiFetch('/studies'),
        canReadSafety ? apiFetch('/ae') : Promise.resolve(null),
        canReadAudit ? apiFetch('/audit') : Promise.resolve(null)
      ]);
      for (const response of [stRes, aeRes, auRes].filter(Boolean)) {
        if (!response.ok) throw new Error(`Backend returned ${response.status}.`);
      }
      const [studyData, aeData, auditData] = await Promise.all([
        stRes.json(),
        aeRes ? aeRes.json() : Promise.resolve([]),
        auRes ? auRes.json() : Promise.resolve([])
      ]);
      if (!Array.isArray(studyData) || !Array.isArray(aeData) || !Array.isArray(auditData)) throw new Error('Backend returned data in an unexpected format.');
      setStudies(studyData);
      setAeRecords(aeData);
      setAuditLog(auditData);
    } catch (error) {
      setApiError(`Could not connect to the PRAMANA API. ${error.message} Start the backend and refresh.`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (DEMO_MODE) loadData();
    else if (authReady && firebaseUser && firebaseClaims?.role) loadData();
  }, [authReady, firebaseUser, firebaseClaims?.role, demoRole]);

  const handleGoogleSignIn = async () => {
    try {
      setAuthError('');
      await signInWithPopup(firebaseAuth, googleProvider);
    } catch (error) {
      setAuthError(error.message);
    }
  };

  const handleSignOut = async () => {
    if (firebaseAuth) await signOut(firebaseAuth);
  };

  const updateEthicsStatus = async (id, newStatus) => {
    try {
      const response = await apiFetch(`/studies/${id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ethicsStatus: newStatus })
      });
      if (!response.ok) throw new Error((await response.json()).error || 'Status update failed.');
      setNotice(`Ethics status updated for ${id}.`);
      await loadData();
    } catch (error) {
      setNotice(error.message);
    }
  };

  const closeEvent = async (id) => {
    try {
      const response = await apiFetch(`/ae/${id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: 'Closed' })
      });
      if (!response.ok) throw new Error((await response.json()).error || 'Could not close event.');
      setNotice(`Safety event #${id} closed.`);
      await loadData();
    } catch (error) {
      setNotice(error.message);
    }
  };

  const verifyAuditLog = async () => {
    setAuditStatus('checking');
    try {
      const res = await apiFetch('/audit/verify');
      const data = await res.json();
      setAuditStatus(data.valid ? 'valid' : 'invalid');
    } catch (e) {
      setAuditStatus('error');
    }
  };

  const corruptAuditLog = async () => {
    await apiFetch('/audit/corrupt', { method: 'POST' });
    loadData();
    setAuditStatus(null);
  };

  // Helper for real-time countdown (use current time instead of static date)
  const [now, setNow] = useState(new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 10000); // update every 10s
    return () => clearInterval(timer);
  }, []);

  const daysUntil = (dateStr) => {
    if(!dateStr || dateStr === "—") return null;
    return Math.round((new Date(dateStr) - now) / 86400000);
  };

  const active = studies.filter(s=>s.ctriStatus!=="Pre-registration").length;
  const totalTarget = studies.reduce((a,s)=>a+s.target,0);
  const totalEnrolled = studies.reduce((a,s)=>a+s.enrolled,0);
  const renewalsDue = studies.filter(s=>{const d=daysUntil(s.ethicsRenewal); return d!==null && d<=30;}).length;
  const overdueVisits = studies.filter(s=>{const d=daysUntil(s.nextVisit); return d!==null && d<0;}).length;
  const openAE = aeRecords.filter(r=>r.status==="Open").length;
  const totalDeviations = studies.reduce((sum, study) => sum + (Number(study.deviations) || 0), 0);
  const upcomingVisits = studies.filter((study) => {
    const days = daysUntil(study.nextVisit);
    return days !== null && days >= 0 && days <= 14;
  }).length;
  const dashboardMetrics = role === 'Study Coordinator'
    ? [
        { label: 'Studies in workspace', value: active, sub: `${studies.length} total records` },
        { label: 'Enrollment progress', value: `${totalEnrolled} / ${totalTarget}`, sub: `${totalTarget ? Math.round(totalEnrolled / totalTarget * 100) : 0}% of target`, tone: 'ok' },
        { label: 'Visits in next 14 days', value: upcomingVisits, sub: 'scheduled monitoring dates' },
        { label: 'Studies to follow up', value: overdueVisits, sub: 'past the next visit date', tone: overdueVisits ? 'warn' : 'ok' }
      ]
    : role === 'Monitor'
      ? [
          { label: 'Overdue visits', value: overdueVisits, sub: 'monitoring follow-up', tone: overdueVisits ? 'warn' : 'ok' },
          { label: 'Protocol deviations', value: totalDeviations, sub: 'across demo studies' },
          { label: 'Studies monitored', value: active, sub: `${studies.length} total records` },
          { label: 'Visits in next 14 days', value: upcomingVisits, sub: 'scheduled monitoring dates' }
        ]
      : [
          { label: 'Studies active', value: `${active} / ${studies.length}`, sub: 'in this workspace' },
          { label: 'Enrollment', value: `${totalEnrolled} / ${totalTarget}`, sub: `${totalTarget ? Math.round(totalEnrolled / totalTarget * 100) : 0}% of target`, tone: 'ok' },
          { label: 'Renewals due', value: renewalsDue, sub: 'within 30 days', tone: renewalsDue ? 'warn' : 'ok' },
          { label: 'Overdue visits', value: overdueVisits, sub: 'monitoring delayed', tone: overdueVisits ? 'warn' : 'ok' },
          { label: 'Open safety events', value: openAE, sub: 'cases to follow up', tone: openAE ? 'warn' : 'ok' }
        ];

  const tagFor = (status) => {
    const okWords=["Registered","Approved","Closed"], warnWords=["Amendment pending","Renewal due","Under review","Pre-registration"];
    if(okWords.includes(status)) return <span className="tag green">{status}</span>;
    if(warnWords.includes(status)) return <span className="tag amber">{status}</span>;
    return <span className="tag red">{status}</span>;
  };

  // Alerts logic
  let alerts = [];
  studies.forEach(s=>{
    const dRen = daysUntil(s.ethicsRenewal);
    if(dRen!==null && dRen<=30) alerts.push({sev:dRen<0?"red":"amber", text:`${s.id} — ethics renewal ${dRen<0?`overdue by ${-dRen}d`:`due in ${dRen}d`} (${s.ethicsRenewal})`});
    const dVis = daysUntil(s.nextVisit);
    if(dVis!==null && dVis<0) alerts.push({sev:"red", text:`${s.id} — monitoring visit overdue by ${-dVis} day(s)`});
    if(s.target>0 && s.enrolled/s.target < 0.4 && s.ctriStatus==="Registered") alerts.push({sev:"amber", text:`${s.id} — enrolment lag: ${s.enrolled}/${s.target} (${Math.round(100*s.enrolled/s.target)}%)`});
  });
  
  aeRecords.forEach(r=>{
    if(r.status==="Open"){
      const reportedAt = new Date(r.reported);
      const deadline = new Date(reportedAt.getTime() + (r.severity === "SAE" ? 24 : 168) * 3600000);
      const hoursLeft = (deadline - now) / 3600000;
      
      if(hoursLeft<0) alerts.push({sev:"red", text:`${r.study} — ${r.severity} "${r.event}" past reporting deadline`});
      else if(hoursLeft<24) alerts.push({sev:"amber", text:`${r.study} — ${r.severity} "${r.event}" reporting due in ${Math.round(hoursLeft)}h`});
    }
  });
  if(!alerts.length) alerts.push({sev:"amber", text:"No active alerts."});

  const handleAEForm = async (e) => {
    e.preventDefault();
    setSaving(true);
    const fd = new FormData(e.target);
    const study = fd.get('study'), subj = fd.get('subject'), ev = fd.get('event'), sev = fd.get('severity');
    const meddra = fd.get('meddra')||"—";
    const namaste = fd.get('namaste')||"—";
    const icd11tm2 = fd.get('icd11tm2')||"—";
    const api_ref = fd.get('api_ref')||"—";
    
    const reported = now.toISOString(); // Use actual current time
    
    try {
      const response = await apiFetch('/ae', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ study, subject:subj, event:ev, severity:sev, meddra, namaste, icd11tm2, api_ref, reported, status:"Open" })
      });
      if (!response.ok) throw new Error((await response.json()).error || 'Could not save event.');
      setNotice('Safety event recorded. Reporting clock started.');
      e.target.reset();
      await loadData();
    } catch (error) {
      setNotice(error.message);
    } finally {
      setSaving(false);
    }
  };

  const perms = ROLE_PERMS[role];
  const roleDashboard = ROLE_DASHBOARDS[role];

  if (!DEMO_MODE && !authReady) return <AuthScreen mode="loading" />;
  if (!DEMO_MODE && !firebaseConfigured) return <AuthScreen mode="config" />;
  if (!DEMO_MODE && !firebaseUser) return <AuthScreen mode={authError ? 'error' : 'sign-in'} error={authError} onGoogleSignIn={handleGoogleSignIn} />;
  if (!DEMO_MODE && !perms) return <AuthScreen mode="role-missing" email={firebaseUser?.email} onSignOut={handleSignOut} />;

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <div className="logo-icon">P</div>
          <div className="brand-text">
            <h1>PRAMANA</h1>
            <span className="mark">{DEMO_MODE ? 'AIIA CTMS · SIH 2026 CONCEPT DEMO' : 'CLINICAL TRIAL OPERATIONS'}</span>
          </div>
        </div>
        
        <nav className="nav">
          {perms.allowedTabs.includes('portfolio') && <button className={tab==='portfolio'?'active':''} onClick={()=>setTab('portfolio')}>Portfolio &amp; KPIs</button>}
          {perms.allowedTabs.includes('analytics') && <button className={tab==='analytics'?'active':''} onClick={()=>setTab('analytics')}>Analytics</button>}
          {perms.allowedTabs.includes('regulatory') && <button className={tab==='regulatory'?'active':''} onClick={()=>setTab('regulatory')}>Regulatory &amp; Ethics</button>}
          {perms.allowedTabs.includes('pv') && <button className={tab==='pv'?'active':''} onClick={()=>setTab('pv')}>Pharmacovigilance</button>}
          {perms.allowedTabs.includes('audit') && <button className={tab==='audit'?'active':''} onClick={()=>setTab('audit')}>Audit Trail</button>}
        </nav>

        <div className="topbar-right">
          {DEMO_MODE && <span className="synthetic-badge">ALL DATA SYNTHETIC — NOT REAL TRIALS</span>}
          {!DEMO_MODE && <button className="sign-out-button" onClick={handleSignOut}>{firebaseUser.email} · Sign out</button>}
        </div>
      </header>

      <div className="subheader">
        <div className="role-block">
          <label>{DEMO_MODE ? 'DEMO ROLE:' : 'YOUR ROLE:'}</label>
          {DEMO_MODE
            ? <select value={role} onChange={e => {
                const newRole = e.target.value;
                setDemoRole(newRole);
                setTab(ROLE_PERMS[newRole].defaultTab);
              }}>
                {Object.keys(ROLE_PERMS).map(r => <option key={r}>{r}</option>)}
              </select>
            : <span className="role-pill">{role}</span>}
          <span className="perm-note">{perms.note}</span>
          {DEMO_MODE
            ? <span className="auth-state"><i /> {USE_LOCAL_DEMO_STORE ? 'Synthetic demo data · saved in this browser' : 'Demo access · authentication not connected'}</span>
            : <span className="auth-state"><i className="auth-dot-active" /> Signed in as {firebaseUser.email}</span>}
        </div>
        
        <div className="subheader-actions">
           {tab === 'audit' && <button onClick={verifyAuditLog} className="cta">Verify Integrity</button>}
        </div>
      </div>

      <div className="system-messages" aria-live="polite">
        {apiError && <div className="system-message error"><strong>API unavailable</strong><span>{apiError}</span><button onClick={loadData}>Retry</button></div>}
        {notice && <div className="system-message"><span>{notice}</span><button aria-label="Dismiss message" onClick={() => setNotice('')}>Dismiss</button></div>}
        {!apiError && loading && <div className="system-message"><span>Connecting to the demo workspace…</span></div>}
      </div>

      <main>
        {perms.allowedTabs.includes('portfolio') && (
        <section className={`section ${tab==='portfolio'?'active':''}`}>
          <div className="pagehead">
            <div className="workspace-heading">
              <span className="eyebrow">{role} · WORKSPACE</span>
              <h2>{roleDashboard.title}</h2>
              <p>{roleDashboard.subtitle}</p>
            </div>
            <div className="workspace-focus"><span>WORKSPACE FOCUS</span><strong>{roleDashboard.focus}</strong></div>
          </div>
          <div className="kpis">
            {dashboardMetrics.map((metric) => (
              <div className={`kpi ${metric.tone || ''}`} key={metric.label}>
                <div className="lbl">{metric.label}</div>
                <div className="num">{metric.value}</div>
                <div className="kpi-sub">{metric.sub}</div>
              </div>
            ))}
          </div>
          
          {alerts.length > 0 && (
            <div className="alert-banner">
              <div className="alert-icon">!</div>
              <div className="alert-content">
                <strong>Attention Required</strong>
                {alerts.map((a, i) => (
                  <div key={i}>{a.text}</div>
                ))}
              </div>
            </div>
          )}

          <div className="dashboard-charts">
            <div className="panel chart-panel">
              <h3>Enrolment Overview</h3>
              <div style={{ height: 160, padding: '10px 0 0' }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={[
                        { name: 'Enrolled', value: totalEnrolled },
                        { name: 'Remaining', value: Math.max(0, totalTarget - totalEnrolled) }
                      ]}
                      cx="50%" cy="50%"
                      innerRadius={45}
                      outerRadius={65}
                      paddingAngle={5}
                      dataKey="value"
                    >
                      <Cell fill="var(--green)" />
                      <Cell fill="var(--border-soft)" />
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
                <div style={{textAlign:'center', marginTop:'-102px', fontWeight:'800', fontSize:'20px', color:'var(--navy)'}}>
                  {totalTarget ? Math.round(totalEnrolled/totalTarget*100) : 0}%
                </div>
              </div>
            </div>

            <div className="panel chart-panel">
              <h3>Site Performance</h3>
              <div style={{ height: 160, padding: '10px' }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={studies.slice(0, 5)} margin={{top:10, right:10, left:-25, bottom:0}}>
                    <XAxis dataKey="id" tick={{fontSize: 10}} axisLine={false} tickLine={false} />
                    <YAxis tick={{fontSize: 10}} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{fill: '#f1f5f9'}} />
                    <Bar dataKey="enrolled" fill="var(--navy)" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="panel chart-panel">
              <h3>Enrolment Trend</h3>
              <div style={{ height: 160, padding: '10px' }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={trendData} margin={{top:10, right:10, left:-25, bottom:0}}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="month" tick={{fontSize: 10}} axisLine={false} tickLine={false} />
                    <YAxis tick={{fontSize: 10}} axisLine={false} tickLine={false} />
                    <Tooltip />
                    <Line type="monotone" dataKey="enrolled" stroke="var(--accent)" strokeWidth={3} dot={{r: 4}} activeDot={{r: 6}} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          <div className="panel" style={{border: 'none', boxShadow: 'none'}}>
            <h3>Site Enrolment - Synthetic</h3>
            <div className="overflow-x">
              <table className="styled-table">
                <thead><tr><th>SITE / STUDY</th><th>CTRI</th><th>ETHICS</th><th>ENROLLED</th><th>PROGRESS</th><th>DEVIATIONS</th><th>MONITORING</th></tr></thead>
                <tbody>
                  {studies.map(s => {
                    const pct = s.target ? Math.min(100, Math.round(100*s.enrolled/s.target)) : 0;
                    return (
                      <tr key={s.id}>
                        <td><b>{s.id}</b><br/><span className="small">{s.title}</span></td>
                        <td><span className="small" style={{fontFamily:'var(--mono)'}}>{s.ctri}</span></td>
                        <td>{tagFor(s.ethicsStatus)}</td>
                        <td style={{textAlign: 'center'}}>{s.enrolled}</td>
                        <td style={{width: '200px'}}>
                          <div style={{display:'flex', alignItems:'center', gap:'8px'}}>
                            <div className="bar"><i style={{width:`${pct}%`, background: pct < 50 ? 'var(--alert-orange)' : 'var(--green)'}}></i></div>
                            <span className="small">{pct}%</span>
                          </div>
                        </td>
                        <td style={{textAlign: 'center'}}>{s.deviations}</td>
                        <td className="small">Next: {s.nextVisit}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
        )}

        {perms.allowedTabs.includes('analytics') && (
        <section className={`section ${tab==='analytics'?'active':''}`}>
          <Analytics studies={studies} aeRecords={aeRecords} />
        </section>
        )}

        {perms.allowedTabs.includes('regulatory') && (
        <section className={`section ${tab==='regulatory'?'active':''}`}>
          <div className="pagehead">
            <div><span className="eyebrow">{role} · WORKSPACE</span><h2>{roleDashboard.title}</h2><p>{roleDashboard.subtitle}</p></div>
          </div>
          <div className="panel" style={{border: 'none', boxShadow: 'none'}}>
            <div className="overflow-x">
              <table className="styled-table">
                <thead><tr><th>STUDY</th><th>CTRI STATUS</th><th>ETHICS STATUS</th><th>ETHICS RENEWAL</th><th>ACTION</th></tr></thead>
                <tbody>
                  {studies.map(s => (
                    <tr key={s.id}>
                      <td><b>{s.id}</b><br/><span className="small">{s.title}</span></td>
                      <td>{tagFor(s.ctriStatus)}</td>
                      <td>{tagFor(s.ethicsStatus)}</td>
                      <td className="small">{s.ethicsRenewal}</td>
                      <td>
                        {perms.edit ? (
                          <select className="table-select" value={s.ethicsStatus} onChange={(e) => updateEthicsStatus(s.id, e.target.value)}>
                            <option>Approved</option>
                            <option>Renewal due</option>
                            <option>Under review</option>
                          </select>
                        ) : <span className="small">—</span>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
        )}

        {perms.allowedTabs.includes('pv') && (
        <section className={`section ${tab==='pv'?'active':''}`}>
          <div className="pagehead">
            <div><span className="eyebrow">{role} · WORKSPACE</span><h2>{roleDashboard.title}</h2><p>{roleDashboard.subtitle}</p></div>
          </div>
          <div className="panel">
            <h3>Report a new event (Dual-Coding Enabled)</h3>
            <p className="small" style={{marginBottom:'16px', opacity: 0.7}}>
              Supports standard regulatory reporting alongside traditional Ayurveda specific terminology.
            </p>
            {!perms.addAE ? (
              <div className="locked">Only Pharmacovigilance Staff or Admin can log new AE/SAE events. Switch role above to try it.</div>
            ) : (
              <form onSubmit={handleAEForm}>
                <div className="formgrid" style={{ gridTemplateColumns: '1fr 1fr 1fr' }}>
                  <div><label htmlFor="ae-study">Study</label><select id="ae-study" name="study" required disabled={!studies.length}>{studies.map(s=><option key={s.id} value={s.id}>{s.id}</option>)}</select></div>
                  <div><label htmlFor="ae-subject">Subject ID</label><input id="ae-subject" name="subject" placeholder="S-0201" required maxLength={80} /></div>
                  <div><label htmlFor="ae-event">Event term</label><input id="ae-event" name="event" placeholder="e.g. nausea" required maxLength={240} /></div>
                  
                  <div><label>Severity</label><select name="severity"><option>AE</option><option value="SAE">SAE (Starts 24h Clock)</option></select></div>
                  
                  <div style={{gridColumn: '1 / -1', marginTop: '10px', paddingTop: '10px', borderTop: '1px solid var(--border)'}}>
                    <b className="small">Intervention & Event Coding</b>
                  </div>
                  <div><label>NAMASTE Code (Ayush)</label><input name="namaste" placeholder="e.g. NM-501" /></div>
                  <div><label>WHO ICD-11 TM2 Code</label><input name="icd11tm2" placeholder="e.g. TM2-45A" /></div>
                  <div><label>MedDRA Code (Global)</label><input name="meddra" placeholder="10028813" /></div>
                  <div><label>API Reference (Formulation)</label><input name="api_ref" placeholder="API-VOL1-45" /></div>
                  
                </div>
                <div style={{padding:'16px 18px'}}><button type="submit" className="cta" disabled={saving || !studies.length}>{saving ? 'Saving…' : 'Log event & Start Clock'}</button></div>
              </form>
            )}
          </div>
          <div className="panel" style={{border: 'none', boxShadow: 'none'}}>
            <div className="overflow-x">
              <table className="styled-table">
                <thead><tr><th>STUDY</th><th>EVENT / CODING</th><th>SEVERITY</th><th>REPORTED</th><th>DEADLINE</th><th>STATUS</th><th>ACTION</th></tr></thead>
                <tbody>
                  {aeRecords.map((r,i) => {
                    const reportedAt = new Date(r.reported);
                    // Standard AE gets 168h (7 days), SAE gets 24h
                    const hoursAllowed = r.severity === "SAE" ? 24 : 168;
                    const deadline = new Date(reportedAt.getTime() + (hoursAllowed * 3600000));
                    
                    const msLeft = deadline - now;
                    const hoursLeft = Math.floor(msLeft / 3600000);
                    const minsLeft = Math.floor((msLeft % 3600000) / 60000);
                    
                    const dlLabel = r.status==="Closed" ? "closed" : (
                      msLeft < 0 ? `overdue ${-hoursLeft}h` : `${hoursLeft}h ${minsLeft}m left`
                    );
                    const dlCls = r.status==="Closed" ? "" : (msLeft<0 ? "red" : msLeft<24*3600000 ? "amber" : "green");
                    
                    return (
                      <tr key={i}>
                        <td>{r.study}<br/><span className="small">{r.subject}</span></td>
                        <td>
                          <b>{r.event}</b><br/>
                          <span className="small" style={{fontFamily:'var(--mono)'}}>
                            NAMASTE: {r.namaste || '—'} | TM2: {r.icd11tm2 || '—'} | MedDRA: {r.meddra || '—'}
                          </span>
                        </td>
                        <td>{r.severity==="SAE"?<span className="tag red">SAE</span>:<span className="tag amber">AE</span>}</td>
                        <td className="small">{r.reported.replace('T',' ').substring(0, 16)}</td>
                        <td className={`deadline ${dlCls}`}>
                           {r.severity==="SAE" && r.status==="Open" && <span style={{display:'inline-block', width:'8px', height:'8px', background:'red', borderRadius:'50%', marginRight:'6px', animation:'pulse 1.5s infinite'}}></span>}
                           <b>{dlLabel}</b>
                        </td>
                        <td>{tagFor(r.status)}</td>
                        <td>{r.status === 'Open' && perms.addAE ? <button className="text-button" onClick={() => closeEvent(r.id)}>Close case</button> : <span className="small">—</span>}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </section>
        )}

        {perms.allowedTabs.includes('audit') && (
        <section className={`section ${tab==='audit'?'active':''}`}>
          <div className="pagehead">
            <div><h2>Audit Trail</h2><p>Time-stamped activity log with SHA-256 hash-chain verification</p></div>
          </div>
          
          {auditStatus && (
            <div className={`audit-status ${auditStatus}`}>
              <div>
                <b>{auditStatus === 'valid' ? '✅ Hash chain verified' : auditStatus === 'invalid' ? '❌ TAMPERING DETECTED' : '⏳ Checking hashes...'}</b>
                <p className="small" style={{margin: '4px 0 0', opacity: 0.8}}>
                  {auditStatus === 'valid' ? 'The stored records match their sequential SHA-256 hashes.' : auditStatus === 'invalid' ? 'Hash chain broken! A record was modified after it was appended.' : 'Recalculating SHA-256 hashes...'}
                </p>
              </div>
              {import.meta.env.DEV && auditStatus === 'valid' && (
                <button onClick={corruptAuditLog} className="tamper-btn">Simulate Tampering (Demo)</button>
              )}
            </div>
          )}

          <div className="panel" style={{border: 'none', boxShadow: 'none'}}>
            <div>
              {!auditLog.length ? (
                <div className="locked">No actions recorded yet.</div>
              ) : (
                <div className="overflow-x">
                <table className="styled-table">
                  <thead>
                    <tr>
                      <th>TIME</th>
                      <th>ROLE</th>
                      <th>ACTION</th>
                      <th>HASH</th>
                    </tr>
                  </thead>
                  <tbody>
                    {auditLog.map((a, i) => (
                      <tr key={i}>
                        <td className="small" style={{whiteSpace: 'nowrap'}}>{a.t.replace('T', ' ').substring(0, 16)}</td>
                        <td><b>{a.role}</b></td>
                        <td>{a.action}</td>
                        <td style={{fontFamily: 'var(--mono)', fontSize: '11px', opacity: 0.5, maxWidth: '150px', overflow: 'hidden', textOverflow: 'ellipsis'}} title={a.currentHash}>
                          {a.currentHash}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              )}
            </div>
          </div>
        </section>
        )}
      </main>

    </div>
  );
}

export default App;
