import { describeOverlaps, shortNames, type ShiftOverlap } from '../teamOverlap';

const shift = { id: 's1', startsAt: '2026-12-07T08:00:00Z', endsAt: '2026-12-07T16:00:00Z' };
const overlap = (name: string, from: string, to: string, shiftId = 's1'): ShiftOverlap => ({
  shiftId,
  membershipId: name,
  fullName: name,
  startsAt: `2026-12-07T${from}:00+00:00`,
  endsAt: `2026-12-07T${to}:00+00:00`,
});

describe('describeOverlaps', () => {
  it('classifies and orders colleagues relative to the shift', () => {
    const result = describeOverlaps(shift, [
      overlap('joins', '12:00', '16:00'),
      overlap('within', '10:00', '11:30'),
      overlap('leaves', '08:00', '11:00'),
      overlap('whole', '08:00', '16:00'),
    ]);
    expect(result.map((o) => [o.fullName, o.kind, o.minutes])).toEqual([
      ['whole', 'whole', 480],
      ['leaves', 'leaves', 180],
      ['within', 'within', 90],
      ['joins', 'joins', 240],
    ]);
    expect(result[3]).toMatchObject({ offset: 0.5, length: 0.5 });
  });

  it('ignores other shifts and intervals that only touch the shift', () => {
    expect(
      describeOverlaps(shift, [
        overlap('other', '08:00', '16:00', 's2'),
        overlap('after', '16:00', '18:00'),
      ]),
    ).toEqual([]);
  });

  it('clips intervals that reach beyond the shift', () => {
    expect(describeOverlaps(shift, [overlap('long', '06:00', '18:00')])[0]).toMatchObject({
      kind: 'whole',
      minutes: 480,
      offset: 0,
      length: 1,
    });
  });
});

describe('shortNames', () => {
  it('uses first names and adds a surname initial only when shared', () => {
    const names = shortNames(
      ['Maria Huber', 'Maria Wolf', 'Ben Novak'].map((n) => overlap(n, '08:00', '09:00')),
    );
    expect([...names.values()]).toEqual(['Maria H.', 'Maria W.', 'Ben']);
  });
});
