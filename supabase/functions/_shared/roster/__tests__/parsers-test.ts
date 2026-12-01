import { detectWeekStart, isoWeekStart, parseDate } from '../dates.ts';
import { matchName, nameScore, normalizeName } from '../names.ts';
import { isOffDayText, parseBreak, parseTimeRanges } from '../times.ts';

const REF = '2026-11-25';

describe('parseDate', () => {
  it.each([
    ['30.11.2026', '2026-11-30', false],
    ['1.12.26', '2026-12-01', false],
    ['2026-12-02', '2026-12-02', false],
    ['Do, 3. Dezember 2026', '2026-12-03', false],
    ['Fri Dec 4, 2026', '2026-12-04', false],
    ['05/12/2026', '2026-12-05', false],
    ['1 Dec 2026', '2026-12-01', false],
    ['So 6.12.', '2026-12-06', true],
  ])('parses %s', (text, date, inferred) => {
    expect(parseDate(text, { reference: REF })).toMatchObject({ date, yearInferred: inferred });
  });

  it('infers the year closest to the reference date (December roster read in January)', () => {
    expect(parseDate('28.12.', { reference: '2027-01-03' })?.date).toBe('2026-12-28');
  });

  it('uses the roster year when known', () => {
    expect(parseDate('01.12.', { reference: REF, year: 2027 })?.date).toBe('2027-12-01');
  });

  it('reports the weekday written next to the date', () => {
    expect(parseDate('Di 02.12.2026', { reference: REF })?.statedWeekday).toBe(2);
  });

  it('rejects impossible dates and non-dates', () => {
    expect(parseDate('31.02.2026', { reference: REF })).toBeNull();
    expect(parseDate('08:00-16:30', { reference: REF })).toBeNull();
  });
});

describe('detectWeekStart', () => {
  it.each([
    ['Dienstplan – KW 49 / 2026', '2026-11-30'],
    ['Woche 49/2026', '2026-11-30'],
    ['Woche 30.11.2026 – 06.12.2026', '2026-11-30'],
    ['Schichtplan Service – KW 49 2026', '2026-11-30'],
    ['Week 1 2027', '2027-01-04'],
  ])('%s → %s', (text, monday) => {
    expect(detectWeekStart(text, REF)).toBe(monday);
  });

  it('computes ISO week starts', () => {
    expect(isoWeekStart(2026, 1)).toBe('2025-12-29');
  });
});

describe('parseTimeRanges', () => {
  it.each([
    ['08:00-16:30', '08:00', '16:30', false],
    ['8:00 – 16:30', '08:00', '16:30', false],
    ['06.00 bis 14.30 Uhr', '06:00', '14:30', false],
    ['22:00-06:00', '22:00', '06:00', true],
    ['20-4', '20:00', '04:00', true],
    ['8h00-16h30', '08:00', '16:30', false],
  ])('%s', (text, start, end, overnight) => {
    expect(parseTimeRanges(text)).toMatchObject([{ start, end, overnight }]);
  });

  it('finds split shifts in one cell', () => {
    expect(parseTimeRanges('08:00-12:00 / 17:00-21:00').map((r) => [r.start, r.end])).toEqual([
      ['08:00', '12:00'],
      ['17:00', '21:00'],
    ]);
  });

  it('does not mistake breaks or dates for shifts', () => {
    expect(parseTimeRanges('Pause 12:00-12:30')).toEqual([]);
    expect(parseTimeRanges('30.11.2026')).toEqual([]);
    expect(parseTimeRanges('20:00-04:00 Pause 02:00-02:30')).toHaveLength(1);
  });

  it('marks hour-only ranges as less certain', () => {
    expect(parseTimeRanges('20-4')[0]!.certainty).toBeLessThan(1);
  });
});

describe('parseBreak', () => {
  it.each([
    ['P30', 30],
    ['P 30', 30],
    ['Pause 30 min', 30],
    ['30 min Pause', 30],
    ['Pause 0,5 h', 30],
    ['P 0:30', 30],
    ['Break 45', 45],
    ["(30')", 30],
    ['ohne Pause', 0],
  ])('%s → %i minutes', (text, minutes) => {
    expect(parseBreak(text)?.minutes).toBe(minutes);
  });

  it('keeps explicit break times', () => {
    expect(parseBreak('20:00-04:00 Pause 02:00-02:30')).toEqual({
      minutes: 30,
      start: '02:00',
      end: '02:30',
    });
  });

  it('returns null when nothing is said about breaks', () => {
    expect(parseBreak('08:00-16:30')).toBeNull();
  });

  it('recognises days off', () => {
    expect(['frei', 'Urlaub', 'K', '-', 'off'].every(isOffDayText)).toBe(true);
    expect(isOffDayText('08:00-16:00')).toBe(false);
  });
});

describe('name matching', () => {
  const members = [
    { membershipId: 'anna', name: 'Anna Huber' },
    { membershipId: 'hofer', name: 'Anna Hofer' },
    { membershipId: 'thomas', name: 'Thomas Berger' },
    { membershipId: 'tobias', name: 'Tobias Berger' },
    { membershipId: 'elif', name: 'Elif Yılmaz' },
    { membershipId: 'jurgen', name: 'Jürgen Gruber' },
  ];

  it('normalises accents and umlauts', () => {
    expect(normalizeName('Jürgen  GRUBER')).toBe('juergen gruber');
    expect(nameScore('Juergen Gruber', 'Jürgen Gruber')).toBe(1);
    expect(nameScore('Elif Yilmaz', 'Elif Yılmaz')).toBeGreaterThan(0.9);
  });

  it('matches exact, reversed and typo names', () => {
    expect(matchName('Anna Huber', members)).toMatchObject({ membershipId: 'anna', exact: true });
    expect(matchName('Huber, Anna', members)).toMatchObject({ membershipId: 'anna' });
    expect(matchName('Anna Hubr', members).membershipId).toBe('anna');
  });

  it('never guesses between similar people', () => {
    const t = matchName('T. Berger', members);
    expect(t).toMatchObject({ membershipId: null, ambiguous: true });
    expect(t.candidates.map((c) => c.membershipId).sort()).toEqual(['thomas', 'tobias']);
    expect(matchName('Anna H.', members)).toMatchObject({ membershipId: null, ambiguous: true });
  });

  it('leaves unknown people unmatched', () => {
    expect(matchName('Karl Neumann', members)).toMatchObject({
      membershipId: null,
      ambiguous: false,
    });
  });
});
