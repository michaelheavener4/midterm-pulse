import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  normalizeParty,
  normalizeRace,
  compareRace,
  closestRaces,
  buildPushbuildFeeds,
  mergeOfficeFeeds,
  sortRaces,
  formatMargin,
  leadingCounts,
} from '../src/data.js';

describe('normalizeParty', () => {
  it('maps standard codes and common state feed aliases', () => {
    assert.equal(normalizeParty('DEM'), 'D');
    assert.equal(normalizeParty('DFL'), 'D');
    assert.equal(normalizeParty('Republican Party'), 'R');
    assert.equal(normalizeParty('GOP'), 'R');
    assert.equal(normalizeParty('NPP'), 'I');
    assert.equal(normalizeParty('LIB'), 'L');
    assert.equal(normalizeParty('Working Families'), 'W');
    assert.equal(normalizeParty('Unknown'), 'O');
    assert.equal(normalizeParty(''), 'O');
  });
});

describe('normalizeRace', () => {
  it('derives margin from raw votes rather than rounded percentages', () => {
    const race = normalizeRace('house', 'PA-07', {
      total: 100000,
      pct_in: 95,
      cands: [
        { n: 'Alice', p: 'DEM', v: 50040, pct: 50.0 },
        { n: 'Bob', p: 'REP', v: 49960, pct: 50.0 },
      ],
    });
    assert.equal(race.leaderParty, 'D');
    assert.ok(Math.abs(race.margin - 0.08) < 1e-9);
    assert.equal(formatMargin(race), '0.08 pts');
    assert.ok(Math.abs(race.twoPartyMargin - 0.08) < 1e-9);
    assert.equal(race.shortLabel, 'PA-07');
    assert.equal(race.label, 'Pennsylvania 7th district');
  });

  it('uses one decimal for margins of 1 point or more', () => {
    const race = normalizeRace('senate', 'GA', {
      total: 100000,
      cands: [
        { n: 'Alice', p: 'D', v: 52000 },
        { n: 'Bob', p: 'R', v: 48000 },
      ],
    });
    assert.equal(formatMargin(race), '4.0 pts');
  });
});

describe('compareRace', () => {
  it('computes two-party swing and marks redistricted House states', () => {
    const prior = normalizeRace('house', 'NC-01', {
      total: 200000,
      pct_in: 100,
      cands: [
        { n: 'Dem24', p: 'D', v: 104000 },
        { n: 'Rep24', p: 'R', v: 96000 },
      ],
    });
    const current = normalizeRace('house', 'NC-01', {
      total: 180000,
      pct_in: 90,
      cands: [
        { n: 'Dem26', p: 'D', v: 99000 },
        { n: 'Rep26', p: 'R', v: 81000 },
      ],
    });
    const compared = compareRace(current, prior);
    assert.ok(compared);
    assert.ok(Math.abs(compared.before - 4) < 1e-9);
    assert.ok(Math.abs(compared.current - 10) < 1e-9);
    assert.ok(Math.abs(compared.swing - 6) < 1e-9);
    assert.equal(compared.redistricted, true);
  });

  it('returns null when either year is uncontested or lacks two-party votes', () => {
    const oneParty24 = normalizeRace('house', 'CA-12', {
      total: 100000,
      cands: [
        { n: 'Dem A', p: 'D', v: 60000 },
        { n: 'Dem B', p: 'D', v: 40000 },
      ],
    });
    const twoParty26 = normalizeRace('house', 'CA-12', {
      total: 100000,
      cands: [
        { n: 'Dem A', p: 'D', v: 55000 },
        { n: 'Rep A', p: 'R', v: 45000 },
      ],
    });
    assert.equal(compareRace(twoParty26, oneParty24), null);
  });
});

describe('closestRaces', () => {
  it('excludes ties, low-reporting, and low-vote races and sorts by tightest margin', () => {
    const tie = normalizeRace('house', 'AZ-01', {
      total: 50000,
      pct_in: 80,
      cands: [{ n: 'A', p: 'D', v: 25000 }, { n: 'B', p: 'R', v: 25000 }],
    });
    const close = normalizeRace('house', 'AZ-02', {
      total: 50000,
      pct_in: 80,
      cands: [{ n: 'A', p: 'D', v: 25100 }, { n: 'B', p: 'R', v: 24900 }],
    });
    const wider = normalizeRace('house', 'AZ-03', {
      total: 50000,
      pct_in: 80,
      cands: [{ n: 'A', p: 'R', v: 26000 }, { n: 'B', p: 'D', v: 24000 }],
    });
    const tooEarly = normalizeRace('house', 'AZ-04', {
      total: 50000,
      pct_in: 2,
      cands: [{ n: 'A', p: 'D', v: 25010 }, { n: 'B', p: 'R', v: 24990 }],
    });

    const result = closestRaces([tie, wider, tooEarly, close]);
    assert.deepEqual(result.map((r) => r.key), ['AZ-02', 'AZ-03']);
  });
});

