import { after, before, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import bcrypt from 'bcrypt';
import { createApp } from '../../src/app.js';
import { connectDatabase, disconnectDatabase } from '../../src/config/database.js';
import { env } from '../../src/config/env.js';
import { ROLES } from '../../src/constants/enums.js';
import { TokenAllocation } from '../../src/models/TokenAllocation.js';
import { User } from '../../src/models/User.js';
import { seedDatabase } from '../../src/scripts/seed.js';

describe('Integration Tests — MongoDB Atlas, Seed & Authentication', () => {
  let server;
  let baseUrl;
  const suffix = Date.now();
  const testMemberEmail = `phase3.member.${suffix}@reachus.local`;
  const testMemberUsername = `phase3_member_${suffix}`;
  const testMemberPassword = 'MemberPass123!';
  let testMemberId;

  before(async () => {
    await connectDatabase();
    await seedDatabase({ env });

    const passwordHash = await bcrypt.hash(testMemberPassword, 10);
    const createdMember = await User.create({
      email: testMemberEmail,
      username: testMemberUsername,
      fullName: 'Phase 3 Test Member',
      passwordHash,
      role: ROLES.MEMBER,
      isActive: true,
    });
    testMemberId = createdMember._id;

    await TokenAllocation.create({
      userId: createdMember._id,
      allocatedTokens: 50_000,
    });

    const app = createApp();
    await new Promise((resolve) => {
      server = app.listen(0, '127.0.0.1', () => {
        const address = server.address();
        baseUrl = `http://127.0.0.1:${address.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    if (testMemberId) {
      await TokenAllocation.deleteOne({ userId: testMemberId }).catch(() => {});
      await User.deleteOne({ _id: testMemberId }).catch(() => {});
    }
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDatabase();
  });

  it('GET /api/health returns MongoDB connectivity status', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    const body = await res.json();
    assert.equal(res.status, 200);
    assert.equal(body.success, true);
    assert.equal(body.data.database, 'connected');
  });

  it('public registration (/api/auth/register) is disabled', async () => {
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: 'hacker@example.com',
        password: 'Password123!',
      }),
    });
    assert.equal(res.status, 404);
  });

  it('seedDatabase is idempotent and seeded ADMIN can log in via email and username', async () => {
    const secondRun = await seedDatabase({ env });
    assert.equal(secondRun.adminCreated, false);
    assert.equal(secondRun.budgetCreated, false);

    const emailLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: env.SEED_ADMIN_EMAIL,
        password: env.SEED_ADMIN_PASSWORD,
      }),
    });
    const emailLoginBody = await emailLoginRes.json();
    assert.equal(emailLoginRes.status, 200);
    assert.equal(emailLoginBody.success, true);
    assert.ok(emailLoginBody.data.accessToken);
    assert.equal(emailLoginBody.data.user.role, ROLES.ADMIN);
    assert.equal('passwordHash' in emailLoginBody.data.user, false);

    const usernameLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: env.SEED_ADMIN_USERNAME,
        password: env.SEED_ADMIN_PASSWORD,
      }),
    });
    assert.equal(usernameLoginRes.status, 200);
  });

  it('rejects invalid credentials and unauthenticated /api/auth/me calls', async () => {
    const badLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: env.SEED_ADMIN_EMAIL,
        password: 'WrongPassword999!',
      }),
    });
    assert.equal(badLoginRes.status, 401);

    const noTokenRes = await fetch(`${baseUrl}/api/auth/me`);
    assert.equal(noTokenRes.status, 401);

    const badTokenRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: 'Bearer not.a.valid.jwt' },
    });
    assert.equal(badTokenRes.status, 401);
  });

  it('authenticated MEMBER can retrieve own profile and password change revokes old tokens', async () => {
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: testMemberEmail,
        password: testMemberPassword,
      }),
    });
    const loginBody = await loginRes.json();
    assert.equal(loginRes.status, 200);
    const initialToken = loginBody.data.accessToken;

    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${initialToken}` },
    });
    const meBody = await meRes.json();
    assert.equal(meRes.status, 200);
    assert.equal(meBody.data.user.email, testMemberEmail);
    assert.equal(meBody.data.user.allocation.allocatedTokens, 50_000);

    const newPassword = 'UpdatedMemberPass456!';
    const changeRes = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${initialToken}`,
      },
      body: JSON.stringify({
        currentPassword: testMemberPassword,
        newPassword,
      }),
    });
    const changeBody = await changeRes.json();
    assert.equal(changeRes.status, 200);
    const rotatedToken = changeBody.data.accessToken;

    const revokedRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${initialToken}` },
    });
    assert.equal(revokedRes.status, 401);

    const newMeRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${rotatedToken}` },
    });
    assert.equal(newMeRes.status, 200);

    await User.updateOne({ _id: testMemberId }, { $set: { isActive: false } });

    const deactivatedMeRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Authorization: `Bearer ${rotatedToken}` },
    });
    assert.equal(deactivatedMeRes.status, 403);

    const deactivatedLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        identifier: testMemberEmail,
        password: newPassword,
      }),
    });
    assert.equal(deactivatedLoginRes.status, 403);
  });
});
