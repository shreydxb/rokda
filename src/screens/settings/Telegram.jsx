import { useEffect, useState } from 'react';
import { Link as RouterLink, useSearchParams } from 'react-router-dom';
import { supabase } from '../../lib/supabaseClient';
import { callSummary, usdText } from '../../lib/aiCalls';
import { readAllPages } from '../../lib/pagedRead';
import { shortDate } from '../../lib/dividends';
import { TRANSCRIPT_DAYS, TRANSCRIPT_PAGE, transcriptDays } from '../../lib/telegramTranscript';
import { Avatar, Card, Chip, Drawer, Fold, InfoButton, Switch } from '../../design-system/kit';
import './SettingsTabs.css';

// Settings -> Telegram, like the prototype (the revamp, phase 7; review
// S-telegram and T19): what the bot sends, as two cards of switches, who is
// linked, and a drawer that links a member with a link, a QR code and the
// code itself. The switches are the household's (design note, decision 1).

const DEFAULTS = {
  recurring_enabled: true,
  credit_card_enabled: true,
  cash_cover_enabled: true,
  brief_enabled: true,
  unusual_spend_enabled: true,
  balance_checkin_enabled: true,
  statement_enabled: true,
  dividends_enabled: true,
  autopay_enabled: true,
};

const MORNING = [
  { key: 'recurring_enabled', label: 'Missed bills', note: "When a bill's date passes with nothing recorded" },
  { key: 'credit_card_enabled', label: 'Card due dates', note: 'A day or two before, and again if still owing' },
  { key: 'cash_cover_enabled', label: 'Cash cover', note: "Once a week, if cash can't cover the next 7 days" },
  { key: 'unusual_spend_enabled', label: 'Unusual spending', note: 'Once, when a category runs well past its usual' },
  { key: 'brief_enabled', label: 'Weekly and month-end brief', note: 'Every Monday, and when a month ends' },
];
// Autopay bills are asked about, with Paid, Not yet and Other amount, so they
// are a question with their own switch, not Missed bills' (the review of the
// whole revamp).
const QUESTIONS = [
  { key: 'autopay_enabled', label: 'Autopay bills', note: 'On the due date, and each morning until answered' },
  { key: 'statement_enabled', label: 'Card statements', note: 'When one closes, and 3 days before it is due' },
  { key: 'dividends_enabled', label: 'Dividends', note: 'When dividends are paid into a broker fund' },
  { key: 'balance_checkin_enabled', label: 'Month-end balances', note: 'On the 1st, with the monthly brief' },
];
const SIGNALS = [...MORNING, ...QUESTIONS];

const STATS_WINDOW_DAYS = 30;

// The bot's username, for a link that opens it with the code filled in. A
// build setting, so the public repository names no household's bot; without
// it the drawer gives the code alone.
const botName = () => String(import.meta.env.VITE_TELEGRAM_BOT ?? '').trim().replace(/^@/, '');

