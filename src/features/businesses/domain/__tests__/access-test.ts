import { decideAccess, pickActiveMembership, type MembershipSummary } from '../access';

const m = (over: Partial<MembershipSummary>): MembershipSummary => ({
  id: 'm',
  role: 'employee',
  businessId: 'b',
  businessName: 'B',
  timezone: 'Europe/Vienna',
  locationId: null,
  locationName: null,
  ...over,
});

const ownerA = m({ id: 'm1', role: 'owner', businessId: 'a', businessName: 'Zeta Café' });
const employeeB = m({ id: 'm2', role: 'employee', businessId: 'b', businessName: 'Alpha Bar' });
const managerC = m({ id: 'm3', role: 'manager', businessId: 'c', businessName: 'Beta Hotel' });

describe('decideAccess', () => {
  it('sends users without memberships to onboarding', () => {
    expect(decideAccess([], null, new Map())).toEqual({ kind: 'noBusiness' });
  });

  it('asks an owner without a location to finish onboarding', () => {
    expect(decideAccess([ownerA], null, new Map())).toEqual({
      kind: 'needsLocation',
      membership: ownerA,
    });
  });

  it('gives owners and managers the manager experience', () => {
    expect(decideAccess([ownerA], null, new Map([['a', 1]]))).toMatchObject({
      kind: 'ready',
      experience: 'manager',
    });
    expect(decideAccess([managerC], null, new Map())).toMatchObject({
      kind: 'ready',
      experience: 'manager',
    });
  });

  it('gives employees the employee experience (even without locations visible)', () => {
    expect(decideAccess([employeeB], null, new Map())).toMatchObject({
      kind: 'ready',
      experience: 'employee',
    });
  });
});

describe('pickActiveMembership (multiple businesses)', () => {
  it('honours the preferred business when the user is still a member', () => {
    expect(pickActiveMembership([ownerA, employeeB, managerC], 'b')).toBe(employeeB);
  });

  it('ignores a stale preference and prefers owned businesses, then by name', () => {
    expect(pickActiveMembership([employeeB, managerC, ownerA], 'gone')).toBe(ownerA);
    expect(pickActiveMembership([managerC, employeeB], null)).toBe(employeeB);
  });

  it('returns null without memberships', () => {
    expect(pickActiveMembership([], 'a')).toBeNull();
  });
});
