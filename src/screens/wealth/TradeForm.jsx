import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { supabase } from '../../lib/supabaseClient';
import { formatMoney } from '../../lib/money';
import { householdToday } from '../../lib/day';
import { shortDate } from '../../lib/dividends';
import { TRADE_KIND_LABELS, answeredTradedAt, askedConfirmation, formatUnits, movedTradedAt, refusalMessage, tradeArgs, tradeRow, warningLines } from '../../lib/trades';

const KINDS = ['buy', 'sell', 'split'];
const money2 = (n) => formatMoney(n, { decimals: 2 });

// The Broker funds a trade on this holding can go through: open ones in its
// currency, its own fund first, so the usual choice is the one already made.
function fundsFor(accounts, holding) {
  return (accounts ?? [])
    .filter((a) => a.type === 'broker_funds' && a.currency === holding.currency && !a.archived_at)
    .sort((a, b) => (a.id === holding.funds_account_id ? -1 : b.id === holding.funds_account_id ? 1 : a.name.localeCompare(b.name)));
}

function initialForm(holding, trade, funds) {
  if (trade) {
    // A zero brokerage or tax reads as blank, as it was typed.
    const text = (v) => (Number(v) > 0 ? String(Number(v)) : '');
    return {
      kind: trade.kind,
      trade_date: trade.trade_date,
      units: String(Number(trade.units)),
      price: trade.price == null ? '' : String(Number(trade.price)),
      fees: text(trade.fees),
      // A sale's tax reads blank only while it is still to confirm. Once it
      // was confirmed, a 0 is a figure (a loss-making Indian sale withholds
      // none), and a blank would mark the sale as awaiting its tax again.
      tax_withheld: trade.kind === 'sell' && !trade.tax_to_confirm ? String(Number(trade.tax_withheld ?? 0)) : text(trade.tax_withheld),
      funds_account_id: trade.funds_account_id ?? funds[0]?.id ?? '',
    };
  }
  return { kind: 'buy', trade_date: householdToday(), units: '', price: '', fees: '', tax_withheld: '', funds_account_id: funds[0]?.id ?? '' };
}