export default function Telegram({ household, members = [], me, loading }) {
  const [prefs, setPrefs] = useState(DEFAULTS);
  const [prefsLoading, setPrefsLoading] = useState(true);
  const [saving, setSaving] = useState(null); // the key being saved, or null
  const [error, setError] = useState('');
  const [params, setParams] = useSearchParams();

  useEffect(() => {
    if (!household?.id) return undefined;
    let cancelled = false;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- kicks off an async fetch; loading flag is the point
    setPrefsLoading(true);
    supabase
      .from('telegram_notification_prefs')
      // Read every signal the screen shows. A hand-written list left out
      // statement_enabled, so "Card statements" read Off while the bot,
      // reading the column, treated it as on.
      .select(SIGNALS.map((sig) => sig.key).join(', '))
      .eq('household_id', household.id)
      .maybeSingle()
      .then(({ data, error: fetchError }) => {
        if (cancelled) return;
        if (fetchError) setError(fetchError.message);
        // No row yet means every signal is on, as the bot reads it.
        else setPrefs(data ?? DEFAULTS);
        setPrefsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [household?.id]);

  // Each switch saves only its own column, and a failure puts back only that
  // switch. Sending the whole row let two switches flipped together undo each
  // other, whichever save landed last (outside review, E-08).
  async function toggle(key) {
    const value = !prefs[key];
    setPrefs((p) => ({ ...p, [key]: value }));
    setSaving(key);
    setError('');
    const { error: saveError } = await supabase.from('telegram_notification_prefs').upsert({ household_id: household.id, [key]: value }, { onConflict: 'household_id' });
    setSaving(null);
    if (saveError) {
      setPrefs((p) => ({ ...p, [key]: !value }));
      setError(saveError.message);
    }
  }

  if (loading || prefsLoading) return <div className="ov-skel" aria-busy="true" />;

  const iAmOwner = me?.role === 'owner';
  const canLink = (m) => iAmOwner || m.id === me?.id;
  const linking = members.find((m) => m.id === params.get('link')) ?? null;
  const setLink = (id) =>
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (id) p.set('link', id);
        else p.delete('link');
        return p;
      },
      { replace: true },
    );

  const row = (s) => (
    <div key={s.key} className="st-row">
      <div className="st-row-main">
        <div className="st-row-title">{s.label}</div>
        <div className="st-row-sub">{s.note}</div>
      </div>
      <Switch label={s.label} checked={Boolean(prefs[s.key])} onChange={() => toggle(s.key)} disabled={saving === s.key} />
    </div>
  );

  return (
    <div className="st-grid st-grid-7-5">
      <div className="st-stack">
        <Card title="Morning message" info={<InfoButton about="Morning message">Everything that needs no answer arrives together, once, in the morning.</InfoButton>} flush>
          <div className="st-rows">
            {MORNING.map(row)}
            <div className="st-row">
              <div className="st-row-main">
                <div className="st-row-title">Budget alerts</div>
                <div className="st-row-sub">Set per category, at 80%, 90% and over</div>
              </div>
              <RouterLink className="st-link" to="/money?tab=budget">
                Budget →
              </RouterLink>
            </div>
          </div>
        </Card>
        <Card title="Questions that need an answer" info={<InfoButton about="Questions that need an answer">Each arrives as its own message, after the morning message, and waits for an answer.</InfoButton>} flush>
          <div className="st-rows">{QUESTIONS.map(row)}</div>
        </Card>
        {error && (
          <p className="ds-warn-ink st-note" role="alert">
            {error}
          </p>
        )}
      </div>

      <div className="st-stack">
        <Card title="Linked accounts" flush>
          <div className="st-rows">
            {members.map((m, at) => (
              <div key={m.id} className="st-row">
                <Avatar name={m.display_name} initial={m.display_name.slice(0, 1).toUpperCase()} tone={at === 0 ? 'a' : 'b'} />
                <div className="st-row-main">
                  <div className="st-row-title">{m.display_name}</div>
                </div>
                {m.telegram_user_id ? <Chip tone="pos">Linked</Chip> : <Chip tone="warn">Not linked</Chip>}
                {canLink(m) && (
                  <button type="button" className="ds-btn ds-btn-sm" aria-label={`${m.telegram_user_id ? 'Link again' : 'Link'} ${m.display_name}`} onClick={() => setLink(m.id)}>
                    {m.telegram_user_id ? 'Link again' : 'Link'}
                  </button>
                )}
              </div>
            ))}
          </div>
        </Card>
        <section className="ds-card st-diag">
          <Fold label="Diagnostics · last 30 days">
            <Diagnostics household={household} />
          </Fold>
        </section>
        <section className="ds-card st-diag">
          <Fold label={`Messages · last ${TRANSCRIPT_DAYS} days`}>
            <Messages household={household} members={members} />
          </Fold>
        </section>
      </div>

      {linking && <LinkDrawer key={linking.id} member={linking} allowed={canLink(linking)} onClose={() => setLink(null)} />}
    </div>
  );
}

// Links a member's Telegram (review T19): Open Telegram starts the bot with
// the code filled in, the QR code is the same link for a phone, and the code
// is the fallback. The code is a 122-bit token (QA #8), made when the drawer
// opens, and works once, for 15 minutes.
function LinkDrawer({ member, allowed, onClose }) {
  const [code, setCode] = useState(null);
  const [error, setError] = useState('');
  // A member already linked gets a code only when asked: a live code moves
  // the link to whichever Telegram sends it, and the old editor made none
  // for them (the fresh review of 7a).
  const [attempt, setAttempt] = useState(member.telegram_user_id ? 0 : 1);
  const [copied, setCopied] = useState(null); // null, 'yes' or 'no'
  const bot = botName();

  useEffect(() => {
    if (!allowed || attempt === 0) return undefined;
    let cancelled = false;
    supabase.rpc('generate_telegram_link_code', { p_member_id: member.id }).then(({ data, error: rpcError }) => {
      if (cancelled) return;
      if (rpcError) setError(rpcError.message);
      // A code that never came would leave the drawer waiting for good.
      else if (!data) setError('No code came back. Try again.');
      else {
        setError('');
        setCode(data);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [allowed, member.id, attempt]);

  const link = code && bot ? `https://t.me/${bot}?start=${code}` : null;
  const footer = (
    <div className="st-dfoot">
      <div className="te-actions st-dfoot-row">
        <div className="te-actions-right">
          <button type="button" className="ds-btn" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <Drawer kicker="Telegram" title={`Link ${member.display_name}`} onClose={onClose} onEscape={onClose} footer={footer}>
      <div className="st-linkbody">
        {!allowed ? (
          <p className="ds-muted">Only an owner can link another member.</p>
        ) : attempt === 0 ? (
          <>
            <p className="ds-muted st-note">Linked. A new code moves the link to whichever Telegram sends it.</p>
            <button type="button" className="ds-btn" onClick={() => setAttempt(1)}>
              Make a new code
            </button>
          </>
        ) : error ? (
          <>
            <p className="ds-warn-ink st-note" role="alert">
              {error}
            </p>
            <button type="button" className="ds-btn" onClick={() => setAttempt((n) => n + 1)}>
              Try again
            </button>
          </>
        ) : !code ? (
          <div className="ov-skel" aria-busy="true" />
        ) : (
          <>
            {link && (
              <>
                <a className="ds-btn ds-btn-primary" href={link} target="_blank" rel="noopener noreferrer">
                  Open Telegram
                </a>
                <p className="ds-muted st-note">or scan with the phone that has Telegram</p>
                <QrCode text={link} />
                <p className="ds-muted st-note">or send this code to the bot</p>
              </>
            )}
            {!link && <p className="ds-muted st-note">Send this code to the bot.</p>}
            <div className="st-code">
              <span className="st-code-box">{code}</span>
              {/* "Copied" only once the clipboard took it (the fresh review
                  of 7a). */}
              <button
                type="button"
                className="ds-btn ds-btn-sm"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(code);
                    setCopied('yes');
                  } catch {
                    setCopied('no');
                  }
                }}
              >
                {copied === 'yes' ? 'Copied' : 'Copy'}
              </button>
            </div>
            {copied === 'no' && <p className="ds-warn-ink st-note">Couldn't copy. Select the code instead.</p>}
            <p className="ds-muted st-note">Works once, for 15 minutes.</p>
          </>
        )}
      </div>
    </Drawer>
  );
}

// The QR code, drawn as squares from uqr's grid. The library is loaded only
// when a code is to be drawn.
function QrCode({ text }) {
  const [grid, setGrid] = useState(null);
  useEffect(() => {
    let cancelled = false;
    import('uqr').then(({ encode }) => {
      if (!cancelled) setGrid(encode(text, { border: 1 }).data);
    });
    return () => {
      cancelled = true;
    };
  }, [text]);
  if (!grid) return <div className="st-qr" aria-busy="true" />;
  const size = grid.length;
  let path = '';
  grid.forEach((line, y) =>
    line.forEach((on, x) => {
      if (on) path += `M${x} ${y}h1v1h-1z`;
    }),
  );
  return (
    <svg className="st-qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label="QR code to open Telegram" shapeRendering="crispEdges">
      <rect width={size} height={size} fill="#fff" />
      <path d={path} fill="#000" />
    </svg>
  );
}

// The bot's own record of its calls to its AI (SHR-288): how many, how
// many ended without error, and what they cost as the AI service reported it
// (lib/aiCalls.js), by day. A call is not a message: a question
// takes two and a retry one more, and /brief or a link code takes none (the
// fresh review of 7a). Never what was said, which isn't stored (see the
// telegram_call_log migration).
function Diagnostics({ household }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!household?.id) return undefined;
    let cancelled = false;
    const since = new Date();
    since.setDate(since.getDate() - STATS_WINDOW_DAYS);
    // Every call, a page at a time: one request stopped at 1,000 and said
    // nothing (the review of the whole revamp).
    readAllPages(() =>
      supabase
        .from('telegram_call_log')
        .select('occurred_at, success, cost')
        .eq('household_id', household.id)
        .gte('occurred_at', since.toISOString())
        .order('id'),
    ).then(({ data, error: fetchError }) => {
        if (cancelled) return;
        if (fetchError) setError(fetchError.message);
        else setRows(data ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [household?.id]);

  if (error) {
    return (
      <p className="ds-warn-ink st-note" role="alert">
        {error}
      </p>
    );
  }
  if (rows === null) return <div className="ov-skel" aria-busy="true" />;
  if (rows.length === 0) return <p className="ds-muted st-note">No calls in the last 30 days.</p>;

  const summary = callSummary(rows);

  return (
    <div className="st-diag-body">
      <div className="st-diag-kpis">
        <div>
          <div className="st-diag-label">AI calls</div>
          <div className="st-diag-fig">{summary.calls}</div>
        </div>
        <div>
          <div className="st-diag-label">Without error</div>
          <div className="st-diag-fig">{`${Math.round(summary.withoutError * 100)}%`}</div>
        </div>
        <div>
          <div className="st-diag-label">Cost</div>
          <div className="st-diag-fig">{summary.costUnknown === summary.calls ? 'Not reported' : usdText(summary.cost)}</div>
        </div>
      </div>
      {summary.costUnknown > 0 && summary.costUnknown < summary.calls && (
        <p className="ds-muted st-note st-diag-note">
          {/* A call turned away or failed reports no cost, and calls made before
              costs were kept have none; neither is counted as free. */}
          {`${summary.costUnknown} ${summary.costUnknown === 1 ? 'call' : 'calls'} reported no cost, so the cost may be a little more.`}
        </p>
      )}
      <table className="ds-table st-diag-table">
        <thead>
          <tr>
            <th scope="col">Day</th>
            <th scope="col" className="ds-num">
              Calls
            </th>
            <th scope="col" className="ds-num">
              Cost
            </th>
          </tr>
        </thead>
        <tbody>
          {summary.days.map((d) => (
            <tr key={d.day}>
              <td className="ds-muted st-mono">{shortDate(d.day)}</td>
              <td className="ds-num">{d.calls}</td>
              <td className="ds-num">{d.costUnknown === d.calls ? <span className="ds-muted">Not reported</span> : usdText(d.cost)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// A page of the transcript, newest first, older than beforeId when given.
function transcriptPage(householdId, beforeId) {
  const since = new Date();
  since.setDate(since.getDate() - TRANSCRIPT_DAYS);
  let query = supabase
    .from('telegram_events')
    .select('id, member_id, direction, kind, body, created_at')
    .eq('household_id', householdId)
    .gte('created_at', since.toISOString());
  if (beforeId) query = query.lt('id', beforeId);
  return query.order('id', { ascending: false }).limit(TRANSCRIPT_PAGE);
}

// What was said to the bot and what it said back, both members' chats
// together, newest first (lib/telegramTranscript.js). The bot records it as it
// goes and keeps 90 days; a link code is never recorded. A page of 100 at a
// time, and Show older for the next.
function Messages({ household, members }) {
  const [rows, setRows] = useState(null);
  const [more, setMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!household?.id) return undefined;
    let cancelled = false;
    transcriptPage(household.id).then(({ data, error: fetchError }) => {
      if (cancelled) return;
      if (fetchError) setError(fetchError.message);
      else {
        setRows(data ?? []);
        setMore((data ?? []).length === TRANSCRIPT_PAGE);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [household?.id]);

  async function showOlder() {
    setLoadingMore(true);
    const { data, error: fetchError } = await transcriptPage(household.id, rows.at(-1).id);
    setLoadingMore(false);
    if (fetchError) setError(fetchError.message);
    else {
      setRows((r) => [...r, ...(data ?? [])]);
      setMore((data ?? []).length === TRANSCRIPT_PAGE);
    }
  }

  if (error) {
    return (
      <p className="ds-warn-ink st-note" role="alert">
        {error}
      </p>
    );
  }
  if (rows === null) return <div className="ov-skel" aria-busy="true" />;
  if (rows.length === 0) return <p className="ds-muted st-note">Nothing in the last {TRANSCRIPT_DAYS} days.</p>;

  return (
    <div className="st-diag-body">
      {transcriptDays(rows, members).map((d) => (
        <section key={d.day} className="st-tx-day" aria-label={d.label}>
          <h3 className="st-tx-dayname">{d.label}</h3>
          <ul className="st-tx-list">
            {d.events.map((e) => (
              <TranscriptEvent key={e.id} event={e} />
            ))}
          </ul>
        </section>
      ))}
      {more && (
        <button type="button" className="ds-btn ds-btn-sm" onClick={showOlder} disabled={loadingMore}>
          {loadingMore ? 'Loading…' : 'Show older'}
        </button>
      )}
    </div>
  );
}

// One message: when, who (the sender, or the bot and whom it answered), what
// kind when it wasn't plain text, and the text, folded to its first lines
// when long.
function TranscriptEvent({ event }) {
  const [open, setOpen] = useState(false);
  return (
    <li className={`st-tx-event st-tx-${event.direction}`}>
      <div className="st-tx-head">
        <span className="ds-muted st-mono">{event.time}</span>
        <span className="st-tx-who">{event.who}</span>
        {event.tag && <span className="ds-muted">{event.tag}</span>}
      </div>
      {event.body && <div className={`st-tx-body${event.long && !open ? ' st-tx-folded' : ''}`}>{event.body}</div>}
      {event.long && (
        <button type="button" className="st-tx-more" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
          {open ? 'Show less' : 'Show all'}
        </button>
      )}
    </li>
  );
}
