import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useSelector } from 'react-redux';
import { useLiveQuery } from 'dexie-react-hooks';
import { Check, ChevronLeft, ChevronRight } from 'lucide-react';
import { db } from '../lib/db';
import { applyPatch, diff } from '../lib/diff';
import { createState, requestSync, savePatch } from '../lib/syncEngine';
import { TAB_ID, beat, cleanExit, saveCheckpoint } from '../lib/recovery';
import { STAGES, stateBadge, timeAgo } from '../lib/format';

const COMPONENTS = ['Header', 'Hero banner', 'Feature grid', 'Pricing table', 'Testimonials', 'Image gallery', 'Contact form', 'FAQ', 'Footer'];
const clone = (x) => JSON.parse(JSON.stringify(x));

export default function Workspace() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useSelector((s) => s.auth);
  const { autosaveInterval, autoSync } = useSelector((s) => s.settings);
  const rows = useLiveQuery(() => db.states.where('userId').equals(user.userId).reverse().sortBy('updatedAt'), [user.userId]);
  const q = useLiveQuery(async () => (id ? { row: await db.states.get(id) } : null), [id]);

  // No id: jump to the most recent session (or create the first one)
  useEffect(() => {
    if (id || !rows) return;
    if (rows.length) navigate(`/workspace/${rows[0].stateId}`, { replace: true });
    else createState(user.userId).then((sid) => navigate(`/workspace/${sid}`, { replace: true }));
  }, [id, rows]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!id || !q) return <p className="muted">Loading your session...</p>;
  if (!q.row) return <div className="card empty"><h3>Session not found</h3><p className="muted">It may have been deleted on another device.</p><Link className="btn primary" to="/">Back to dashboard</Link></div>;
  return <Editor key={id} row={q.row} autosaveInterval={autosaveInterval} autoSync={autoSync} />;
}

