import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { useNow } from '../../lib/useNow';
import { useScope } from '../../lib/ScopeContext';
import { resolveScopeMemberId } from '../../lib/scope';
import { supabase } from '../../lib/supabaseClient';
import { incomesWithoutRate, realReturn } from '../../lib/forecast';
import { agesIn, earliestStop, extraSavingNeeded, lifePlan, maxRetirementSpend, planEndYear, potNeededAt } from '../../lib/lifePlan';
import { agesLabel, costsText, DEFAULT_STOP_AGE, leftOutText, loansText, membersLeftOut, rupeeDrift, stopRange, stressTest } from '../../lib/lifePlanBasis';
import { planBand, runsOutYear, shortAtStop, sliderMax, timelineChip, yearRows } from '../../lib/planView';
import { planningModel } from '../../lib/planningModel';
import { formatBalance, formatCompact, formatMoney, formatSigned } from '../../lib/money';
import { neverLoaded } from '../../lib/loadState';
import { isDone } from '../../lib/goals';
import { Card, Chip, EmptyState, Fold, InfoButton, WarningRow } from '../../design-system/kit';
import Slider from '../../design-system/Slider';
import { PlanBars } from '../../design-system/charts';
import { Tools } from '../PageTools';
import PlanStrip from './PlanStrip';
import PlanRisks from './PlanRisks';
import LifePlanEditor from './LifePlanEditor';
import NotEnoughToProject from './NotEnoughToProject';
import { projectionInputs } from './planningSources';
import Withheld from './Withheld';
import './Plan.css';

// Planning -> Plan (docs/decisions.md, "Plan answers as you drag"): when work
// could stop at the earliest, four sliders that move it, the pot year by year
// at the year chosen, and what could go wrong. The sliders are what-ifs on the
// household's own plan; nothing is saved until "Make this the plan". The sums
// are lib/lifePlan.js's.

// Nothing being tried: every slider where the plan stands. `kind` is one of
// the spending figures the plan already has, `spend` one of its own (a year).
const AS_IS = { saving: null, spend: null, kind: null, returnPct: null, stop: null };

// Planning is in dirhams whatever the display currency, as the AED note above
// it says (Planning.jsx): the plan is entered in dirhams, and converting it
// would show figures nobody entered (the fresh review of 6a).
const AED = { code: 'AED', fmt: (v) => formatMoney(v), fmtBalance: (v) => formatBalance(v), fmtSigned: (v) => formatSigned(v), fmtCompact: (v) => formatCompact(v) };

// One empty list for every missing prop: a fresh [] on each render would work
// the whole plan out again on every step along the chart.
const NONE = [];

