/**
 * AdminService.search — SQL shape of the free-text payment search.
 *
 * `search()` matches a query against several columns with OR, and separately
 * requires the row not be a pre-checkout `pending` placeholder. In SQL, AND
 * binds tighter than OR, and TypeORM concatenates conditions without
 * parentheses unless you hand it a Brackets — so a trailing `.orWhere()` after
 * `.andWhere('status != pending')` escapes the status filter entirely.
 *
 * That is not theoretical: `GET /payments/my-transactions` calls search() with
 * the caller's own numeric user id, so the OR branches are exactly the ones a
 * real user hits, and pending placeholders would surface in their transaction
 * history.
 *
 * These tests build the real query against real entity metadata (no database —
 * `buildMetadatas()` gives TypeORM everything it needs to emit SQL offline) and
 * assert on the emitted WHERE clause.
 */

import 'reflect-metadata';
import {
  PaddlePayment,
  StripePayment,
  TelegramStarsPayment,
  WhopPayment,
  YookassaPayment,
} from '@workspace/database';
import type { ObjectLiteral, Repository, SelectQueryBuilder } from 'typeorm';
import { DataSource, IsNull, Not } from 'typeorm';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { AdminService } from './admin.service';

const ENTITIES = [YookassaPayment, TelegramStarsPayment, StripePayment, PaddlePayment, WhopPayment];

let dataSource: DataSource;

beforeAll(async () => {
  dataSource = new DataSource({ type: 'postgres', entities: ENTITIES });
  // initialize() would open a TCP connection; buildMetadatas() is the part that
  // makes the builder able to emit SQL, and it needs no server. It is protected
  // on DataSource, hence the narrow cast rather than a blanket any.
  await (dataSource as unknown as { buildMetadatas(): Promise<void> }).buildMetadatas();
});

/**
 * Runs a search and returns the WHERE clause each provider's query produced,
 * keyed by entity. Nothing touches a database: getMany is stubbed out and the
 * builder is interrogated for its SQL afterwards.
 */
async function whereClausesFor(query: string): Promise<Record<string, string>> {
  return (await runSearch(query)).clauses;
}

/** As `whereClausesFor`, but also returns the bound parameters per entity. */
async function runSearch(
  query: string,
  findByEmail: (email: string) => Promise<number | null> = async () => null,
): Promise<{ clauses: Record<string, string>; parameters: Record<string, ObjectLiteral> }> {
  const clauses: Record<string, string> = {};
  const parameters: Record<string, ObjectLiteral> = {};

  const repoFor = <T extends ObjectLiteral>(entity: new () => T): Repository<T> =>
    ({
      createQueryBuilder: (alias: string) => {
        const qb = dataSource.createQueryBuilder(entity, alias) as SelectQueryBuilder<T>;
        qb.getMany = async () => {
          clauses[entity.name] = qb.getSql().split(' WHERE ')[1]?.split(' ORDER BY ')[0].trim();
          parameters[entity.name] = qb.getParameters();
          return [];
        };
        return qb;
      },
    }) as unknown as Repository<T>;

  const service = new AdminService(
    repoFor(YookassaPayment),
    repoFor(TelegramStarsPayment),
    repoFor(StripePayment),
    repoFor(PaddlePayment),
    repoFor(WhopPayment),
    { findByEmail } as never,
  );

  await service.search(query);
  return { clauses, parameters };
}

/** The trailing ` AND "p"."status" NOT IN ($n, $m)` conjunct, anchored to the end. */
const STATUS_TAIL = /\s*AND\s*"p"\."status" NOT IN \((?:\$\d+(?:, )?)+\)$/;

/**
 * Everything before the status tail, with CAST(...) calls flattened to a bare
 * placeholder. The tests below assert on where the OR group's brackets close,
 * so a cast's own closing paren would read as one.
 */
const orGroupOf = (where: string) =>
  where.replace(STATUS_TAIL, '').replace(/CAST\([^()]*\)/g, '$CAST');

