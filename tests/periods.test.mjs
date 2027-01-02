// Run with: node --test
// The pure date, target and judging rules.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load } from './fakes.mjs';

const gs = load().context;
const gym = { id: 'gym', period: 'w', money: false, createdOn: '2027-01-02', archivedFrom: '' };
const save = { ...gym, id: 'save', money: true };
const target = (value, effectiveFrom = '2026-12-28', setAt = '2027-01-02T00:00:00.000Z', habitId = 'gym') => ({ habitId, target: value, effectiveFrom, setAt });
const done = (date, more = {}) => ({ habitId: 'gym', date, cents: null, skip: '', removedAt: '', ...more });
const skip = date => done(date, { skip: 'Sick' });
const status = (targets, entries, { habit = gym, start = '2027-01-04', today = '2027-02-01' } = {}) => gs.judgePeriod_(habit, targets, entries, start, today).status;

test('weeks run Monday to Sunday, including over new year', () => {
  assert.equal(gs.periodStart_('w', '2027-01-04'), '2027-01-04');
  assert.equal(gs.periodStart_('w', '2027-01-10'), '2027-01-04');
  assert.equal(gs.periodStart_('w', '2027-01-11'), '2027-01-11');
  assert.equal(gs.periodStart_('w', '2027-01-01'), '2026-12-28');
  assert.equal(gs.periodStart_('w', '2028-01-01'), '2027-12-27');
  assert.equal(gs.nextPeriodStart_('d', '2027-12-31'), '2028-01-01');
  assert.equal(gs.nextPeriodStart_('d', '2028-02-28'), '2028-02-29');
});

test('fortnights are anchored on 4 January 2027, in both directions', () => {
  assert.equal(gs.periodStart_('f', '2027-01-03'), '2026-12-21');
  assert.equal(gs.periodStart_('f', '2027-01-04'), '2027-01-04');
  assert.equal(gs.periodStart_('f', '2027-01-17'), '2027-01-04');
  assert.equal(gs.periodStart_('f', '2027-01-18'), '2027-01-18');
  assert.equal(gs.periodEnd_('f', '2027-01-04'), '2027-01-17');
});

test('periods keep their length across both daylight saving changes', () => {
  // Clocks go back on 4 April 2027 and forward on 3 October 2027.
  assert.equal(gs.periodStart_('w', '2027-04-04'), '2027-03-29');
  assert.equal(gs.periodStart_('w', '2027-04-05'), '2027-04-05');
  assert.equal(gs.periodStart_('w', '2027-10-03'), '2027-09-27');
  assert.equal(gs.periodStart_('w', '2027-10-04'), '2027-10-04');
  for (let day = '2027-01-04', i = 0; i < 800; i++, day = gs.addDays_(day, 1)) {
    assert.equal(gs.periodStart_('f', day), gs.addDays_('2027-01-04', i - (i % 14)));
  }
});

test('impossible dates are refused', () => {
  for (const bad of ['2027-02-29', '2027-13-01', '2027-1-4', '1999-01-01', '', null, 20270104, '2027-01-04T00:00']) assert.equal(gs.isDate_(bad), false);
  assert.equal(gs.isDate_('2028-02-29'), true);
});

test('each status', () => {
  const t = [target(3)], a = done('2027-01-04'), b = done('2027-01-07'), c = done('2027-01-10');
  assert.equal(status(t, [a, b, c]), 'met');
  assert.equal(status(t, [a, a, a]), 'met');
  assert.equal(status(t, [a, b, skip('2027-01-08')]), 'met_with_skips');
  assert.equal(status(t, [a, b, c, skip('2027-01-08')]), 'met');
  assert.equal(status(t, [a, b]), 'missed');
  assert.equal(status(t, [a, b], { today: '2027-01-10' }), 'unfinished');
  assert.equal(status(t, [a, b], { today: '2027-01-11' }), 'missed');
  assert.equal(status([target(0)], [a]), 'paused');
  assert.equal(status(t, [a, b, c], { start: '2027-02-08' }), 'not_judged');
  assert.equal(status([], [a]), 'not_judged');
});

test('a target of 1 with one skip is met with skips', () => {
  assert.equal(status([target(1)], [skip('2027-01-04')]), 'met_with_skips');
});

test('removed entries, other habits and other periods do not count', () => {
  const others = [done('2027-01-05', { removedAt: 'x' }), done('2027-01-05', { habitId: 'run' }), done('2027-01-03'), done('2027-01-11')];
  const result = gs.judgePeriod_(gym, [target(1)], others, '2027-01-04', '2027-02-01');
  assert.equal(result.status, 'missed');
  assert.equal(result.done, 0);
});

test('money is added in cents and ignores skips', () => {
  const t = [target(1, '2026-12-28', '2027-01-02T00:00:00.000Z', 'save')];
  const pay = cents => done('2027-01-05', { habitId: 'save', cents });
  const ten = Array(10).fill(pay(10));
  const result = gs.judgePeriod_(save, t, ten, '2027-01-04', '2027-02-01');
  assert.equal(result.done, 1);
  assert.equal(result.status, 'met');
  assert.equal(gs.judgePeriod_(save, t, [pay(10), pay(20)], '2027-01-04', '2027-02-01').done, 0.3);
  assert.equal(status(t, [pay(99)], { habit: save }), 'missed');
  assert.equal(status(t, [{ ...skip('2027-01-05'), habitId: 'save' }], { habit: save }), 'missed');
});

test('a habit is judged from its first full period until it is archived', () => {
  const t = [target(1)];
  assert.equal(status(t, [], { habit: { ...gym, createdOn: '2027-01-03' } }), 'missed');
  assert.equal(status(t, [], { habit: { ...gym, createdOn: '2027-01-04' } }), 'missed');
  assert.equal(status(t, [], { habit: { ...gym, createdOn: '2027-01-05' } }), 'not_judged');
  const daily = { ...gym, period: 'd', createdOn: '2027-01-04' };
  assert.equal(status(t, [], { habit: daily }), 'not_judged');
  assert.equal(status(t, [], { habit: daily, start: '2027-01-05' }), 'missed');
  assert.equal(status(t, [], { habit: { ...gym, archivedFrom: '2027-01-10' } }), 'not_judged');
  assert.equal(status(t, [], { habit: { ...gym, archivedFrom: '2027-01-11' } }), 'missed');
});

test('each period uses the target in force at the time', () => {
  const t = [target(1), target(3, '2027-01-11'), target(0, '2027-01-18')];
  const entries = ['2027-01-04', '2027-01-11', '2027-01-18'].map(d => done(d));
  assert.equal(status(t, entries), 'met');
  assert.equal(status(t, entries, { start: '2027-01-11' }), 'missed');
  assert.equal(status(t, entries, { start: '2027-01-18' }), 'paused');
});

test('the latest set-at wins for one effective date, whatever the row order', () => {
  const early = target(2, '2027-01-11', '2027-01-05T00:00:00.000Z'), late = target(5, '2027-01-11', '2027-01-06T00:00:00.000Z');
  assert.equal(gs.targetFor_([early, late], 'gym', '2027-01-11'), 5);
  assert.equal(gs.targetFor_([late, early], 'gym', '2027-01-11'), 5);
  assert.equal(gs.targetFor_([late, early], 'gym', '2027-01-04'), null);
  assert.equal(gs.targetFor_([late, { ...early, setAt: late.setAt }], 'gym', '2027-01-11'), 2);
});