// Records a trade on a holding, or fixes one (SHR-371). Nothing here works
// out what a trade does: "Check" asks the database (preview_trade), shows its
// answer, and "Save trade" saves exactly the trade that was checked, on the
// version of the holding it was checked against. Any change to a field
// clears the check, so what is saved is always what was last shown.
export default function TradeForm({ holding, trade = null, trades = [], accounts = [], onCancel, onSaved, onUnsure }) {
  const uid = useId();
  const funds = useMemo(() => fundsFor(accounts, holding), [accounts, holding]);
  const [form, setForm] = useState(() => initialForm(holding, trade, funds));
  const [errors, setErrors] = useState({});
  const [checked, setChecked] = useState(null);
  // The confirmation the member is asked about, when the fund was confirmed on
  // the trade's day, and whether that balance already holds the trade: saving
  // waits for the answer, as a dividend's does (SHR-471).
  const [asked, setAsked] = useState(null);
  const [answer, setAnswer] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  // A new trade is named once, when the form opens, and keeps the name through
  // every check: a save sent again after its answer was lost then finds the
  // first instead of booking it twice (SHR-418). Once the database says it
  // was saved, or a save got no answer, going back reloads the screen so the
  // list shows what is there: a fresh form would have a new name, and could
  // record the same trade again.
  const [newTradeId] = useState(() => (trade ? null : crypto.randomUUID()));
  const [alreadySaved, setAlreadySaved] = useState(false);
  const [unsure, setUnsure] = useState(false);
  // Opening the form moves focus into it: the button that opened it is gone.
  // Recording starts at the kind of trade; a fix at its first editable field.
  const rootRef = useRef(null);
  useEffect(() => {
    const first = trade
      ? rootRef.current?.querySelector('input:not([readonly]), select')
      : rootRef.current?.querySelector('button[aria-pressed="true"]');
    first?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on opening
  }, []);

  const currency = holding.currency;
  const kind = form.kind;
  const priced = kind !== 'split';
  const moneyMoves = kind === 'buy' || kind === 'sell';
  const noFund = moneyMoves && funds.length === 0;
  const refusalContext = { holdingName: holding.name, currency, trades, formDate: form.trade_date };
  // A fix keeps the trade's time of day; moved to another day, the time moves
  // with it, so the trade is placed against a fund's confirmation by the day
  // it now has (SHR-418).
  const tradedAt = trade ? movedTradedAt(trade.traded_at ?? null, trade.trade_date, form.trade_date) : null;

  // Counts the form's changes and checks: a check that comes back after the
  // figures changed is about figures no longer on screen, so it is dropped.
  // It used to turn Save on for them (outside review, E-01).
  const checkSeqRef = useRef(0);

  function set(key, value) {
    checkSeqRef.current += 1;
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => ({ ...e, [key]: undefined }));
    setChecked(null);
    setAsked(null);
    setAnswer(null);
    // The trade is saved already: the form says so whatever is typed.
    if (!alreadySaved) setMessage('');
  }

  // `given` is the member's answer about the balance, once asked; `note` says
  // why it is asked again.
  async function handleCheck(given = null, note = '') {
    if (busy || noFund || alreadySaved) return;
    const { errors: found, args } = tradeArgs(form, holding);
    setErrors(found);
    setMessage('');
    setChecked(null);
    if (!args) return;
    // eslint-disable-next-line no-unused-vars -- the preview takes no tax-to-confirm flag; the save does
    const { p_tax_to_confirm, ...previewArgs } = args;
    const placedAt = given === null ? tradedAt : answeredTradedAt(given, asked, args.p_trade_date, tradedAt);
    setBusy(true);
    const mine = (checkSeqRef.current += 1);
    const { data, error } = await supabase.rpc('preview_trade', {
      p_holding_id: holding.id,
      ...previewArgs,
      p_traded_at: placedAt,
      p_replace_trade_id: trade?.id ?? null,
      ...(newTradeId ? { p_new_trade_id: newTradeId } : {}),
    });
    setBusy(false);
    if (mine !== checkSeqRef.current) return;
    if (error) {
      setMessage(`Couldn't check this trade: ${error.message}. ${unsure ? 'Your save may still have gone through.' : 'Nothing was saved.'}`);
      return;
    }
    if (!data?.ok) {
      if (data?.error === 'already_recorded') setAlreadySaved(true);
      setMessage(refusalMessage(data, refusalContext));
      return;
    }
    if (given === null) {
      const confirmation = askedConfirmation(data, args, trade);
      setAsked(confirmation);
      setAnswer(null);
      if (confirmation && note) setMessage(note);
    } else if ((data.confirmations?.[data.funds_account_id] ?? null) !== asked) {
      // Confirmed again since the question: ask it afresh, about the
      // confirmation as it now is.
      await handleCheck(null, 'The fund\'s balance was confirmed again since you were asked. Answer again for that confirmation.');
      return;
    }
    setChecked({ args, effect: data, tradedAt: placedAt });
  }

  function choose(included) {
    setAnswer(included);
    handleCheck(included);
  }

  async function handleSave() {
    if (!checked || busy || (asked !== null && answer === null)) return;
    const { args, effect, tradedAt: placedAt } = checked;
    // Stays busy after a save that worked, until the screen has reloaded and
    // closed the form: pressed again meanwhile, it would be refused as stale
    // with a message that reads as if nothing was saved.
    setBusy(true);
    // A fix keeps what the form does not show: the trade's time of day and
    // its note. Its kind never changes (the database refuses that). Both
    // saves are refused if a fund the check read was confirmed since, which
    // can change whether the trade moves it.
    const { data, error } = trade
      ? await supabase.rpc('fix_trade', {
          p_trade_id: trade.id,
          p_trade_date: args.p_trade_date,
          p_units: args.p_units,
          p_price: args.p_price,
          p_fees: args.p_fees,
          p_tax_withheld: args.p_tax_withheld,
          p_traded_at: placedAt,
          p_funds_account_id: args.p_funds_account_id,
          p_tax_to_confirm: args.p_tax_to_confirm,
          p_note: trade.note ?? null,
          p_expected_version: effect.trades_version,
          p_expected_confirmations: effect.confirmations ?? {},
        })
      : await supabase.rpc('record_trade', {
          p_holding_id: holding.id,
          p_kind: args.p_kind,
          p_trade_date: args.p_trade_date,
          p_units: args.p_units,
          p_price: args.p_price,
          p_fees: args.p_fees,
          p_tax_withheld: args.p_tax_withheld,
          p_traded_at: placedAt,
          p_funds_account_id: args.p_funds_account_id,
          p_expected_version: effect.trades_version,
          p_expected_confirmations: effect.confirmations ?? {},
          p_tax_to_confirm: args.p_tax_to_confirm,
          p_new_trade_id: newTradeId,
        });
    if (error) {
      // No answer is not "nothing saved": the save may have gone through and
      // only its answer been lost. Checking again finds out.
      setBusy(false);
      setChecked(null);
      setAsked(null);
      setAnswer(null);
      setUnsure(true);
      onUnsure?.();
      setMessage(trade
        ? `Couldn't tell whether this fix was saved (${error.message}). Check it again before saving: saving the same figures twice changes nothing more.`
        : `Couldn't tell whether this trade was saved (${error.message}). Check it again before saving: if it was saved, the check says so.`);
      return;
    }
    if (!data?.ok) {
      setBusy(false);
      // Stale included: the form keeps what was typed, and checking again
      // reads the holding afresh in the database, so the next save is on the
      // version it now has. Reloading here would reopen the editor and lose
      // the form.
      setChecked(null);
      setAsked(null);
      setAnswer(null);
      // Sent again after a lost answer, and the first went through: the
      // trade kept is the first save's, which may not be the figures on
      // screen, so the form says so and Back reloads.
      if (data?.error === 'already_recorded') setAlreadySaved(true);
      setMessage(refusalMessage(data, refusalContext));
      return;
    }
    await onSaved();
  }

  // This form sits inside the holding editor's own form. Enter in one of its
  // fields must check the trade, never submit (save) the holding around it.
  function onKeyDown(e) {
    if (e.key === 'Enter' && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') && e.target.type !== 'radio') {
      e.preventDefault();
      handleCheck();
    }
  }

  const fundName = (fundId) => (accounts ?? []).find((a) => a.id === fundId)?.name ?? 'The fund';
  const lines = checked ? previewLines(checked, { holding, currency, fundName, accounts, unanswered: asked !== null && answer === null }) : [];
  const field = (key) => `${uid}-${key}`;

  return (
    <div className="ht-form" ref={rootRef} onKeyDown={onKeyDown}>
      <div className="te-fieldlabel">{trade ? `Fix ${tradeRow(trade, currency).title}` : 'Record a trade'}</div>

      {!trade && (
        <div className="om-scope-list" role="group" aria-label="Kind of trade">
          {KINDS.map((k) => (
            <button key={k} type="button" className="om-scope" data-active={kind === k} aria-pressed={kind === k} onClick={() => set('kind', k)}>
              {TRADE_KIND_LABELS[k]}
            </button>
          ))}
        </div>
      )}

      <div className="te-fieldgrid">
        <div className="te-fieldcell">
          <label className="te-fieldlabel" htmlFor={field('date')}>
            Date
          </label>
          <input
            id={field('date')}
            className="te-fieldvalue"
            type="date"
            value={form.trade_date}
            max={householdToday()}
            // The opening entry is the day the history starts; moving it
            // would move every trade's place in it.
            readOnly={kind === 'opening'}
            onChange={(e) => set('trade_date', e.target.value)}
          />
          {errors.trade_date && <span className="ov-warn ht-error">{errors.trade_date}</span>}
        </div>
        <div className="te-fieldcell">
          <label className="te-fieldlabel" htmlFor={field('units')}>
            {kind === 'split' ? 'New units per old unit' : 'Units traded'}
          </label>
          <input id={field('units')} className="te-fieldvalue" type="number" step="any" min="0" inputMode="decimal" value={form.units} onChange={(e) => set('units', e.target.value)} />
          {errors.units && <span className="ov-warn ht-error">{errors.units}</span>}
        </div>
        {priced && (
          <div className="te-fieldcell">
            <label className="te-fieldlabel" htmlFor={field('price')}>
              Price ({currency})
            </label>
            <input id={field('price')} className="te-fieldvalue" type="number" step="any" min="0" inputMode="decimal" value={form.price} onChange={(e) => set('price', e.target.value)} />
            {errors.price && <span className="ov-warn ht-error">{errors.price}</span>}
          </div>
        )}
        {moneyMoves && (
          <div className="te-fieldcell">
            <label className="te-fieldlabel" htmlFor={field('fees')}>
              Brokerage ({currency})
            </label>
            <input id={field('fees')} className="te-fieldvalue" type="number" step="any" min="0" inputMode="decimal" placeholder="0" value={form.fees} onChange={(e) => set('fees', e.target.value)} />
            {errors.fees && <span className="ov-warn ht-error">{errors.fees}</span>}
          </div>
        )}
        {kind === 'sell' && (
          <div className="te-fieldcell te-span2">
            <label className="te-fieldlabel" htmlFor={field('tax')}>
              {currency === 'INR' ? 'Tax withheld (leave blank if not known yet)' : `Tax withheld (${currency})`}
            </label>
            <input id={field('tax')} className="te-fieldvalue" type="number" step="any" min="0" inputMode="decimal" value={form.tax_withheld} onChange={(e) => set('tax_withheld', e.target.value)} />
            {errors.tax_withheld && <span className="ov-warn ht-error">{errors.tax_withheld}</span>}
          </div>
        )}
        {moneyMoves && funds.length > 0 && (
          <div className="te-fieldcell te-span2">
            <label className="te-fieldlabel" htmlFor={field('fund')}>
              Fund
            </label>
            <select id={field('fund')} className="te-fieldvalue" value={form.funds_account_id} onChange={(e) => set('funds_account_id', e.target.value)}>
              {funds.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {noFund && (
        <p className="ov-warn" style={{ fontSize: 12.5 }}>
          There is no {currency} Broker funds account. Add one in Accounts.
        </p>
      )}

      {message && (
        <p className="ov-warn" role="alert" style={{ fontSize: 12.5 }}>
          {message}
        </p>
      )}

      {/* The region is there before the preview, so a screen reader hears
          the preview arrive rather than missing a region born with it. */}
      <div aria-live="polite">
        {checked && (
          <div className="ht-preview">
            {lines.map((line) => (
              <div key={line}>{line}</div>
            ))}
          </div>
        )}
      </div>

      {asked !== null && (
        <fieldset className="hd-question">
          <legend className="te-fieldlabel">Was it already in the fund&rsquo;s confirmed balance?</legend>
          <label className="hd-choice">
            <input type="radio" name={field('included')} checked={answer === true} disabled={busy} onChange={() => choose(true)} />
            {`Already in the balance confirmed on ${shortDate(form.trade_date)}`}
          </label>
          <label className="hd-choice">
            <input type="radio" name={field('included')} checked={answer === false} disabled={busy} onChange={() => choose(false)} />
            Arrived after it
          </label>
        </fieldset>
      )}

      <div className="ht-form-actions">
        {/* Not "Cancel": the holding editor around this form has its own. */}
        <button type="button" className="om-btn" onClick={alreadySaved || unsure ? onSaved : onCancel} disabled={busy}>
          Back to trades
        </button>
        <button type="button" className="om-btn" onClick={() => handleCheck()} disabled={busy || noFund || alreadySaved}>
          Check
        </button>
        <button type="button" className="om-btn ov-btn-primary" onClick={handleSave} disabled={busy || !checked || (asked !== null && answer === null)}>
          Save trade
        </button>
      </div>
    </div>
  );
}

// What the database said the trade would do, as lines: the holding before and
// after, a sale's profit, the fund's movement, a rupee sale's tax still to
// come, then the preview's warnings.
function previewLines({ args, effect: checkedEffect }, { holding, currency, fundName, accounts, unanswered }) {
  // Whether the fund moves waits for the answer, so nothing is said of it yet.
  const effect = unanswered ? { ...checkedEffect, funds_delta: 0, warnings: (checkedEffect.warnings ?? []).filter((w) => w !== 'fund_below_zero') } : checkedEffect;
  const lines = [];
  const avgBefore = Number(effect.avg_before);
  const avgAfter = Number(effect.holding_avg_after);
  const average = avgBefore === avgAfter ? `${currency} ${money2(avgAfter)}` : `${currency} ${money2(avgBefore)} → ${currency} ${money2(avgAfter)}`;
  lines.push(`${holding.name}: ${formatUnits(effect.units_before)} → ${formatUnits(effect.holding_units_after)} shares, average ${average}`);
  if (args.p_kind === 'sell' && effect.realised != null) {
    const realised = Number(effect.realised);
    lines.push(realised < 0 ? `Loss ${currency} ${money2(-realised)}` : `Profit ${currency} ${money2(realised)}`);
  }
  const delta = Number(effect.funds_delta ?? 0);
  if (delta !== 0) lines.push(`${fundName(effect.funds_account_id)} ${delta > 0 ? '+' : '-'}${currency} ${money2(Math.abs(delta))}`);
  if (args.p_tax_to_confirm) lines.push('Tax: to confirm from the broker\'s statement.');
  const fund = (accounts ?? []).find((a) => a.id === effect.funds_account_id);
  lines.push(
    ...warningLines(effect, {
      holdingName: holding.name,
      fundName: fundName(effect.funds_account_id),
      fundConfirmed: fund?.balance_as_of != null,
      currency,
      lastPrice: holding.current_price ?? null,
    }),
  );
  return lines;
}