describe('AdminService.search — the pending filter must survive every OR branch', () => {
  const providers = [
    ['YookassaPayment', YookassaPayment.name],
    ['TelegramStarsPayment', TelegramStarsPayment.name],
    ['StripePayment', StripePayment.name],
    ['PaddlePayment', PaddlePayment.name],
    ['WhopPayment', WhopPayment.name],
  ] as const;

  it.each(providers)('%s keeps the status check outside the OR group', async (_label, key) => {
    const where = (await whereClausesFor('4821'))[key];

    // The status predicate is the final conjunct, applied to the whole group…
    expect(where).toMatch(new RegExp(`\\)${STATUS_TAIL.source}`));
    // …and no OR alternative may sit outside those brackets.
    expect(orGroupOf(where)).not.toMatch(/\)\s*OR\s/);
  });

  it.each(providers)('%s still filters on status for a text query', async (_label, key) => {
    const where = (await whereClausesFor('pay_abc'))[key];

    expect(where).toMatch(STATUS_TAIL);
    expect(orGroupOf(where)).not.toMatch(/\)\s*OR\s/);
  });

  it('matches a numeric query against paymentId, userId and telegramId', async () => {
    const where = (await whereClausesFor('4821')).YookassaPayment;

    expect(where).toBe(
      '("p"."id" = $1 OR "p"."userId" = CAST($2 AS bigint) OR ' +
        '"p"."telegramId" = CAST($2 AS bigint)) AND "p"."status" NOT IN ($3, $4)',
    );
  });

  it('omits the numeric branches entirely for a non-numeric query', async () => {
    const where = (await whereClausesFor('pay_abc')).YookassaPayment;

    expect(where).toBe('("p"."id" = $1) AND "p"."status" NOT IN ($2, $3)');
    expect(where).not.toContain('userId');
    expect(where).not.toContain('telegramId');
  });

  it('never compares the int userId column against a non-numeric query', async () => {
    // userId became an int column in panel v3; a text comparison is a Postgres
    // type error, not a miss.
    for (const where of Object.values(await whereClausesFor('pay_abc'))) {
      expect(where).not.toContain('"p"."userId"');
    }
  });

  it('treats a blank query as non-numeric rather than as zero', async () => {
    // Number('') is 0, which would silently search for user 0 on every blank query.
    const where = (await whereClausesFor('   ')).YookassaPayment;

    expect(where).not.toContain('userId');
  });
});

describe('AdminService.search — numeric branches must not be pinned to int32', () => {
  /**
   * `userId` (int) and `telegramId` (bigint) share one parameter. Postgres
   * resolves an untyped parameter once, from its first use, so an uncast `$n`
   * becomes `integer` at the userId branch — and every modern Telegram id is
   * above 2^31, so the whole search then dies with "value out of range for
   * type integer" before a single row is read.
   */
  it('casts the numeric parameter to bigint on every numeric column', async () => {
    for (const where of Object.values(await whereClausesFor('7123456789'))) {
      const numericBranches =
        where.match(/"p"\."(?:userId|telegramId)" = \S+(?: AS bigint\))?/g) ?? [];

      expect(numericBranches.length).toBeGreaterThan(0);
      for (const branch of numericBranches) {
        expect(branch).toMatch(/= CAST\(\$\d+ AS bigint\)$/);
      }
    }
  });
});

describe('AdminService.search — unsettled placeholder rows are never returned', () => {
  /**
   * A Stripe purchase writes two rows. `checkout.session.completed` marks the
   * session row `completed` with a null paidAt, and the money only lands later
   * on `invoice.payment_succeeded`, which writes a separate `paid` row. Both
   * carry the same userId, so leaving `completed` in put one purchase in the
   * caller's history twice — once as a transaction that never settled.
   */
  it.each(['4821', 'pay_abc'])('excludes both pending and completed for %s', async (query) => {
    const { clauses, parameters } = await runSearch(query);

    for (const key of Object.keys(clauses)) {
      const bound = Object.values(parameters[key]).flat();

      expect(bound).toContain('pending');
      expect(bound).toContain('completed');
    }
  });
});