describe('buildPushbuildFeeds', () => {
  it('classifies federal and governor contests and skips state legislature and test feeds', () => {
    const feeds = buildPushbuildFeeds({
      states: [
        {
          state: 'VA',
          data: {
            state: 'VA',
            updated: '2026-11-04T03:00:00Z',
            contests: [
              { name: 'United States Senator', total: 1000, reporting: [50, 100], cands: [['A', 'DEM', 600, 60], ['B', 'REP', 400, 40]] },
              { name: 'Governor', total: 1000, reporting: [50, 100], cands: [['C', 'REP', 550, 55], ['D', 'DEM', 450, 45]] },
              { name: 'Representative in Congress, Seventh District', total: 500, reporting: [25, 100], cands: [['E', 'DEM', 300, 60], ['F', 'REP', 200, 40]] },
              { name: 'State Senator District 12', total: 500, reporting: [100, 100], cands: [['G', 'DEM', 300, 60]] },
            ],
          },
        },
        {
          state: 'VT',
          data: {
            state: 'VT',
            updated: '2026-11-04T03:00:00Z',
            contests: [
              { name: 'U.S. Representative', total: 400, reporting: [40, 100], cands: [['H', 'DEM', 250, 62.5], ['I', 'REP', 150, 37.5]] },
            ],
          },
        },
        {
          state: 'TX',
          data: {
            state: 'TX',
            test: true,
            contests: [
              { name: 'U.S. Senator', total: 999999, cands: [['Test', 'D', 999999, 100]] },
            ],
          },
        },
      ],
    }, 2026);

    assert.deepEqual(feeds.senate.races.map((r) => r.key), ['VA']);
    assert.deepEqual(feeds.governor.races.map((r) => r.key), ['VA']);
    assert.deepEqual(feeds.house.races.map((r) => r.key), ['VA-07', 'VT-00']);
  });
});

describe('mergeOfficeFeeds & sortRaces', () => {
  it('picks the more complete race count and preserves both contributing sources', () => {
    const raceA = normalizeRace('senate', 'MI', {
      total: 10000,
      pct_in: 10,
      cands: [{ n: 'Dem', p: 'D', v: 5500 }, { n: 'Rep', p: 'R', v: 4500 }],
    }, { sourceId: 'openamerica', sourceLabel: 'OpenAmerica', sourceUpdatedAt: '2026-11-04T02:00:00Z' });
    const raceB = normalizeRace('senate', 'MI', {
      total: 50000,
      pct_in: 50,
      cands: [{ n: 'Dem', p: 'D', v: 26000 }, { n: 'Rep', p: 'R', v: 24000 }],
    }, { sourceId: 'pushbuild', sourceLabel: 'Pushbuild', sourceUpdatedAt: '2026-11-04T02:05:00Z' });

    const merged = mergeOfficeFeeds('senate', 2026, [
      { live: true, races: [raceA], as_of: '2026-11-04T02:00:00Z' },
      { live: true, races: [raceB], as_of: '2026-11-04T02:05:00Z' },
    ]);

    assert.equal(merged.races.length, 1);
    assert.equal(merged.races[0].total, 50000);
    assert.equal(merged.races[0].sourceId, 'pushbuild');
    assert.equal(merged.races[0].sources.length, 2);
    assert.deepEqual(leadingCounts(merged.races), { D: 1, R: 0, other: 0, none: 0 });
  });

  it('sorts races by votes and closest margin', () => {
    const r1 = normalizeRace('senate', 'OH', {
      total: 100000,
      cands: [{ n: 'A', p: 'R', v: 55000 }, { n: 'B', p: 'D', v: 45000 }],
    });
    const r2 = normalizeRace('senate', 'MI', {
      total: 80000,
      cands: [{ n: 'A', p: 'D', v: 40400 }, { n: 'B', p: 'R', v: 39600 }],
    });
    assert.deepEqual(sortRaces([r1, r2], 'closest').map((r) => r.key), ['MI', 'OH']);
    assert.deepEqual(sortRaces([r2, r1], 'votes').map((r) => r.key), ['OH', 'MI']);
  });
});
