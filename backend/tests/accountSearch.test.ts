import request from "supertest";
import { createApp } from "../app";

/**
 * Covers the dashboard "Search khata" surface and the khata ledger totals that
 * back the profile tabs. These are additive read paths, but they are the entry
 * point for finding an account, so a regression here hides real money.
 */
describe("account search and khata ledger", () => {
  const agent = request.agent(createApp());
  const SETUP_TOKEN = "test-setup-token";

  let individualKhataId = "";
  let individualCode = "";
  let officeKhataId = "";
  let bossId = "";
  let staffId = "";
  let itemId = "";

  beforeAll(async () => {
    const setup = await agent.post("/api/auth/setup").send({
      setupToken: SETUP_TOKEN,
      name: "Search Admin",
      email: "search@test.local",
      password: "Sup3rSecret!",
    });
    expect(setup.status).toBe(201);

    const individual = await agent.post("/api/khatas").send({
      type: "INDIVIDUAL",
      displayName: "Aarati Sharma",
      phone: "9812345678",
      startDate: "2026-01-01",
      billingStartDay: 1,
    });
    expect(individual.status).toBe(201);
    individualKhataId = individual.body.data.khata._id;
    individualCode = individual.body.data.khata.khataCode;

    const office = await agent.post("/api/khatas").send({
      type: "OFFICE",
      displayName: "Himalayan Traders",
      phone: "9800000000",
      startDate: "2026-01-01",
      billingStartDay: 1,
      billingMode: "MIXED",
    });
    expect(office.status).toBe(201);
    officeKhataId = office.body.data.khata._id;

    const boss = await agent
      .post(`/api/bosses/offices/${officeKhataId}/bosses`)
      .send({
        khataId: officeKhataId,
        name: "Bikash Thapa",
        phone: "9800000002",
        startDate: "2026-01-01",
      });
    expect(boss.status).toBe(201);
    bossId = boss.body.data.boss._id;

    const staff = await agent.post("/api/staff").send({
      khataId: officeKhataId,
      bossId,
      name: "Sita Rai",
      phone: "9800000003",
      billingResponsibility: "SELF",
      openingBalancePaisa: 1500,
      startDate: "2026-01-01",
    });
    expect(staff.status).toBe(201);
    staffId = staff.body.data.staff._id;

    const item = await agent.post("/api/items").send({
      name: "Search Dal Bhat",
      category: "Food",
      sellingPricePaisa: 6000,
      costPricePaisa: 3500,
      unit: "plate",
    });
    expect(item.status).toBe(201);
    itemId = item.body.data.item._id;
  });

  it("finds an individual by name and by khata code", async () => {
    const byName = await agent.get("/api/khatas/search").query({ q: "aarati" });
    expect(byName.status).toBe(200);
    expect(byName.body.data.accounts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          accountType: "INDIVIDUAL",
          accountId: individualKhataId,
          name: "Aarati Sharma",
        }),
      ]),
    );

    const byCode = await agent.get("/api/khatas/search").query({ q: individualCode });
    expect(byCode.status).toBe(200);
    expect(byCode.body.data.accounts[0]).toMatchObject({
      accountType: "INDIVIDUAL",
      accountId: individualKhataId,
    });
  });

  it("finds a boss by phone", async () => {
    const response = await agent.get("/api/khatas/search").query({ q: "9800000002" });
    expect(response.status).toBe(200);
    expect(response.body.data.accounts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          accountType: "BOSS",
          accountId: bossId,
          name: "Bikash Thapa",
          officeName: "Himalayan Traders",
        }),
      ]),
    );
  });

  it("typing an office name also surfaces its bosses and staff", async () => {
    const response = await agent.get("/api/khatas/search").query({ q: "himalayan" });
    expect(response.status).toBe(200);
    const accounts = response.body.data.accounts as Array<{ accountType: string; accountId: string }>;
    expect(accounts).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ accountType: "OFFICE", accountId: officeKhataId }),
        expect.objectContaining({ accountType: "BOSS", accountId: bossId }),
        expect.objectContaining({ accountType: "STAFF", accountId: staffId }),
      ]),
    );
  });

  it("reports a self-paying staff member's opening balance until they are billed", async () => {
    const response = await agent.get("/api/khatas/search").query({ q: "sita" });
    expect(response.status).toBe(200);
    expect(response.body.data.accounts[0]).toMatchObject({
      accountType: "STAFF",
      accountId: staffId,
      billingResponsibility: "SELF",
      duePaisa: 1500,
    });
  });

  it("totals orders and bills for the khata ledger", async () => {
    const order = await agent.post("/api/consumption").send({
      consumerType: "INDIVIDUAL",
      consumerId: individualKhataId,
      itemId,
      quantity: 2,
    });
    expect(order.status).toBe(201);

    const afterOrder = await agent.get(`/api/khatas/${individualKhataId}/ledger-summary`);
    expect(afterOrder.status).toBe(200);
    expect(afterOrder.body.data.orderTotals).toMatchObject({
      count: 1,
      quantity: 2,
      amountPaisa: 12000,
    });
    expect(afterOrder.body.data.billTotals.count).toBe(0);

    const detail = await agent.get(`/api/khatas/${individualKhataId}`);
    const { periodStart, periodEnd } = detail.body.data.currentPeriod;
    const bill = await agent.post("/api/bills/generate").send({
      khataId: individualKhataId,
      periodStart,
      periodEnd,
    });
    expect(bill.status).toBe(201);

    const afterBill = await agent.get(`/api/khatas/${individualKhataId}/ledger-summary`);
    expect(afterBill.status).toBe(200);
    expect(afterBill.body.data.billTotals).toMatchObject({
      count: 1,
      billedTotalPaisa: 12000,
      outstandingPaisa: 12000,
      unpaid: 1,
      partiallyPaid: 0,
      paid: 0,
    });
  });

  it("filters the ledger totals by date range", async () => {
    const response = await agent
      .get(`/api/khatas/${individualKhataId}/ledger-summary`)
      .query({ from: "2000-01-01", to: "2000-01-31" });
    expect(response.status).toBe(200);
    expect(response.body.data.orderTotals.count).toBe(0);
    expect(response.body.data.paymentTotals.count).toBe(0);
  });

  // The khaja picker uses /customers/search (it needs resolved payer ids, not
  // just account rows). It must still find anyone by phone or khata code.
  it("finds a khaja consumer by phone and returns their khata code", async () => {
    const response = await agent.get("/api/customers/search").query({ q: "9812345678" });
    expect(response.status).toBe(200);
    expect(response.body.data.customers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          consumerType: "INDIVIDUAL",
          consumerId: individualKhataId,
          khataCode: individualCode,
        }),
      ]),
    );
  });

  it("finds a khaja consumer by khata code", async () => {
    const response = await agent.get("/api/customers/search").query({ q: individualCode.toLowerCase() });
    expect(response.status).toBe(200);
    expect(response.body.data.customers[0]).toMatchObject({
      consumerType: "INDIVIDUAL",
      consumerId: individualKhataId,
      khataCode: individualCode,
    });
  });

  it("finds self-paying staff by phone with their billing responsibility", async () => {
    const response = await agent.get("/api/customers/search").query({ q: "9800000003" });
    expect(response.status).toBe(200);
    expect(response.body.data.customers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          consumerType: "STAFF",
          consumerId: staffId,
          billingResponsibility: "SELF",
        }),
      ]),
    );
    expect(response.body.data.customers[0].khataCode).toBeTruthy();
  });

  it("surfaces an office's staff when typing the office name in the khaja picker", async () => {
    const response = await agent.get("/api/customers/search").query({ q: "himalayan" });
    expect(response.status).toBe(200);
    expect(response.body.data.customers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ consumerType: "OFFICE", consumerId: officeKhataId }),
        expect.objectContaining({ consumerType: "STAFF", consumerId: staffId }),
      ]),
    );
  });
});