function Editor({ row, autosaveInterval, autoSync }) {
  const [draft, setDraft] = useState(row.data);
  const draftRef = useRef(row.data);      // what the user currently sees
  const baseRef = useRef(clone(row.data)); // what was last written to IndexedDB
  const lastRev = useRef(row.rev);
  const timer = useRef();
  const [justSaved, setJustSaved] = useState(row.updatedAt);
  const stateId = row.stateId;

  // Adopt changes that came from outside this editor (another tab, another device, a restore, a merge)
  useEffect(() => {
    if (row.rev === lastRev.current) return;
    lastRev.current = row.rev;
    // keep the user's not-yet-saved keystrokes, but apply them on top of the incoming data
    const unsaved = diff(baseRef.current, draftRef.current);
    const next = applyPatch(clone(row.data), unsaved);
    baseRef.current = clone(row.data);
    draftRef.current = next;
    setDraft(next);
  }, [row.rev]); // eslint-disable-line react-hooks/exhaustive-deps

  const persist = useCallback(async () => {
    const patch = diff(baseRef.current, draftRef.current);
    const rev = `${TAB_ID}:${Date.now()}`;
    lastRev.current = rev;
    const merged = await savePatch(stateId, patch, rev);
    if (!merged) return;
    baseRef.current = clone(merged);
    if (JSON.stringify(merged) !== JSON.stringify(draftRef.current)) { draftRef.current = clone(merged); setDraft(clone(merged)); }
    setJustSaved(new Date().toISOString());
    if (autoSync) requestSync();
  }, [stateId, autoSync]);

  const change = useCallback((fn) => {
    const next = fn(clone(draftRef.current));
    draftRef.current = next;
    setDraft(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(persist, 400); // Automatic State Capture
  }, [persist]);

  const setField = (k) => (e) => change((d) => { d.formData[k] = e.target.value; return d; });
  const focusTrack = (k) => () => { if (draftRef.current.uiState.focusField !== k) change((d) => { d.uiState.focusField = k; return d; }); };
  const goStage = (n) => change((d) => { d.workflowStage = Math.max(0, Math.min(STAGES.length - 1, n)); return d; });
  const toggleComp = (c) => change((d) => { const s = d.selectedComponents; d.selectedComponents = s.includes(c) ? s.filter((x) => x !== c) : [...s, c]; return d; });

  // Restore exact position: scroll offset and focused field
  useEffect(() => {
    requestAnimationFrame(() => {
      window.scrollTo(0, row.data.scrollPosition || 0);
      document.querySelector(`[data-field="${row.data.uiState.focusField}"]`)?.focus({ preventScroll: true });
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Remember scroll position (throttled)
  useEffect(() => {
    let t;
    const onScroll = () => { clearTimeout(t); t = setTimeout(() => { if (Math.abs(draftRef.current.scrollPosition - window.scrollY) > 40) change((d) => { d.scrollPosition = Math.round(window.scrollY); return d; }); }, 600); };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => { window.removeEventListener('scroll', onScroll); clearTimeout(t); };
  }, [change]);

  // Crash recovery: heartbeat + periodic checkpoint, flush on hide/close
  useEffect(() => {
    beat(stateId);
    const hb = setInterval(() => beat(stateId), 5000);
    const cp = setInterval(() => saveCheckpoint(stateId, draftRef.current), Math.max(3, autosaveInterval) * 1000);
    const flush = () => { clearTimeout(timer.current); persist(); saveCheckpoint(stateId, draftRef.current); };
    const onHide = () => { if (document.visibilityState === 'hidden') flush(); };
    const onExit = () => { flush(); cleanExit(); };
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onExit);
    return () => {
      clearInterval(hb); clearInterval(cp);
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onExit);
      flush(); cleanExit();
    };
  }, [stateId, autosaveInterval, persist]);

  const f = draft.formData;
  const stage = draft.workflowStage;
  const [kind, label] = stateBadge(row);

  return (
    <>
      <div className="pagehead">
        <div>
          <h1>{f.title || 'Untitled session'}</h1>
          <p className="muted">Saved on this device {timeAgo(justSaved)} · version {row.version}</p>
        </div>
        <span className={`pill ${kind}`}>{label}</span>
      </div>

      {row.conflict && (
        <div className="banner error">Another device changed the same fields you edited. Your work is safe on this device.
          <Link className="btn small" to={`/conflicts?state=${stateId}`}>Resolve conflict</Link></div>
      )}

      <ol className="stepper">
        {STAGES.map((s, i) => (
          <li key={s} className={i === stage ? 'current' : i < stage ? 'done' : ''}>
            <button onClick={() => goStage(i)}><span>{i < stage ? <Check size={14} /> : i + 1}</span>{s}</button>
          </li>
        ))}
      </ol>

      <div className="card editor">
        {stage === 0 && (
          <>
            <label className="field"><span>Session title</span><input data-field="title" value={f.title} onFocus={focusTrack('title')} onChange={setField('title')} placeholder="e.g. Spring campaign landing page" /></label>
            <div className="two">
              <label className="field"><span>Owner</span><input data-field="owner" value={f.owner} onFocus={focusTrack('owner')} onChange={setField('owner')} /></label>
              <label className="field"><span>Contact email</span><input data-field="email" type="email" value={f.email} onFocus={focusTrack('email')} onChange={setField('email')} /></label>
            </div>
            <label className="field"><span>Description</span><textarea data-field="description" rows={5} value={f.description} onFocus={focusTrack('description')} onChange={setField('description')} placeholder="Type here, then close the tab. This text is still here when you return." /></label>
          </>
        )}
        {stage === 1 && (
          <>
            <div className="two">
              <label className="field"><span>Category</span>
                <select data-field="category" value={f.category} onFocus={focusTrack('category')} onChange={setField('category')}>
                  {['website', 'mobile app', 'dashboard', 'campaign'].map((c) => <option key={c}>{c}</option>)}
                </select></label>
              <label className="field"><span>Budget (USD)</span><input data-field="budget" type="number" min="0" value={f.budget} onFocus={focusTrack('budget')} onChange={setField('budget')} /></label>
            </div>
            <fieldset className="field"><span>Priority</span>
              <div className="choices">
                {['low', 'medium', 'high'].map((p) => (
                  <label key={p} className={`choice ${f.priority === p ? 'on' : ''}`}>
                    <input type="radio" name="priority" checked={f.priority === p} onChange={() => change((d) => { d.formData.priority = p; return d; })} />{p}
                  </label>
                ))}
              </div></fieldset>
          </>
        )}
        {stage === 2 && (
          <fieldset className="field"><span>Choose the components this project needs</span>
            <div className="chips">
              {COMPONENTS.map((c) => (
                <button type="button" key={c} className={`chip ${draft.selectedComponents.includes(c) ? 'on' : ''}`} onClick={() => toggleComp(c)} aria-pressed={draft.selectedComponents.includes(c)}>
                  {draft.selectedComponents.includes(c) && <Check size={14} />}{c}
                </button>
              ))}
            </div></fieldset>
        )}
        {stage === 3 && (
          <label className="field"><span>Notes and content</span><textarea data-field="notes" rows={16} value={f.notes} onFocus={focusTrack('notes')} onChange={setField('notes')} placeholder="Write long-form content here. Every keystroke is captured locally." /></label>
        )}
        {stage === 4 && (
          <div className="review">
            <h3>{f.title || 'Untitled session'}</h3>
            <dl>
              <dt>Owner</dt><dd>{f.owner || '-'}</dd>
              <dt>Email</dt><dd>{f.email || '-'}</dd>
              <dt>Category</dt><dd>{f.category}</dd>
              <dt>Priority</dt><dd>{f.priority}</dd>
              <dt>Budget</dt><dd>{f.budget ? `$${f.budget}` : '-'}</dd>
              <dt>Components</dt><dd>{draft.selectedComponents.join(', ') || '-'}</dd>
            </dl>
            <p>{f.description}</p>
            <button className={`btn ${draft.uiState.completed ? '' : 'primary'}`} onClick={() => change((d) => { d.uiState.completed = !d.uiState.completed; return d; })}>
              {draft.uiState.completed ? 'Marked complete. Reopen' : 'Mark as complete'}
            </button>
          </div>
        )}

        <div className="row between editor-foot">
          <button className="btn" disabled={stage === 0} onClick={() => goStage(stage - 1)}><ChevronLeft size={16} />Back</button>
          <button className="btn primary" disabled={stage === STAGES.length - 1} onClick={() => goStage(stage + 1)}>Next<ChevronRight size={16} /></button>
        </div>
      </div>
    </>
  );
}