describe('AdminService — Whop payments', () => {
  const whopRow = (overrides: Partial<WhopPayment> = {}): WhopPayment => ({
    id: 'pay_1',
    userId: 4821,
    customer: 'user_1',
    membershipId: 'mem_1',
    amount: 5.99,
    currency: 'EUR',
    status: 'paid',
    createdAt: new Date('2026-09-01T10:00:00Z'),
    updatedAt: new Date('2026-09-01T10:00:00Z'),
    paidAt: new Date('2026-09-01T10:00:00Z'),
    ...overrides,
  });

  /** Every provider empty except Whop, which answers with `rows` / `whopExists`. */
  const serviceWith = ({
    rows = [],
    whopExists = false,
  }: {
    rows?: WhopPayment[];
    whopExists?: boolean;
  }) => {
    const repo = (answer: { rows: unknown[]; exists: boolean }) => {
      const qb = {
        where: () => qb,
        andWhere: () => qb,
        orderBy: () => qb,
        getMany: async () => answer.rows,
      };
      return { createQueryBuilder: () => qb, exists: vi.fn().mockResolvedValue(answer.exists) };
    };
    const empty = () => repo({ rows: [], exists: false });
    const whopRepo = repo({ rows, exists: whopExists });
    const service = new AdminService(
      empty() as never,
      empty() as never,
      empty() as never,
      empty() as never,
      whopRepo as never,
      { findByEmail: vi.fn() } as never,
    );
    return { service, whopRepo };
  };

  it('lists a Whop payment as a subscription, with its amount and currency', async () => {
    const { service } = serviceWith({ rows: [whopRow()] });

    await expect(service.search('4821')).resolves.toEqual([
      {
        paymentId: 'pay_1',
        provider: 'whop',
        userId: 4821,
        telegramId: null,
        status: 'paid',
        purpose: 'subscription',
        amount: '5.99',
        currency: 'EUR',
        selectedPeriod: 0,
        createdAt: new Date('2026-09-01T10:00:00Z'),
        paidAt: new Date('2026-09-01T10:00:00Z'),
      },
    ]);
  });

  it('leaves amount and currency out for a Whop row that never recorded them', async () => {
    const { service } = serviceWith({
      rows: [whopRow({ amount: null, currency: null, userId: null })],
    });

    const [result] = await service.search('pay_1');

    expect(result).toMatchObject({ userId: 0, amount: undefined, currency: undefined });
  });

  it('counts a settled Whop payment as having paid', async () => {
    const { service, whopRepo } = serviceWith({ whopExists: true });

    await expect(service.hasEverPaid(4821)).resolves.toBe(true);
    expect(whopRepo.exists).toHaveBeenCalledWith({
      where: { userId: 4821, paidAt: Not(IsNull()) },
    });
  });

  it('does not count a user with no settled payment anywhere', async () => {
    const { service } = serviceWith({ whopExists: false });

    await expect(service.hasEverPaid(4821)).resolves.toBe(false);
  });
});

/**
 * AdminService.isFirstPayment — whether a payment is the user's first paid
 * subscription, so the checkout reports only new customers to Google Ads.
 * Only YooKassa and Whop payments count as having paid before.
 */
describe('AdminService.isFirstPayment', () => {
  const serviceWith = ({
    payer = 4821 as number | null,
    found = true,
    yookassaPaidBefore = false,
    whopPaidBefore = false,
  }: {
    payer?: number | null;
    found?: boolean;
    yookassaPaidBefore?: boolean;
    whopPaidBefore?: boolean;
  }) => {
    const repo = (exists: boolean) => ({
      exists: vi.fn().mockResolvedValue(exists),
      findOneBy: vi.fn().mockResolvedValue(found ? { id: 'pay_1', userId: payer } : null),
    });
    const yookassaRepo = repo(yookassaPaidBefore);
    const whopRepo = repo(whopPaidBefore);
    const otherRepos = [repo(true), repo(true), repo(true)];
    const service = new AdminService(
      yookassaRepo as never,
      otherRepos[0] as never,
      otherRepos[1] as never,
      otherRepos[2] as never,
      whopRepo as never,
      { findByEmail: vi.fn() } as never,
    );
    return { service, yookassaRepo, whopRepo, otherRepos };
  };

  it.each([
    'yookassa',
    'whop',
  ] as const)('is the first %s payment of a user with no other paid YooKassa or Whop payment', async (provider) => {
    const { service } = serviceWith({});

    await expect(service.isFirstPayment({ provider, paymentId: 'pay_1' })).resolves.toBe(true);
  });

  it.each([
    ['YooKassa', { yookassaPaidBefore: true }],
    ['Whop', { whopPaidBefore: true }],
  ])('is not the first payment when the user already paid through %s', async (_, paidBefore) => {
    const { service } = serviceWith(paidBefore);

    await expect(service.isFirstPayment({ provider: 'whop', paymentId: 'pay_1' })).resolves.toBe(
      false,
    );
  });

  it.each([
    ['is unknown', { found: false }],
    ['has no user yet', { payer: null }],
  ])('is not reported as a first payment when the payment %s', async (_, state) => {
    const { service } = serviceWith(state);

    await expect(
      service.isFirstPayment({ provider: 'yookassa', paymentId: 'pay_1' }),
    ).resolves.toBe(false);
  });

  it.each([
    'yookassa',
    'whop',
  ] as const)('finds the payer of a %s payment from its own table', async (provider) => {
    const { service, yookassaRepo, whopRepo } = serviceWith({});

    await service.isFirstPayment({ provider, paymentId: 'pay_1' });

    const [own, other] =
      provider === 'yookassa' ? [yookassaRepo, whopRepo] : [whopRepo, yookassaRepo];
    expect(own.findOneBy).toHaveBeenCalledWith({ id: 'pay_1' });
    expect(other.findOneBy).not.toHaveBeenCalled();
  });

  it('looks for other paid subscriptions of the payer only, leaving out the payment itself', async () => {
    const { service, yookassaRepo, whopRepo } = serviceWith({});

    await service.isFirstPayment({ provider: 'yookassa', paymentId: 'pay_1' });

    expect(yookassaRepo.exists).toHaveBeenCalledWith({
      where: { userId: 4821, purpose: 'subscription', paidAt: Not(IsNull()), id: Not('pay_1') },
    });
    expect(whopRepo.exists).toHaveBeenCalledWith({
      where: { userId: 4821, paidAt: Not(IsNull()), id: Not('pay_1') },
    });
  });

  it('ignores payments through Paddle, Stripe and Telegram Stars', async () => {
    const { service, otherRepos } = serviceWith({});

    await expect(service.isFirstPayment({ provider: 'whop', paymentId: 'pay_1' })).resolves.toBe(
      true,
    );
    for (const repo of otherRepos) expect(repo.exists).not.toHaveBeenCalled();
  });
});

