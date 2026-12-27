import assert from "node:assert/strict";
import test from "node:test";
import { QueryService, type RequestContext, type TransactionStore, type UnitOfWork } from "../src/index.js";

function context(effects: string[]): RequestContext {
  return {
    actorId: "subject_test",
    subjectId: "subject_test",
    clientId: "client_test",
    traceId: "trace_test",
    effects: new Set(effects),
  };
}

test("agent context performs no personal fact query without its read effects", async () => {
  let reads = 0;
  const unit = {
    read: async () => {
      reads++;
      throw new Error("must not read");
    },
  } as unknown as UnitOfWork;
  assert.deepEqual(await new QueryService(unit).agentPersonalContext(context(["agent.run"])), {
    aliases: [],
    mealTemplates: [],
  });
  assert.equal(reads, 0);
});

test("agent context selects only fact kinds authorized for the run", async () => {
  const calls: Array<{ kinds: readonly string[]; templates: boolean }> = [];
  const store = {
    agentPersonalContext: async (_subject: string, kinds: readonly string[], templates: boolean) => {
      calls.push({ kinds, templates });
      return { aliases: [], mealTemplates: [] };
    },
  } as unknown as TransactionStore;
  const unit = {
      read: async <T>(work: (value: TransactionStore) => Promise<T>) => work(store),
    } as unknown as UnitOfWork,
    queries = new QueryService(unit);
  await queries.agentPersonalContext(context(["agent.run", "money.entry.read"]));
  assert.deepEqual(calls.pop(), { kinds: ["merchant", "payment_method"], templates: false });
  await queries.agentPersonalContext(context(["agent.run", "life.meal.read"]));
  assert.deepEqual(calls.pop(), { kinds: ["food", "meal_template"], templates: true });
});

