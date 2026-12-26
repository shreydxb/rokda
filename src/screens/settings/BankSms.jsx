import { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { androidRules, CAPTURE_URL } from '../../lib/smsForwarder';
import { Avatar, Card, Chip, Drawer, EmptyState } from '../../design-system/kit';
import { ago } from '../money/inboxText';
import './SettingsTabs.css';

// Settings -> Bank SMS: the phones that send their bank messages to the Inbox
// (docs/decisions.md, "Bank messages arrive by themselves").

const COLUMNS = 'id, member_id, name, created_at, last_message_at, kept, left_out';
// How often an open drawer looks for the phone's first message.
const CHECK_MS = 4000;
// A phone that sent something, then nothing for this long, may have stopped.
const QUIET_DAYS = 7;
const KINDS = [
  { id: 'android', label: 'Android' },
  { id: 'iphone', label: 'iPhone' },
];

const quiet = (phone) => phone.last_message_at && Date.now() - Date.parse(phone.last_message_at) > QUIET_DAYS * 86400000;
const phoneLine = (phone) => (phone.last_message_at ? `Last message ${ago(phone.last_message_at)} · ${phone.kept} to the Inbox, ${phone.left_out} left out` : 'Nothing received yet');

export default function BankSms({ household, members = [], me, loading }) {
  const [phones, setPhones] = useState(null);
  const [error, setError] = useState('');
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState(null); // the phone asked about
  const [busy, setBusy] = useState(false);
  const householdId = household?.id;

  const load = useCallback(async () => {
    const { data, error: readError } = await supabase.from('capture_phones').select(COLUMNS).eq('household_id', householdId).order('created_at');
    if (readError) setError(readError.message);
    else {
      setError('');
      setPhones(data ?? []);
    }
  }, [householdId]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- set once the read answers
    if (householdId) load();
  }, [householdId, load]);

  async function remove(phone) {
    setBusy(true);
    const { error: removeError } = await supabase.rpc('remove_capture_phone', { p_phone_id: phone.id });
    setBusy(false);
    setRemoving(null);
    if (removeError) setError(removeError.message);
    else await load();
  }

  if (loading || (phones === null && !error)) return <div className="ov-skel" aria-busy="true" />;

  const mine = (memberId) => me?.role === 'owner' || memberId === me?.id;
  const addable = members.filter((m) => mine(m.id));

  return (
    <div className="st-grid st-grid-7-5">
      <div className="st-stack">
        <Card
          title="Phones"
          flush
          right={
            phones && addable.length > 0 && (
              <button type="button" className="ds-btn ds-btn-sm" onClick={() => setAdding(true)}>
                + Phone
              </button>
            )
          }
        >
          {phones?.length === 0 && <EmptyState title="No phones yet" body="Add one, and its bank messages wait in the Inbox by themselves." />}
          <div className="st-rows">
            {(phones ?? []).map((phone) => {
              const at = members.findIndex((m) => m.id === phone.member_id);
              const owner = members[at]?.display_name ?? 'Someone';
              return (
                <div key={phone.id} className="st-row">
                  <Avatar name={owner} initial={owner.slice(0, 1).toUpperCase()} tone={at === 0 ? 'a' : 'b'} />
                  <div className="st-row-main">
                    <div className="st-row-title">{phone.name}</div>
                    <div className="st-row-sub">{removing === phone.id ? 'Remove it? It can no longer send. What it sent stays.' : phoneLine(phone)}</div>
                  </div>
                  {removing === phone.id ? (
                    <>
                      <button type="button" className="ds-btn ds-btn-sm" autoFocus onClick={() => setRemoving(null)}>
                        Keep it
                      </button>
                      <button type="button" className="ds-btn ds-btn-sm" disabled={busy} onClick={() => remove(phone)}>
                        Remove
                      </button>
                    </>
                  ) : (
                    <>
                      {!phone.last_message_at ? <Chip tone="warn">Waiting</Chip> : quiet(phone) ? <Chip tone="warn">Quiet</Chip> : <Chip tone="pos">Working</Chip>}
                      {mine(phone.member_id) && (
                        <button type="button" className="ds-btn ds-btn-sm" aria-label={`Remove ${phone.name}`} onClick={() => setRemoving(phone.id)}>
                          Remove
                        </button>
                      )}
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
        {error && (
          <p className="ds-warn-ink st-note" role="alert">
            {error}{' '}
            {phones === null && (
              <button type="button" className="st-link-btn" onClick={load}>
                Try again
              </button>
            )}
          </p>
        )}
      </div>

      <Card title="What happens to a message" flush>
        <div className="st-rows">
          <div className="st-row">
            <div className="st-row-main">
              <div className="st-row-title">Waits in the Inbox</div>
              <div className="st-row-sub">Card purchases, withdrawals, money in and refunds. Nothing is recorded until you approve it.</div>
            </div>
          </div>
          <div className="st-row">
            <div className="st-row-main">
              <div className="st-row-title">Counted, never saved</div>
              <div className="st-row-sub">One-time codes, declined payments, statements, card bill payments and anything else.</div>
            </div>
          </div>
        </div>
      </Card>

      {adding && (
        <AddPhone
          members={addable}
          me={me}
          onClose={() => {
            setAdding(false);
            load();
          }}
        />
      )}
    </div>
  );
}

function AddPhone({ members, me, onClose }) {
  const [memberId, setMemberId] = useState(members.some((m) => m.id === me?.id) ? me.id : members[0].id);
  const [kind, setKind] = useState('android');
  const [phone, setPhone] = useState(null); // { id, key }, once made
  const [connected, setConnected] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const member = members.find((m) => m.id === memberId);

  async function make() {
    setSaving(true);
    setError('');
    const { data, error: addError } = await supabase.rpc('add_capture_phone', { p_member_id: memberId, p_name: `${member.display_name}'s ${KINDS.find((k) => k.id === kind).label}` });
    setSaving(false);
    if (addError || !data?.key) setError(addError?.message ?? 'No key came back. Try again.');
    else setPhone(data);
  }

  useEffect(() => {
    if (!phone || connected) return undefined;
    let cancelled = false;
    const timer = setInterval(async () => {
      const { data } = await supabase.from('capture_phones').select('last_message_at').eq('id', phone.id).maybeSingle();
      if (!cancelled && data?.last_message_at) setConnected(true);
    }, CHECK_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [phone, connected]);

  const footer = (
    <div className="st-dfoot">
      <div className="te-actions st-dfoot-row">
        <div className="te-actions-right">
          <button type="button" className="ds-btn" onClick={onClose}>
            {phone ? 'Done' : 'Cancel'}
          </button>
          {!phone && (
            <button type="button" className="ds-btn ds-btn-primary" disabled={saving} onClick={make}>
              {saving ? 'Adding…' : 'Add this phone'}
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <Drawer kicker="Bank SMS" title={phone ? `Set up ${member.display_name}'s phone` : 'Add a phone'} onClose={onClose} onEscape={onClose} footer={footer}>
      <div className="st-fields">
        {!phone ? (
          <>
            <p className="ds-muted st-note">Open this page on the phone itself, so nothing has to be typed.</p>
            <label className="st-field">
              <span className="st-label">Whose phone</span>
              <select className="ds-select st-input" value={memberId} onChange={(e) => setMemberId(e.target.value)}>
                {members.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.display_name}
                  </option>
                ))}
              </select>
            </label>
            <label className="st-field">
              <span className="st-label">Which kind</span>
              <select className="ds-select st-input" value={kind} onChange={(e) => setKind(e.target.value)}>
                {KINDS.map((k) => (
                  <option key={k.id} value={k.id}>
                    {k.label}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : (
          <>
            <p className="st-note" role="status">
              {connected ? <Chip tone="pos">Connected</Chip> : <Chip tone="warn">Waiting for its first message</Chip>}
            </p>
            {kind === 'android' ? <AndroidSteps phoneKey={phone.key} /> : <IphoneSteps phoneKey={phone.key} />}
            <p className="ds-muted st-note">The key is shown only now. If it is lost, remove the phone and add it again.</p>
          </>
        )}
        {error && (
          <p className="ds-warn-ink st-note" role="alert">
            {error}
          </p>
        )}
      </div>
    </Drawer>
  );
}

function AndroidSteps({ phoneKey }) {
  return (
    <ol className="st-steps">
      <li>
        Install{' '}
        <a href="https://f-droid.org/packages/tech.bogomolov.incomingsmsgateway/" target="_blank" rel="noopener noreferrer">
          SMS to URL Forwarder
        </a>{' '}
        from F-Droid, open it and allow SMS.
        <span className="ds-muted">It is free and open source. Google warns about any app that reads SMS and isn’t in its store. If SMS can’t be allowed: Settings → Apps → Sms Forwarder → ⋮ → Allow restricted settings.</span>
      </li>
      <li>
        <a className="ds-btn ds-btn-sm" download="rokda-sms.json" href={`data:application/json;charset=utf-8,${encodeURIComponent(androidRules(phoneKey))}`}>
          Download the settings file
        </a>
      </li>
      <li>
        In the app: ⋮ → Settings → Import, and choose rokda-sms.json.
        <span className="ds-muted">Then delete the file: it holds this phone’s key.</span>
      </li>
      <li>In the phone’s Settings → Apps → Sms Forwarder → Battery, choose Unrestricted.</li>
      <li>Back in the app: Edit on the rule, then Test. This page then says Connected.</li>
    </ol>
  );
}

function IphoneSteps({ phoneKey }) {
  return (
    <ol className="st-steps">
      <li>Open Shortcuts → Automation → + → Message.</li>
      <li>
        In Message Contains type AED, leave Sender empty, choose Run Immediately, then Next.
        <span className="ds-muted">For a bank that writes INR, make a second one the same way.</span>
      </li>
      <li>
        Choose New Blank Automation, add Get Contents of URL, and paste this as the URL:
        <CopyRow what="address" value={CAPTURE_URL} />
      </li>
      <li>
        Open the action’s options. Set Method to POST, then add a Header named:
        <CopyRow what="header name" value="X-Rokda-Key" />
        with this as its value:
        <CopyRow what="key" value={phoneKey} />
      </li>
      <li>Leave Request Body as JSON, and add a Text field: the key is text, the value is Shortcut Input.</li>
      <li>Tap Done. From another phone, text this one “AED test”. This page then says Connected.</li>
    </ol>
  );
}

function CopyRow({ what, value }) {
  const [copied, setCopied] = useState(null); // null, 'yes' or 'no'
  return (
    <>
      <span className="st-code">
        <span className="st-code-box">{value}</span>
        <button
          type="button"
          className="ds-btn ds-btn-sm"
          aria-label={`Copy the ${what}`}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setCopied('yes');
            } catch {
              setCopied('no');
            }
          }}
        >
          {copied === 'yes' ? 'Copied' : 'Copy'}
        </button>
      </span>
      {copied === 'no' && <span className="ds-warn-ink">Couldn’t copy. Select it instead.</span>}
    </>
  );
}
