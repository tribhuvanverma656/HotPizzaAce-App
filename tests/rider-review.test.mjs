import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("Rider document review and approval", async () => {
  const db = new PGlite();
  const [owner, rider, buyer, order] = [1, 2, 3, 4].map(
    (n) => "10000000-0000-4000-8000-00000000000" + n,
  );
  const value = async (sql, args = []) =>
    (await db.query("select " + sql + " as v", args)).rows[0].v;
  async function login(id) {
    await db.exec("reset role; set role authenticated");
    await value("set_config('request.jwt.claim.sub',$1,false)", [id]);
  }
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema hpa_private; create schema auth;
      create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz default now());
      create function auth.uid() returns uuid language sql as $$select current_setting('request.jwt.claim.sub',true)::uuid$$;
      create table public.hpa_admin_memberships(user_id uuid,role text);
      create table public.hpa_branches(id text primary key,data jsonb);
      create table public.hpa_orders(id uuid primary key,user_id uuid,data jsonb,version int default 1,created_at timestamptz default now(),
        branch_id text generated always as (data->>'branchId') stored,status text generated always as (data->>'status') stored);
      create table public.hpa_order_events(order_id uuid,actor_id uuid,kind text,previous_status text,next_status text,previous_payment_status text,next_payment_status text,order_version int);
      insert into public.hpa_branches values('barra','{}');
    `);
    for (const file of [
      "20261205000100_mobile_delivery_partners",
      "20261207000100_delivery_handoff",
      "20261212000100_partner_management",
      "20261212000200_rider_applications",
    ])
      await db.exec(
        await readFile(
          new URL("../supabase/migrations/" + file + ".sql", import.meta.url),
          "utf8",
        ),
      );
    for (const id of [buyer, owner, rider])
      await db.query(
        "insert into auth.users(id,email) values($1,'test@example.com')",
        [id],
      );
    await db.query("insert into hpa_admin_memberships values($1,'owner')", [
      owner,
    ]);
    await db.query("insert into hpa_orders(id,user_id,data) values($1,$2,$3)", [
      order,
      buyer,
      {
        branchId: "barra",
        number: "QA",
        fulfillment: "delivery",
        status: "ready",
        paymentStatus: "paid",
      },
    ]);

    const image = Buffer.from([
      255,
      216,
      255,
      ...Array(100).fill(0),
      255,
      217,
    ]).toString("base64");
    const docs = { photo: image, id: image, bank: image, pan: image };
    const apply = (vehicle = "cycle", consent = true) =>
      value("hpa_submit_rider('Test','9876543210',$1,$2,$3)", [
        vehicle,
        docs,
        consent,
      ]);
    const review = () => value("hpa_review_rider($1)", [rider]);
    const manage = (action, submission = null) =>
      value("hpa_manage_partner($1,$2,$3)", [rider, action, submission]);
    await login(rider);
    await assert.rejects(value("hpa_apply_rider('Test')"));
    assert.equal(await apply("motorbike"), false);
    assert.equal(await apply("cycle", false), false);
    assert.equal(await apply(), true);
    assert.equal(await apply(), false);
    assert.equal(await review(), null);
    assert.equal(await manage("approve"), false);
    await assert.rejects(
      value("hpa_manage_partner_base($1,'approve')", [rider]),
    );
    await login(owner);
    const first = await review();
    assert.deepEqual(first.docs, docs);
    assert.equal(await manage("approve"), false);
    assert.equal(await manage("reject"), true);
    assert.equal(await review(), null);
    assert.equal(await manage("reopen"), true);
    await login(rider);
    Object.assign(docs, { licence: image, rc: image, insurance: image });
    assert.equal(await apply("motorbike"), true);
    assert.equal(await value("hpa_rider_application_status()"), "pending");
    await login(owner);
    assert.equal(await manage("approve", first.submission), false);
    assert.equal(await manage("approve", (await review()).submission), true);
    assert.equal(await review(), null);
    assert.equal((await value("hpa_partner_directory()"))[0].state, "active");
  } finally {
    await db.close();
  }
});