export default function Plan({
  household,
  members = NONE,
  me = null,
  accounts = NONE,
  transactions = NONE,
  recurring = NONE,
  holdings = NONE,
  budgets = NONE,
  categories = NONE,
  data,
  sources,
  onRetry,
  loading,
  onReload,
}) {
  const { assumptions } = data;
  const money = AED;
  const now = useNow(data?.loadedAt);
  const startYear = now.getFullYear();
  const { scope } = useScope();
  const householdOnly = resolveScopeMemberId(scope, me, members) !== null;
  // The plan's drawer, open at one of its sections, or null.
  const [editing, setEditing] = useState(null);
  const [tries, setTries] = useState(AS_IS);
  const attempt = (change) => setTries((was) => ({ ...was, ...change }));
  const [activeYear, setActiveYear] = useState(null);
  const [savingPlan, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  // The planning model, built in one place for every tab (lib/planningModel.js;
  // Planning audit, 3.12).
  const model = useMemo(
    () =>
      planningModel({
        accounts,
        holdings,
        transactions,
        recurring,
        budgets,
        categories,
        data: { assumptions, goals: data.goals, memberLife: data.memberLife, independenceIncome: data.independenceIncome, afterWorkCosts: data.afterWorkCosts, debts: data.debts },
        members,
        household,
        now,
      }),
    [accounts, holdings, transactions, recurring, budgets, categories, assumptions, data.goals, data.memberLife, data.independenceIncome, data.afterWorkCosts, data.debts, members, household, now]
  );
  const { inputs, people } = model;
  // Anyone without a birth year and an age to plan to is left out, and says
  // so: the money could seem to last when it runs out before their plan
  // would end (Planning audit, 1.1).
  const leftOut = useMemo(() => membersLeftOut(members, data.memberLife ?? []), [members, data.memberLife]);
  // A goal marked done is off the timeline.
  const openGoals = useMemo(() => (data.goals ?? []).filter((g) => !isDone(g)), [data.goals]);

  // The plan and the answers built on it, worked out once for each change of
  // input rather than on every step along the chart (Planning audit, 0b-E).
  // Null while there is no plan to work out; the states below say why.
  const planned = inputs.ready && people.length > 0 && planEndYear(people) >= startYear;
  const worked = useMemo(() => {
    if (!planned) return null;
    const whatIfs = { stopOverride: tries.stop, spendKind: tries.kind, saving: tries.saving, spend: tries.spend, returnPct: tries.returnPct };
    const on = (fcSet) => model.basis({ ...whatIfs, fcSet });
    const basis = on('baseline');
    const result = lifePlan(basis.args);
    return {
      basis,
      result,
      need: potNeededAt(basis.args),
      earliest: earliestStop(basis.args),
      careful: earliestStop(on('conservative').args),
      extra: result.lasts ? 0 : extraSavingNeeded(basis.args),
      // As a figure of its own, which is how the slider would try it.
      mostSpend: result.lasts ? null : maxRetirementSpend({ ...basis.args, freedFromSpend: false }),
      // As expected and with weaker markets at this stop year (Planning
      // audit, 3.12), and the chart's band from weaker to stronger.
      range: stopRange(on),
      band: planBand(on),
      // A market fall and a weaker rupee, both as expected otherwise: on top
      // of weaker markets they would count caution twice (3.14, 4.19).
      stress: stressTest(basis),
      drift: rupeeDrift(basis),
    };
  }, [model, planned, tries]);
  // The plan as it stands, to say how far a slider has moved the answer.
  const still = useMemo(() => {
    if (!planned) return null;
    const basis = model.basis({});
    return { basis, earliest: earliestStop(basis.args) };
  }, [model, planned]);

  if (loading) return <div className="ov-skel" aria-busy="true" />;
  const missing = neverLoaded(sources, projectionInputs(inputs));
  if (missing.length > 0) {
    return (
      <Withheld missing={missing} onRetry={onRetry}>
        The plan isn&rsquo;t worked out, rather than worked out without them.
      </Withheld>
    );
  }

  const editor = editing && (
    <LifePlanEditor
      householdId={household?.id}
      household={household}
      members={members}
      memberLife={data.memberLife ?? []}
      assumptions={assumptions}
      categories={categories}
      spendByCategory={model.stopping.byCategory}
      incomes={data.independenceIncome ?? []}
      costs={data.afterWorkCosts ?? []}
      section={editing}
      onRowsChanged={data.reload}
      onClose={() => setEditing(null)}
      onSaved={async () => {
        setEditing(null);
        setTries(AS_IS);
        // The editor also marks which categories stop when work does, and
        // categories are the household's records rather than the plan's, so
        // both are read again.
        await Promise.all([data.reload(), onReload?.()]);
      }}
    />
  );
  const tools = (
    <Tools>
      <button type="button" className="ds-btn" onClick={() => setEditing('people')}>
        Edit plan
      </button>
    </Tools>
  );

  // What the start leaves out, and balances never entered, counted as 0
  // (Planning audit, 3.15).
  const { incomplete, unentered } = model.startGaps;
  const provisional = unentered.length > 0 ? `${unentered.length} balance${unentered.length === 1 ? '' : 's'} not entered, counted as 0` : null;

  if (!inputs.ready) {
    return (
      <>
        {tools}
        <NotEnoughToProject inputs={inputs} startNetWorth={model.startNetWorth} incomplete={incomplete} provisional={provisional} />
        {editor}
      </>
    );
  }

  if (!people.length) {
    return (
      <>
        {tools}
        <EmptyState
          title="Set up the plan"
          body="The plan follows the household year by year, to the end of the longest life expectancy: saving while you work, each goal in its year, then spending once work stops. It needs each person's birth year and the age to plan to."
          action={{ label: 'Add who it is for', onClick: () => setEditing('people') }}
        />
        {editor}
      </>
    );
  }

  // Everyone planned for is past the age the plan runs to, so there is no
  // year left to plan. Drawing one crashed the whole app (Planning audit,
  // 0b-D); the editor asks for a later age before it saves.
  if (planEndYear(people) < startYear) {
    return (
      <>
        {tools}
        <EmptyState
          title="The plan has run its course"
          body={`It plans for ${people.map((p) => `${p.name} to ${p.lifeExpectancy}`).join(' and ')}, and everyone is past that age now. Plan to a later age to see the years ahead.`}
          action={{ label: 'Plan to a later age', onClick: () => setEditing('people') }}
        />
        {editor}
      </>
    );
  }

  const { basis, result, need, earliest, careful, extra, mostSpend, range, band, stress, drift } = worked;
  const { endYear, selected, inflationPct, postNominal, savedStop, stopYear, spendOptions, spendChoice, survivorPct, goals, incomes, inflows } = basis;
  const aed = (v) => `${money.code} ${money.fmt(v)}`;
  const agesText = (year) => agesLabel(agesIn(people, year));
  // While working the pot can be below zero: debt the saving is repaying
  // (lib/lifePlan.js). Said as what is owed, never as money held.
  // Figures are in dirhams without the code; the AED note above says so when
  // the display currency is another.
  const potText = (value) => (value < 0 ? `${money.fmt(value)} still owed` : money.fmtBalance(value));
  const rows = result.rows;
  const shortRow = result.shortYear !== null ? rows.find((r) => r.year === result.shortYear) : null;
  const anyIncome = incomes.length > 0 || inflows.length > 0;
  const uncounted = incomesWithoutRate([...(data.independenceIncome ?? []), ...(data.afterWorkCosts ?? [])], household);
  const short = shortAtStop({ result, need });

  // The sliders, each beside where the plan stands.
  const nowSaving = inputs.monthlySaving;
  const saving = tries.saving ?? nowSaving;
  const nowSpend = still.basis.spendAtStop / 12;
  const spend = basis.spendAtStop / 12;
  const spendTried = tries.spend !== null || (tries.kind !== null && tries.kind !== still.basis.spendChoice.key);
  const nowReturn = still.basis.selected.nominalPct;
  const returnTried = tries.returnPct !== null && tries.returnPct !== nowReturn;
  const stopTried = tries.stop !== null && tries.stop !== still.basis.stopYear;
  const savingTried = tries.saving !== null && Math.abs(tries.saving - nowSaving) >= 0.5;
  const moved = spendTried || returnTried || stopTried || savingTried;
  // What there is to save: saving is what the records or the budget say, so it
  // is tried here and never stored.
  const toSave = spendTried || returnTried || stopYear !== savedStop;
  const sooner = moved && earliest !== null && still.earliest !== null ? still.earliest - earliest : 0;

  const movedText = !moved
    ? 'As things stand today'
    : earliest === null || still.earliest === null
      ? still.earliest === null
        ? earliest === null
          ? 'As things stand, no year works either'
          : 'As things stand, no year works'
        : `As things stand: ${still.earliest}`
      : sooner === 0
        ? 'The same year as things stand'
        : `${Math.abs(sooner)} year${Math.abs(sooner) === 1 ? '' : 's'} ${sooner > 0 ? 'sooner' : 'later'} than as things stand`;

  async function makeThePlan() {
    setSaving(true);
    setSaveError('');
    const row = { household_id: household.id, retirement_year: stopYear };
    if (spendTried) row.retirement_annual_spend = plannedSpend(basis);
    // From now on the growth is the household's, not the default
    // (lib/planningDefaults.js).
    if (returnTried) Object.assign(row, { nominal_return_pct: tries.returnPct, assumptions_saved_at: new Date().toISOString() });
    const { error } = await supabase.from('planning_assumptions').upsert(row, { onConflict: 'household_id' });
    setSaving(false);
    if (error) {
      setSaveError(`The plan wasn't saved: ${error.message}`);
      return;
    }
    // What was tried stays until the saved plan is read again, so the old one
    // doesn't come back as "your plan" meanwhile (review of 6a). Saving isn't
    // part of the plan, so a figure being tried for it stays.
    await data.reload();
    setTries({ ...AS_IS, saving: tries.saving });
  }

  // Where the year comes from: the one saved, one being tried, or the one
  // assumed until a year is chosen (Planning audit, 3.12).
  const yearSource =
    tries.stop !== null && stopYear !== savedStop
      ? savedStop !== null
        ? `trying it: your plan says ${savedStop}`
        : 'trying it: no year saved yet'
      : savedStop !== null
        ? 'your plan'
        : basis.stopAssumed && stopYear === basis.stopAssumed.birthYear + DEFAULT_STOP_AGE
          ? `assumed: the year ${basis.stopAssumed.name} turns ${DEFAULT_STOP_AGE}`
          : 'assumed until you choose a year';

  // What the plan assumes beyond the sliders, behind their (i).
  const assumptionsText = [
    `Investments grow ${selected.nominalPct.toFixed(1)}% a year before work stops and ${postNominal.toFixed(1)}% after, less ${inflationPct.toFixed(1)}% inflation. Weaker markets are two points lower with prices rising a point faster.`,
    `Saving is ${money.code} ${money.fmtBalance(saving)} a month, ${savingTried ? 'the figure you are trying' : inputs.source === 'budget' ? 'your savings target in the budget' : `the average of the last ${inputs.monthCount} ended months`}, kept the same in today's money until work stops.`,
    basis.cashPot > 0 && `The ${aed(basis.cashPot)} held in cash and deposits today stays cash at ${basis.cashNominal.toFixed(1)}% a year; the rest earns the return.`,
    loansText(basis.loans, basis.owedOnLoans, aed),
    people.length > 1 && survivorPct !== 100 && `Once one person remains, spending is ${survivorPct}% of the couple's.`,
    costsText(basis.costs, aed),
    incomes.length > 0 && `${incomes.length} source${incomes.length === 1 ? '' : 's'} of other income count from ${stopYear}.`,
    inflows.length > 0 &&
      `${inflows.map((i) => `${i.name} (${i.year})`).join(', ')} ${inflows.length === 1 ? 'is' : 'are'} added in ${inflows.length === 1 ? 'its' : 'their'} year, converted at today's rate.`,
    'No tax is taken out.',
  ]
    .filter(Boolean)
    .join(' ');

  const warnings = [
    leftOut.length > 0 && { key: 'left', text: leftOutText(leftOut), action: { label: 'Add them', onClick: () => setEditing('people') } },
    (incomplete || provisional) && {
      key: 'start',
      text: [incomplete && `The start ${incomplete}.`, provisional && `Provisional: ${provisional}.`].filter(Boolean).join(' '),
      action: { label: 'Open Net worth', href: '/wealth' },
    },
    uncounted.length > 0 && {
      key: 'rate',
      text: `${uncounted.map((r) => r.name).join(', ')} ${uncounted.length === 1 ? 'is' : 'are'} not counted: no AED/INR rate is set yet.`,
      action: { label: 'Open Settings', href: '/settings' },
    },
  ].filter(Boolean);

  const activeIdx = Math.min(activeYear ?? Math.max(0, rows.findIndex((r) => r.year === (result.shortYear ?? stopYear))), rows.length - 1);
  const active = rows[activeIdx];
  const goalsTotal = goals.reduce((s, g) => s + g.amount, 0);
  const verdict = (r) => (
    <Chip key={r.key} tone={r.lasts ? 'pos' : 'neg'}>
      {`${r.label}: ${r.lasts ? `lasts to ${r.endYear}` : `${r.shortWorking ? 'short' : 'runs out'} ${r.shortYear}`}`}
    </Chip>
  );

  return (
    <div className="pl">
      {tools}
      {(warnings.length > 0 || saveError) && (
        <div className="pl-warns">
          {warnings.map((w) => (
            <WarningRow key={w.key} action={w.action}>
              {w.text}
            </WarningRow>
          ))}
          {saveError && (
            <WarningRow tone="neg">
              <span role="alert">{saveError}</span>
            </WarningRow>
          )}
        </div>
      )}

      <section className="ds-card pl-hero" aria-label="When you could stop working">
        <div className="pl-answer" aria-live="polite">
          <div className="pl-label">{earliest === null ? 'With these figures' : 'The earliest you could stop working'}</div>
          <div className="pl-earliest">{earliest ?? 'No year works yet'}</div>
          <div className="pl-ink2">
            {earliest === null
              ? shortRow?.working
                ? `${shortRow.goals.map((g) => g.name).join(', ')} in ${shortRow.year} costs more than you would have by then.`
                : 'Save more a month, or spend less once work stops, to see a year.'
              : `${agesText(earliest)}. The money then lasts to ${endYear}, with nothing to spare.`}
          </div>
          {/* Always a line, so the sliders below stay under the finger. */}
          <div className={`pl-moved ${sooner > 0 ? 'ds-pos' : sooner < 0 ? 'ds-neg' : 'ds-muted'}`}>{movedText}</div>
        </div>
        <dl className="pl-beside">
          <div>
            <dt>
              If markets do worse{' '}
              <InfoButton about="If markets do worse">The same plan with investments growing two points a year less and prices rising a point faster. A safer year to have in mind than the earliest.</InfoButton>
            </dt>
            <dd>{careful ?? 'No year'}</dd>
            <dd className="pl-sub">{careful === null ? 'saving more or spending less would give one' : agesText(careful)}</dd>
          </div>
          <div>
            <dt>{savedStop === null && tries.stop === null ? 'Until you choose a year' : tries.stop !== null && stopYear !== savedStop ? 'The year you are trying' : 'Your plan'}</dt>
            <dd>{stopYear}</dd>
            <dd className={`pl-sub ${result.lasts ? 'ds-pos' : 'ds-neg'}`}>{result.lasts ? `the money lasts to ${endYear}` : shortRow?.working ? `short for a goal in ${result.shortYear}` : `the money runs out in ${result.shortYear}`}</dd>
          </div>
        </dl>
      </section>

      <Card
        title="Try it"
        className="pl-try"
        info={<InfoButton about="the assumptions">{assumptionsText}</InfoButton>}
        right={moved ? <button type="button" className="gr-link" onClick={() => setTries(AS_IS)}>Put everything back</button> : <span className="ds-muted">Drag to see the year move. Nothing is saved until you say so.</span>}
      >
        <div className="pl-sliders">
          <Slider
            label="Save each month"
            value={saving}
            now={nowSaving}
            min={Math.min(0, Math.floor(nowSaving / 500) * 500)}
            max={sliderMax(Math.max(inputs.avgMonthlySpend + nowSaving, nowSaving * 1.5, saving))}
            step={100}
            format={(v) => `${money.code} ${money.fmtBalance(v)}`}
            changed={savingTried}
            onChange={(v) => attempt({ saving: v })}
            onReset={() => attempt({ saving: null })}
          >
            in today&rsquo;s money, until work stops
          </Slider>
          <Slider
            label="Spend each month after work"
            value={spend}
            now={nowSpend}
            min={0}
            max={sliderMax(Math.max(nowSpend * 1.8, spend))}
            step={100}
            format={(v) => `${money.code} ${money.fmt(v)}`}
            changed={spendTried}
            onChange={(v) => attempt({ spend: v * 12, kind: null })}
            onReset={() => attempt({ spend: null, kind: null })}
          >
            {spendOptions.length > 1 ? (
              <span className="pl-kinds" role="group" aria-label="Spending after work">
                {spendOptions.map((o) => (
                  <button key={o.key} type="button" aria-pressed={spendChoice.key === o.key} onClick={() => attempt({ spend: null, kind: o.key })}>
                    {o.label}
                  </button>
                ))}
              </span>
            ) : (
              <>in today&rsquo;s money</>
            )}
          </Slider>
          <Slider
            label="Investments grow by"
            value={selected.nominalPct}
            now={nowReturn}
            min={0}
            max={Math.max(12, nowReturn)}
            step={0.5}
            format={(v) => `${v.toFixed(1)}% a year`}
            changed={returnTried}
            onChange={(v) => attempt({ returnPct: v })}
            onReset={() => attempt({ returnPct: null })}
          >
            {`${(realReturn(selected.nominalPct, inflationPct) * 100).toFixed(1)}% above prices rising ${inflationPct.toFixed(1)}%`}
          </Slider>
          <Slider
            label="Stop working in"
            value={stopYear}
            now={still.basis.stopYear}
            min={startYear}
            max={endYear}
            step={1}
            format={String}
            changed={stopTried}
            onChange={(v) => attempt({ stop: v })}
            onReset={() => attempt({ stop: null })}
          >
            {`${agesText(stopYear)} · ${yearSource}`}
          </Slider>
        </div>
        {(toSave || savingTried) && (
          <div className="pl-keep">
            {toSave && (
              <>
                <Chip tone="warn">Not saved</Chip>
                <span>
                  {[`Stop in ${stopYear}`, spendTried && `spend ${aed(spend)} a month after work`, returnTried && `grow ${tries.returnPct.toFixed(1)}% a year`].filter(Boolean).join(', ')}.
                </span>
              </>
            )}
            {savingTried && (
              <span className="ds-muted">
                What you save comes from your {inputs.source === 'budget' ? 'budget' : 'records'}, so it isn&rsquo;t part of the plan. To aim for {aed(saving)}, <Link to="/money?tab=budget">set it as a savings target in Budget</Link>.
              </span>
            )}
            {toSave && (
              <button type="button" className="ds-btn ds-btn-primary pl-keep-btn" onClick={makeThePlan} disabled={savingPlan}>
                {savingPlan ? 'Saving…' : 'Make this the plan'}
              </button>
            )}
          </div>
        )}
        <PlanStrip inputs={inputs} householdId={household?.id} assumptions={assumptions} onSaved={data.reload} money={money} householdOnly={householdOnly} />
      </Card>

      <Card
        title="The pot, year by year"
        className="pl-stop"
        flush
        info={
          <InfoButton about="The pot, year by year">
            Today&rsquo;s money, at the start of each year, with work stopping in the year above. The grey band runs from weaker markets to stronger ones. A diamond marks a goal the pot pays in its year.
          </InfoButton>
        }
        right={
          <ul className="ds-legend pl-legend">
            <li>
              <span className="ds-swatch pl-sw-working" />
              Working
            </li>
            <li>
              <span className="ds-swatch pl-sw-after" />
              After work
            </li>
            <li>
              <span className="ds-swatch pl-sw-range" />
              Weaker to stronger markets
            </li>
          </ul>
        }
      >
        <div className="pl-stop-grid">
          <div className="pl-stop-l">
            <h3 className="pl-if">
              If you stop in <span className="pl-stop-year">{stopYear}</span>
            </h3>
            <div className="pl-verdicts">{range.map(verdict)}</div>
            <dl className="pl-figs">
              <dt>
                <span>{`Pot in ${stopYear}`}</span>
              </dt>
              <dd>{potText(result.potAtStop ?? 0)}</dd>
              <dt>
                <span>Needed then</span>
                <InfoButton about="Needed then">{`What the pot must hold in ${stopYear} to last to ${endYear}${anyIncome ? ', with other income counted' : ''}.`}</InfoButton>
              </dt>
              <dd>{need === null ? '—' : money.fmt(need)}</dd>
              <dt>
                <span>Goals on the way</span>
              </dt>
              <dd>{money.fmt(goalsTotal)}</dd>
              {result.lasts ? (
                <>
                  <dt>
                    <span>{`Left in ${endYear}`}</span>
                  </dt>
                  <dd className="ds-pos">{money.fmtBalance(result.left)}</dd>
                </>
              ) : (
                <>
                  <dt>
                    <span>Short by</span>
                  </dt>
                  <dd className="ds-neg">{short === null ? '—' : money.fmt(short)}</dd>
                </>
              )}
            </dl>
            {!result.lasts && <Levers shortRow={shortRow} earliest={earliest} extra={extra} mostSpend={mostSpend} saving={saving} comesIn={inputs.avgMonthlySpend + nowSaving} money={money} onTry={attempt} />}
          </div>
          <div className="pl-stop-r">
            <PlanBars
              years={rows.map((r, i) => ({
                key: r.year,
                year: r.year,
                value: r.start,
                after: !r.working,
                low: band.low[i],
                high: band.high[i],
                goal: r.goals.length ? r.goals.map((g) => g.name).join(', ') : null,
              }))}
              stopYear={stopYear}
              runsOutYear={runsOutYear(result)}
              height={290}
              formatTick={money.fmtCompact}
              activeIndex={activeIdx}
              onActiveChange={setActiveYear}
              ariaLabel={`The pot at the start of each year from ${startYear} to ${endYear}, work stopping in ${stopYear}. Use the arrow keys to move between years.`}
            />
            <div className="pl-readout" aria-live="polite">
              <span className="ds-fig">{active.year}</span>
              <span>{agesText(active.year)}</span>
              <span>
                Pot <b>{money.fmtBalance(active.start)}</b>
              </span>
              <span>
                Between <b>{money.fmtCompact(band.low[activeIdx])}</b> and <b>{money.fmtCompact(band.high[activeIdx])}</b>
              </span>
              {active.working ? (
                <span>
                  Saved <b>{money.fmtBalance(active.saving)}</b>
                </span>
              ) : (
                <span>
                  Spent <b>{money.fmt(active.spend)}</b>
                </span>
              )}
              {active.income > 0 && (
                <span>
                  Other income <b>{money.fmt(active.income)}</b>
                </span>
              )}
              {active.goals.length > 0 && (
                <span>
                  {active.goals.map((g) => g.name).join(', ')} <b>{money.fmt(active.goalOutflow)}</b>
                </span>
              )}
              {active.short > 0 && <span className="ds-neg">Short by {money.fmt(active.short)}</span>}
            </div>
          </div>
        </div>
        <Fold label="Year by year">
          <table className="ds-table pl-years">
            <thead>
              <tr>
                <th scope="col">Year</th>
                <th scope="col">Ages</th>
                <th scope="col" className="pl-num">
                  Pot at start
                </th>
                <th scope="col">
                  <span className="om-sr">Where the plan is</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {yearRows(result, { startYear, stopYear }).map((r) => (
                <tr key={r.year}>
                  <td className="pl-mono">{r.year}</td>
                  <td className="pl-ink2">{agesText(r.year)}</td>
                  <td className="pl-num">{money.fmtBalance(r.start)}</td>
                  <td>
                    {r.status === 'stop' ? (
                      <Chip tone="accent">Work stops</Chip>
                    ) : r.status === 'empty' ? (
                      <Chip tone="neg">Nothing left</Chip>
                    ) : (
                      <span className="ds-muted">{r.status === 'working' ? 'Working' : 'After work'}</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Fold>
        <Fold label="Goals on the timeline">
          {openGoals.length === 0 ? (
            <p className="ds-muted pl-none">No goals yet. A goal with a date is paid out of the pot in its year.</p>
          ) : (
            <div className="pl-goals">
              {openGoals.map((g) => {
                const chip = timelineChip(g, { now, result });
                return (
                  // The goal opens over Plan, a step forward Back undoes
                  // (GoalDrawer; the fresh review of 6b).
                  <Link key={g.id} className="pl-goal" to={{ pathname: '/planning', search: `?goal=${g.id}` }} state={{ drawer: true }}>
                    <span className="pl-goal-name">{g.name}</span>
                    <span className="pl-num">{money.fmt(Number(g.target_amount))}</span>
                    <Chip tone={chip.tone}>{chip.label}</Chip>
                  </Link>
                );
              })}
            </div>
          )}
        </Fold>
      </Card>

      <h2 className="pl-band-h">What could go wrong?</h2>
      <PlanRisks stress={stress} drift={drift} money={money} />

      {editor}
    </div>
  );
}

// The spending being tried as the plan stores it: a figure of its own, or none
// when it is the one the plan would use anyway.
function plannedSpend(basis) {
  const usual = basis.spendOptions.find((o) => o.key !== 'planned');
  return basis.spendChoice.key === usual?.key ? null : Math.round(basis.spendAtStop);
}

// What would make the money last at this stop year: stop later, save more or
// spend less, each found by the plan's own solver and tried in one press. A
// goal the pot can't pay while still working is its own answer: stopping later
// doesn't help.
function Levers({ shortRow, earliest, extra, mostSpend, saving, comesIn, money, onTry }) {
  // To the next round figure that still does it.
  const more = extra === null ? null : Math.ceil((saving + extra / 12) / 100) * 100;
  const most = mostSpend === null ? null : Math.floor(mostSpend / 12 / 100) * 100;
  const goal = shortRow?.working ? shortRow : null;
  // Nobody can save more than comes in, so that is said and not offered.
  const possible = more !== null && more <= comesIn;
  return (
    <div className="pl-levers">
      <div className="pl-label">{goal ? `The pot is ${money.fmt(goal.short)} short for ${goal.goals.map((g) => g.name).join(', ')} in ${goal.year}. Move it later, make it smaller, or` : 'To make it last'}</div>
      {!goal && earliest !== null && (
        <button type="button" className="ds-btn" onClick={() => onTry({ stop: earliest })}>
          {`Stop in ${earliest}`}
        </button>
      )}
      {possible && (
        <button type="button" className="ds-btn" onClick={() => onTry({ saving: more })}>
          {`Save ${money.fmt(more)} a month`}
        </button>
      )}
      {!goal && most !== null && (
        <button type="button" className="ds-btn" onClick={() => onTry({ spend: most * 12, kind: null })}>
          {`Spend at most ${money.fmt(most)} a month`}
        </button>
      )}
      {more !== null && !possible && <span className="pl-sub">{`Saving alone would take ${money.fmt(more)} a month, more than comes in.`}</span>}
      {(goal ? more === null : earliest === null && more === null && most === null) && <span className="pl-sub">{goal ? 'save for it for longer.' : 'No single change does it on its own.'}</span>}
    </div>
  );
}