describe('AdminService.search — by email', () => {
  it('searches the payments of the user the email belongs to', async () => {
    const findByEmail = vi.fn().mockResolvedValue(4821);

    const { parameters } = await runSearch('Jane@Example.com', findByEmail);

    expect(findByEmail).toHaveBeenCalledWith('Jane@Example.com');
    expect(parameters.YookassaPayment.numQ).toBe(4821);
    expect(parameters.WhopPayment.numQ).toBe(4821);
  });

  it('finds nothing, and queries no provider, when no user has that email', async () => {
    const { clauses } = await runSearch('nobody@example.com', async () => null);

    expect(clauses).toEqual({});
  });

  it('does not look up an email for a query that is not one', async () => {
    const findByEmail = vi.fn();

    await runSearch('pay_abc', findByEmail);

    expect(findByEmail).not.toHaveBeenCalled();
  });
});

/**
 * AdminService.paidUserIds — every user with a settled subscription payment,
 * so a broadcast can leave paying customers out of a trial-only audience.
 * Counts the same providers as `hasEverPaid`, plus Paddle: a Paddle payer has
 * paid, and mistaking them for a trial user would send them a trial message.
 */
describe('AdminService.paidUserIds', () => {
  const serviceWith = (paid: {
    yookassa?: Array<number | null>;
    stars?: Array<number | null>;
    stripe?: Array<number | null>;
    paddle?: Array<number | null>;
    whop?: Array<number | null>;
  }) => {
    const repo = (userIds: Array<number | null> = []) => ({
      find: vi.fn().mockResolvedValue(userIds.map((userId) => ({ userId }))),
    });
    const repos = {
      yookassa: repo(paid.yookassa),
      stars: repo(paid.stars),
      stripe: repo(paid.stripe),
      paddle: repo(paid.paddle),
      whop: repo(paid.whop),
    };
    const service = new AdminService(
      repos.yookassa as never,
      repos.stars as never,
      repos.stripe as never,
      repos.paddle as never,
      repos.whop as never,
      { findByEmail: vi.fn() } as never,
    );
    return { service, repos };
  };

  it('lists payers from every provider once each', async () => {
    const { service } = serviceWith({
      yookassa: [1, 2],
      stars: [3],
      stripe: [2],
      paddle: [4],
      whop: [5, 1],
    });

    const ids = await service.paidUserIds();

    expect([...ids].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5]);
  });

  it('ignores payments with no payer yet', async () => {
    const { service } = serviceWith({ yookassa: [null, 7] });

    await expect(service.paidUserIds()).resolves.toEqual([7]);
  });

  it('only counts settled subscription payments', async () => {
    const { service, repos } = serviceWith({});

    await service.paidUserIds();

    const settled = { purpose: 'subscription', paidAt: Not(IsNull()) };
    expect(repos.yookassa.find).toHaveBeenCalledWith({ select: { userId: true }, where: settled });
    expect(repos.stars.find).toHaveBeenCalledWith({ select: { userId: true }, where: settled });
    expect(repos.stripe.find).toHaveBeenCalledWith({ select: { userId: true }, where: settled });
    expect(repos.paddle.find).toHaveBeenCalledWith({ select: { userId: true }, where: settled });
    expect(repos.whop.find).toHaveBeenCalledWith({
      select: { userId: true },
      where: { paidAt: Not(IsNull()) },
    });
  });

  it('is empty when nobody has paid', async () => {
    const { service } = serviceWith({});

    await expect(service.paidUserIds()).resolves.toEqual([]);
  });
});