test("money planning rejects impossible months before reading storage", async () => {
  let reads = 0;
  const unit = {
      read: async () => {
        reads++;
        return {};
      },
    } as unknown as UnitOfWork,
    queries = new QueryService(unit);
  await assert.rejects(
    () => queries.moneyPlanning(context(["money.entry.read"]), "2026-13"),
    (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "validation",
  );
  assert.equal(reads, 0);
});

test("health record detail authorizes before looking up provenance", async () => {
  let reads = 0;
  const store = {
      healthRecord: async () => {
        reads++;
        return {
          kind: "measurement",
          fact: {
            id: "health_12345678",
            metric: "weight",
            value: "68.4",
            unit: "kg",
            label: null,
            occurred_on: "2026-09-10",
            occurred_at: null,
            time_zone: "Asia/Shanghai",
            note: null,
            source_id: null,
            raw_id: null,
            group_id: null,
            autofilled: false,
            effective: true,
            revision: 1,
            created_at: "2026-09-10T00:00:00Z",
          },
          source: null,
          raw: null,
        };
      },
    } as unknown as TransactionStore,
    unit = {
      read: async <T>(work: (value: TransactionStore) => Promise<T>) => work(store),
    } as unknown as UnitOfWork,
    queries = new QueryService(unit);
  await assert.rejects(
    () => queries.healthRecord(context([]), "health_12345678"),
    (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "permission_denied",
  );
  assert.equal(reads, 0);
  assert.equal(
    (
      (await queries.healthRecord(context(["health.measurement.read"]), "health_12345678")) as {
        kind: string;
      }
    ).kind,
    "measurement",
  );
  assert.equal(reads, 1);
});

test("sleep insights are owner-scoped and require health read authority", async () => {
  let reads = 0;
  const store = {
    healthSleepNights: async (subject: string, from: string, to: string) => {
      reads++;
      assert.equal(subject, "subject_test");
      assert.equal(from, "2026-09-18");
      assert.equal(to, "2026-09-24");
      return [];
    },
  } as unknown as TransactionStore;
  const unit = {
      read: async <T>(work: (value: TransactionStore) => Promise<T>) => work(store),
    } as unknown as UnitOfWork,
    queries = new QueryService(unit);
  await assert.rejects(
    () => queries.healthSleepInsights(context([]), { to: "2026-09-24", days: 7 }),
    (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "permission_denied",
  );
  assert.equal(reads, 0);
  const result = await queries.healthSleepInsights(context(["health.measurement.read"]), {
    to: "2026-09-24",
    days: 7,
  });
  assert.equal(result.nights, 0);
  assert.equal(result.average_bedtime, null);
  assert.equal(reads, 1);
});

test("food catalog authorizes and validates before storage", async () => {
  let reads = 0;
  const store = {
      foodCatalog: async () => {
        reads++;
        return { foods: [], recipes: [], as_of: "2026-09-10T00:00:00Z" };
      },
    } as unknown as TransactionStore,
    unit = {
      read: async <T>(work: (value: TransactionStore) => Promise<T>) => work(store),
    } as unknown as UnitOfWork,
    queries = new QueryService(unit);
  await assert.rejects(
    () => queries.foodCatalog(context([]), {}),
    (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "permission_denied",
  );
  await assert.rejects(
    () => queries.foodCatalog(context(["life.meal.read"]), { limit: 101 }),
    (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "validation",
  );
  assert.equal(reads, 0);
  assert.deepEqual(await queries.foodCatalog(context(["life.meal.read"]), {}), {
    foods: [],
    recipes: [],
    as_of: "2026-09-10T00:00:00Z",
  });
  assert.equal(reads, 1);
});

test("purchase item lookup authorizes and validates before storage", async () => {
  let reads = 0;
  const store = {
      purchaseItems: async (_subject: string, query: string | undefined, limit: number) => {
        reads++;
        return { items: [], query, limit };
      },
    } as unknown as TransactionStore,
    unit = {
      read: async <T>(work: (value: TransactionStore) => Promise<T>) => work(store),
    } as unknown as UnitOfWork,
    queries = new QueryService(unit);
  await assert.rejects(
    () => queries.purchaseItems(context([]), undefined),
    (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "permission_denied",
  );
  await assert.rejects(
    () => queries.purchaseItems(context(["life.meal.read"]), "x".repeat(201)),
    (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "validation",
  );
  assert.equal(reads, 0);
  assert.deepEqual(await queries.purchaseItems(context(["life.meal.read"]), " 牛奶 ", 25), {
    items: [],
    query: "牛奶",
    limit: 25,
  });
  assert.equal(reads, 1);
});

test("overview queries read only explicitly authorized domains", async () => {
  const calls: { today?: readonly string[]; timeline?: readonly string[] } = {};
  const store = {
      lifeToday: async (_subject: string, date: string, _zone: string, domains: readonly string[]) => {
        calls.today = domains;
        return {
          date,
          domains: { money: { entries: 0, totals: [], freshness: null } },
          as_of: "2026-09-10T00:00:00Z",
        };
      },
      lifeTimeline: async (_subject: string, domains: readonly string[]) => {
        calls.timeline = domains;
        return { items: [], hasMore: false, asOf: "2026-09-10T00:00:00Z" };
      },
    } as unknown as TransactionStore,
    unit = {
      read: async <T>(work: (value: TransactionStore) => Promise<T>) => work(store),
    } as unknown as UnitOfWork,
    queries = new QueryService(unit),
    moneyContext = context(["money.entry.read"]);
  await queries.lifeToday(moneyContext, { date: "2026-09-10", time_zone: "Asia/Shanghai" });
  assert.deepEqual(calls.today, ["money"]);
  await queries.lifeTimeline(moneyContext, {});
  assert.deepEqual(calls.timeline, ["money"]);
  await assert.rejects(
    () =>
      queries.lifeToday(moneyContext, {
        date: "2026-09-10",
        time_zone: "Asia/Shanghai",
        domains: ["health"],
      }),
    (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "permission_denied",
  );
});

test("daily record check requires every record domain and applies explicit defaults", async () => {
  let reads = 0,
    seen: unknown;
  const store = {
      dailyRecordCheck: async (_subject: string, date: string, timeZone: string) => {
        reads++;
        seen = { date, timeZone };
        return {
          meals: [],
          purchases: { records: 0, with_payment: 0 },
          money: { entries: 0, expenses: 0, income: 0, refunds: 0 },
          health: { facts: 0, by_kind: [], steps: null, sleep_target_on: "2026-09-18", sleep_sessions: 0 },
          sources: [],
          as_of: "2026-09-19T14:30:00.000Z",
        };
      },
    } as unknown as TransactionStore,
    unit = {
      read: async <T>(work: (value: TransactionStore) => Promise<T>) => work(store),
    } as unknown as UnitOfWork,
    queries = new QueryService(unit);
  await assert.rejects(
    () =>
      queries.dailyRecordCheck(context(["life.meal.read", "money.entry.read"]), {
        date: "2026-09-19",
        time_zone: "Asia/Shanghai",
      }),
    (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "permission_denied",
  );
  assert.equal(reads, 0);
  const result = await queries.dailyRecordCheck(
    context(["life.meal.read", "money.entry.read", "health.measurement.read"]),
    { date: "2026-09-19", time_zone: "Asia/Shanghai" },
  );
  assert.deepEqual(seen, { date: "2026-09-19", timeZone: "Asia/Shanghai" });
  assert.equal(result.expectations.minimum_meal_records, 0);
  assert.equal(reads, 1);
});

test("timeline cursor is bound to the authorized domain selection", async () => {
  let reads = 0;
  const store = {
      lifeTimeline: async () => {
        reads++;
        return {
          items: [
            {
              domain: "money",
              kind: "money_entry",
              id: "money_12345678",
              happened_at: "2026-09-10T00:00:00Z",
              title: "餐饮",
              amount: "20.00",
              currency: "CNY",
              record_id: "record_12345678",
            },
          ],
          hasMore: true,
          asOf: "2026-09-10T01:00:00Z",
        };
      },
    } as unknown as TransactionStore,
    unit = {
      read: async <T>(work: (value: TransactionStore) => Promise<T>) => work(store),
    } as unknown as UnitOfWork,
    queries = new QueryService(unit),
    readContext = context(["money.entry.read", "health.measurement.read"]);
  const first = await queries.lifeTimeline(readContext, { domains: ["money"], limit: 1 });
  assert.ok(first.next_cursor);
  assert.equal(reads, 1);
  await assert.rejects(
    () => queries.lifeTimeline(readContext, { domains: ["health"], limit: 1, cursor: first.next_cursor }),
    (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "validation",
  );
  assert.equal(reads, 1);
});

test("global search stays inside authorized domains and binds its cursor to filters", async () => {
  let reads = 0;
  const seen: string[][] = [];
  const store = {
      lifeSearch: async (_subject: string, domains: readonly string[]) => {
        reads++;
        seen.push([...domains]);
        return {
          items: [
            {
              domain: "money",
              kind: "money_entry",
              id: "money_12345678",
              title: "午餐",
              supporting: null,
              happened_on: "2026-09-10",
              amount: "20.00",
              currency: "CNY",
              record_id: "record_12345678",
            },
          ],
          hasMore: true,
          asOf: "2026-09-10T01:00:00Z",
        };
      },
    } as unknown as TransactionStore,
    unit = {
      read: async <T>(work: (value: TransactionStore) => Promise<T>) => work(store),
    } as unknown as UnitOfWork,
    queries = new QueryService(unit),
    readContext = context(["money.entry.read", "library.item.read"]);
  const first = await queries.lifeSearch(readContext, { q: " 午餐 ", types: ["money"], limit: 1 });
  assert.equal(first.items[0]?.domain, "money");
  assert.ok(first.next_cursor);
  assert.deepEqual(seen, [["money"]]);
  await assert.rejects(
    () =>
      queries.lifeSearch(readContext, { q: "晚餐", types: ["money"], limit: 1, cursor: first.next_cursor }),
    (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "validation",
  );
  await assert.rejects(
    () => queries.lifeSearch(readContext, { q: "午餐", types: ["health"] }),
    (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "permission_denied",
  );
  assert.equal(reads, 1);
});

test("travel workspace and portable export authorize before storage", async () => {
  let reads = 0;
  const store = {
      travelWorkspace: async () => {
        reads++;
        return {
          places: [],
          maps: [],
          trips: [],
          selected_trip_id: null,
          active_run: null,
          tracks: [],
          as_of: "2026-09-10T00:00:00Z",
        };
      },
      travelExportData: async () => {
        reads++;
        return {
          trip: {
            id: "trip_12345678",
            title: "杭州",
            starts_on: "2026-10-01",
            ends_on: "2026-10-03",
            time_zone: "Asia/Shanghai",
            note: null,
            revision: 1,
          },
          places: [],
          maps: [],
          reservations: [],
          segments: [],
          visits: [],
          day_plans: [],
          plan_versions: [],
          tracks: [],
        };
      },
    } as unknown as TransactionStore,
    unit = {
      read: async <T>(work: (value: TransactionStore) => Promise<T>) => work(store),
    } as unknown as UnitOfWork,
    queries = new QueryService(unit);
  await assert.rejects(
    () => queries.travelWorkspace(context([]), {}),
    (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "permission_denied",
  );
  await assert.rejects(
    () => queries.travelExport(context([]), { trip_id: "trip_12345678", format: "ics" }),
    (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "permission_denied",
  );
  await assert.rejects(
    () => queries.previewTravelPortable(context([]), { format: "gpx", content: "<gpx/>" }),
    (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "permission_denied",
  );
  assert.equal(reads, 0);
  const exported = await queries.travelExport(context(["travel.trip.read"]), {
    trip_id: "trip_12345678",
    format: "ics",
  });
  assert.match(exported.content, /UID:trip_12345678@shadow-life/u);
  assert.equal(reads, 1);
  const preview = (await queries.previewTravelPortable(context(["travel.trip.read"]), {
    format: "gpx",
    content: '<gpx><trkpt lat="30" lon="120"></trkpt></gpx>',
  })) as { points: number; bounds: { south: number; east: number } };
  assert.equal(preview.points, 1);
  assert.deepEqual(preview.bounds, { south: 30, west: 120, north: 30, east: 120 });
  assert.equal(reads, 1);
});

test("library processor queue requires both processor and asset permissions", async () => {
  let reads = 0;
  const store = {
      libraryProcessingQueue: async () => {
        reads++;
        return { items: [], as_of: "2026-09-10T00:00:00Z" };
      },
    } as unknown as TransactionStore,
    unit = {
      read: async <T>(work: (value: TransactionStore) => Promise<T>) => work(store),
    } as unknown as UnitOfWork,
    queries = new QueryService(unit);
  await assert.rejects(
    () => queries.libraryProcessingQueue(context(["library.processor.write"]), {}),
    (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "permission_denied",
  );
  assert.equal(reads, 0);
  assert.deepEqual(
    await queries.libraryProcessingQueue(context(["library.processor.write", "library.asset.read"]), {}),
    { items: [], as_of: "2026-09-10T00:00:00Z" },
  );
  assert.equal(reads, 1);
});

test("owned item details and stored reviews are trimmed by current read effects", async () => {
  let visibility: unknown,
    domains: readonly string[] = [],
    ownedId: string | undefined,
    reviewId: string | undefined;
  const store = {
      ownedItems: async (
        _subject: string,
        _state: string | undefined,
        _limit: number,
        value: unknown,
        id?: string,
      ) => {
        visibility = value;
        ownedId = id;
        return { items: [], as_of: "2026-09-10T00:00:00Z" };
      },
      lifeReviews: async (_subject: string, _limit: number, value: readonly string[], id?: string) => {
        domains = value;
        reviewId = id;
        return { items: [], as_of: "2026-09-10T00:00:00Z" };
      },
    } as unknown as TransactionStore,
    unit = {
      read: async <T>(work: (value: TransactionStore) => Promise<T>) => work(store),
    } as unknown as UnitOfWork,
    queries = new QueryService(unit);
  await assert.rejects(
    () => queries.ownedItems(context([]), {}),
    (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "permission_denied",
  );
  await queries.ownedItems(context(["life.item.read", "library.item.read"]), { id: "owned_item_12345678" });
  assert.deepEqual(visibility, { purchase: false, library: true, money: false });
  assert.equal(ownedId, "owned_item_12345678");
  await queries.lifeReviews(context(["life.review.read", "life.item.read", "money.entry.read"]), {
    id: "life_review_12345678",
  });
  assert.deepEqual(domains, ["money", "items"]);
  assert.equal(reviewId, "life_review_12345678");
});

test("project links are filtered and D2 workspaces authorize before storage", async () => {
  let projectKinds: readonly string[] = [],
    projectId: string | undefined,
    mealReads = 0,
    foreignReads = 0,
    includeTrip: unknown;
  const store = {
      lifeProjects: async (
        _subject: string,
        _state: string | undefined,
        _limit: number,
        kinds: readonly string[],
        id?: string,
      ) => {
        projectKinds = kinds;
        projectId = id;
        return { items: [], as_of: "2026-09-10T00:00:00Z" };
      },
      mealPlanning: async () => {
        mealReads++;
        return {
          meal_plans: [],
          shopping_lists: [],
          stock_lots: [],
          stock_truncated: false,
          as_of: "2026-09-10T00:00:00Z",
        };
      },
      foreignEntries: async (
        _subject: string,
        _trip: string | undefined,
        _limit: number,
        visible: boolean,
      ) => {
        foreignReads++;
        includeTrip = visible;
        return { items: [], as_of: "2026-09-10T00:00:00Z" };
      },
    } as unknown as TransactionStore,
    unit = {
      read: async <T>(work: (value: TransactionStore) => Promise<T>) => work(store),
    } as unknown as UnitOfWork,
    queries = new QueryService(unit);
  await queries.lifeProjects(context(["life.project.read", "life.item.read", "library.item.read"]), {
    id: "life_project_12345678",
  });
  assert.deepEqual(projectKinds, ["owned_item", "library_item"]);
  assert.equal(projectId, "life_project_12345678");
  await assert.rejects(
    () => queries.mealPlanning(context([]), {}),
    (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "permission_denied",
  );
  await assert.rejects(
    () => queries.foreignEntries(context([]), {}),
    (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "permission_denied",
  );
  assert.equal(mealReads + foreignReads, 0);
  await queries.mealPlanning(context(["life.meal_plan.read"]), {});
  await queries.foreignEntries(context(["money.entry.read"]), {});
  assert.equal(includeTrip, false);
  await assert.rejects(
    () => queries.foreignEntries(context(["money.entry.read"]), { trip_id: "trip_12345678" }),
    (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "permission_denied",
  );
  await queries.foreignEntries(context(["money.entry.read", "travel.trip.read"]), {
    trip_id: "trip_12345678",
  });
  assert.equal(includeTrip, true);
  assert.equal(mealReads, 1);
  assert.equal(foreignReads, 2);
});

test("planning agenda is window-bounded and reads only visible source kinds", async () => {
  let visibility: Record<string, unknown> | undefined,
    reads = 0;
  const store = {
      planningAgenda: async (_subject: string, input: Record<string, unknown>) => {
        reads++;
        visibility = input;
        return {
          items: [
            {
              source_kind: "recurring_occurrence",
              source_id: "occurrence_12345678",
              source_key: "recurring_occurrence:occurrence_12345678",
              title: "会员续费",
              state: "pending",
              due_on: "2026-09-12",
              due_at: "2026-09-12T01:00:00.000Z",
              target: { kind: "money_occurrence", id: "occurrence_12345678", project_id: null },
              primary_action: {
                capability: "money.set_occurrence_state",
                target_id: "occurrence_12345678",
                expected_revision: 2,
              },
            },
          ],
          truncated: false,
          asOf: "2026-09-12T00:00:00.000Z",
        };
      },
    } as unknown as TransactionStore,
    unit = {
      read: async <T>(work: (value: TransactionStore) => Promise<T>) => work(store),
    } as unknown as UnitOfWork,
    queries = new QueryService(unit);
  await assert.rejects(
    () =>
      queries.planningAgenda(context([]), {
        from_on: "2026-09-12",
        to_on_exclusive: "2026-09-13",
        time_zone: "Asia/Shanghai",
      }),
    (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "permission_denied",
  );
  await assert.rejects(
    () =>
      queries.planningAgenda(context(["money.entry.read"]), {
        from_on: "2026-09-12",
        to_on_exclusive: "2026-11-01",
        time_zone: "Asia/Shanghai",
      }),
    (error: unknown) => (error as { detail?: { code?: string } }).detail?.code === "validation",
  );
  assert.equal(reads, 0);
  const value = await queries.planningAgenda(context(["money.entry.read"]), {
    from_on: "2026-09-12",
    to_on_exclusive: "2026-09-19",
    time_zone: "Asia/Shanghai",
    limit: 20,
  });
  assert.equal(value.items[0]?.source_kind, "recurring_occurrence");
  assert.equal(reads, 1);
  assert.equal(visibility?.includeMoney, true);
  assert.equal(visibility?.includeProjects, false);
  assert.equal(visibility?.includeHealth, false);
});

test("domain cursors fit long Chinese searches and preserve exact page positions", async () => {
  const id = "money_" + "a".repeat(32),
    at = "2026-09-10T01:00:00.123456Z",
    asOf = "2026-09-10T01:10:00.234567Z";
  const calls: Parameters<TransactionStore["listDomain"]>[2][] = [];
  const store: Pick<TransactionStore, "listDomain"> = {
    async listDomain(_subject, _domain, options) {
      calls.push(options);
      return {
        items: [
          {
            id,
            _page_at: at,
            kind: "money_entry",
            title: "支出",
            happened_on: "2026-09-10",
            supporting: null,
            record_id: null,
            state: null,
            revision: 1,
            amount: null,
            currency: null,
          },
        ],
        hasMore: true,
        asOf,
      };
    },
  };
  const service = new QueryService({ read: (work) => work(store as TransactionStore) } as UnitOfWork);
  const owner = context(["money.entry.read"]),
    filters = { query: "餐".repeat(200), period: "2026-09", category: "午餐" };
  const { next_cursor: cursor } = await service.listDomain(owner, "money", filters);
  assert.ok(cursor && cursor.length <= 1000);
  await service.listDomain(owner, "money", { ...filters, cursor });
  assert.deepEqual(calls[1]?.before, { id, at, kind: "money_entry", on: "2026-09-10" });
  assert.equal(calls[1]?.asOf, asOf);
  await assert.rejects(
    service.listDomain(owner, "money", { ...filters, cursor, category: "晚餐" }),
    /cursor/,
  );
  await assert.rejects(service.listDomain(owner, "money", { ...filters, cursor, query: "晚餐" }), /cursor/);
  assert.equal(calls.length, 2);
});

test("invalid meal cursors are validation errors before storage", async () => {
  const service = new QueryService({
    read: async () => assert.fail("invalid cursor reached storage"),
  } as unknown as UnitOfWork);
  const position = {
    id: "meal_12345678",
    at: "2026-09-10T01:00:00Z",
    on: "2026-09-10",
    as_of: "2026-09-10T02:00:00Z",
  };
  for (const value of [
    null,
    { ...position, at: "bad" },
    { ...position, on: "2026-09-31" },
    { ...position, as_of: [] },
    { ...position, id: {} },
  ]) {
    const cursor = Buffer.from(JSON.stringify(value)).toString("base64url");
    await assert.rejects(service.listMeals(context(["life.meal.read"]), { cursor }), {
      status: 422,
      message: "meal cursor is invalid",
    });
  }
});

test("meal details project only public fields without walking excluded storage data", async () => {
  const occurred_at = new Date("2026-09-10T01:00:00.321Z");
  const meal = {
    meal_id: "meal_12345678",
    occurred_at,
    state: "deleted",
    get internal() {
      return assert.fail("read excluded data");
    },
    sources: [
      {
        id: "source_12345678",
        kind: "text",
        role: "evidence",
        external_id: null,
        captured_on: "2026-09-10",
        captured_at: "2026-09-10T09:00:00.654321+08:00",
        time_zone: "Asia/Shanghai",
        original_text: "早餐",
        asset_version_id: null,
        revision: 1,
        subject_id: "subject_test",
      },
    ],
  };
  const store = { lifeRecord: async () => meal } as unknown as TransactionStore;
  const service = new QueryService({ read: (work) => work(store) } as UnitOfWork);
  const detail = await service.lifeRecord(context(["life.meal.read"]), meal.meal_id);
  assert.equal(detail.occurred_at, occurred_at.toISOString());
  assert.equal(detail.state, "voided");
  assert.equal(detail.sources?.[0]?.captured_at, "2026-09-10T01:00:00.654Z");
  assert.equal(detail.sources?.[0]?.role, "evidence");
  assert.ok(!Object.hasOwn(detail.sources![0]!, "subject_id"));
  assert.ok(!Object.hasOwn(detail, "payments"));
  assert.equal(meal.state, "deleted");
});
