import {
  AVATAR_MAX_BYTES,
  avatarObjectPath,
  base64ToBytes,
  centerSquareCrop,
  validateAvatarSource,
  validateAvatarUpload,
} from '../avatar';
import { displayNameSchema, normalizeDisplayName } from '../displayName';
import {
  canEditOwnName,
  canRenameMember,
  canReviewChangeRequests,
  type MemberRef,
} from '../permissions';

const owner: MemberRef = { membershipId: 'o', role: 'owner', locationId: null };
const coOwner: MemberRef = { membershipId: 'o2', role: 'owner', locationId: null };
const managerA1: MemberRef = { membershipId: 'm1', role: 'manager', locationId: 'A1' };
const managerAll: MemberRef = { membershipId: 'mAll', role: 'manager', locationId: null };
const employeeA1: MemberRef = { membershipId: 'e1', role: 'employee', locationId: 'A1' };
const employeeA2: MemberRef = { membershipId: 'e2', role: 'employee', locationId: 'A2' };

describe('canEditOwnName', () => {
  it('lets owners, managers and people still registering edit their name', () => {
    expect(canEditOwnName('owner')).toBe(true);
    expect(canEditOwnName('manager')).toBe(true);
    expect(canEditOwnName(null)).toBe(true);
  });
  it('locks the name for employees', () => {
    expect(canEditOwnName('employee')).toBe(false);
  });
});

describe('canRenameMember', () => {
  it('owner renames managers and employees, not owners or themselves', () => {
    expect(canRenameMember(owner, managerA1)).toBe(true);
    expect(canRenameMember(owner, employeeA2)).toBe(true);
    expect(canRenameMember(owner, coOwner)).toBe(false);
    expect(canRenameMember(owner, owner)).toBe(false);
  });
  it('manager renames employees in scope only', () => {
    expect(canRenameMember(managerA1, employeeA1)).toBe(true);
    expect(canRenameMember(managerA1, employeeA2)).toBe(false);
    expect(canRenameMember(managerAll, employeeA2)).toBe(true);
    expect(canRenameMember(managerA1, managerAll)).toBe(false);
    expect(canRenameMember(managerA1, owner)).toBe(false);
  });
  it('employees rename nobody', () => {
    expect(canRenameMember(employeeA1, employeeA2)).toBe(false);
    expect(canRenameMember(employeeA1, employeeA1)).toBe(false);
  });
  it('only owners and managers review requests', () => {
    expect(canReviewChangeRequests('owner')).toBe(true);
    expect(canReviewChangeRequests('manager')).toBe(true);
    expect(canReviewChangeRequests('employee')).toBe(false);
  });
});

describe('display names', () => {
  it('trims and collapses whitespace like the database', () => {
    expect(normalizeDisplayName('  Anna   Maria  Huber ')).toBe('Anna Maria Huber');
    expect(displayNameSchema.parse('  Sam  ')).toBe('Sam');
  });
  it('rejects blank, too long and control characters', () => {
    expect(displayNameSchema.safeParse('   ').success).toBe(false);
    expect(displayNameSchema.safeParse('x'.repeat(201)).success).toBe(false);
    expect(displayNameSchema.safeParse('A\u0000B').success).toBe(false);
    expect(displayNameSchema.safeParse('x'.repeat(200)).success).toBe(true);
  });
});

describe('avatar rules', () => {
  it('accepts common photo formats from the picker, including HEIC', () => {
    expect(validateAvatarSource({ mimeType: 'image/jpeg', fileSize: 1000 })).toBeNull();
    expect(validateAvatarSource({ mimeType: 'image/heic' })).toBeNull();
    expect(validateAvatarSource({ mimeType: null })).toBeNull();
    expect(validateAvatarSource({ mimeType: 'image/gif' })).toBe('unsupportedType');
    expect(validateAvatarSource({ mimeType: 'application/pdf' })).toBe('unsupportedType');
    expect(validateAvatarSource({ mimeType: 'image/png', fileSize: 30 * 1024 * 1024 })).toBe(
      'tooLarge',
    );
  });
  it('uploads only JPEG/PNG/WebP up to 2 MB', () => {
    expect(validateAvatarUpload({ mimeType: 'image/jpeg', byteLength: 1000 })).toBeNull();
    expect(
      validateAvatarUpload({ mimeType: 'image/webp', byteLength: AVATAR_MAX_BYTES }),
    ).toBeNull();
    expect(validateAvatarUpload({ mimeType: 'image/heic', byteLength: 1000 })).toBe(
      'unsupportedType',
    );
    expect(validateAvatarUpload({ mimeType: 'image/png', byteLength: AVATAR_MAX_BYTES + 1 })).toBe(
      'tooLarge',
    );
    expect(validateAvatarUpload({ mimeType: 'image/png', byteLength: 0 })).toBe('tooLarge');
  });
  it('builds object paths inside the user folder', () => {
    expect(avatarObjectPath('user-1', 'file-1', 'image/jpeg')).toBe('user-1/file-1.jpg');
    expect(avatarObjectPath('user-1', 'file-1', 'image/webp')).toBe('user-1/file-1.webp');
  });
  it('crops the centred square', () => {
    expect(centerSquareCrop(400, 300)).toEqual({
      originX: 50,
      originY: 0,
      width: 300,
      height: 300,
    });
    expect(centerSquareCrop(300, 500)).toEqual({
      originX: 0,
      originY: 100,
      width: 300,
      height: 300,
    });
  });
  it('decodes base64 and data URLs', () => {
    expect(Array.from(base64ToBytes('AQID'))).toEqual([1, 2, 3]);
    expect(Array.from(base64ToBytes('data:image/jpeg;base64,AQID'))).toEqual([1, 2, 3]);
  });
});
