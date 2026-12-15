import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("rider dashboard requires approval and only includes assigned active Barra deliveries", async () => {
  const db = new PGlite();
  const uid = "00000000-0000-4000-8000-000000000001";
  const other = "00000000-0000-4000-8000-000000000002";
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql as $$
        select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
      $$;
      create table public.hpa_branches(id text primary key,data jsonb);
      create table public.hpa_orders(id uuid primary key, data jsonb, branch_id text generated always as (data->>'branchId') stored, created_at timestamptz default now());
      insert into public.hpa_branches values ('barra','{"settings":{"address":"Barra pickup"}}'), ('other','{}');
    `);
    await db.exec(
      await readFile(
        new URL(
          "../supabase/migrations/20261205000100_mobile_delivery_partners.sql",
          import.meta.url,
        ),
        "utf8",
      ),
    );
    for (const id of [uid, other]) {
      await db.query("insert into auth.users values ($1)", [id]);
      await db.query(
        "insert into public.hpa_delivery_partners values ($1,'Rider','barra',true)",
        [id],
      );
    }
    const fixtures = [
      [uid, "barra", "delivery", "ready"],
      [other, "barra", "delivery", "ready"],
      [uid, "other", "delivery", "ready"],
      [uid, "barra", "pickup", "ready"],
      [uid, "barra", "delivery", "delivered"],
    ];
    for (const [
      index,
      [rider, branchId, fulfillment, status],
    ] of fixtures.entries()) {
      const id = "10000000-0000-4000-8000-00000000000" + index;
      const order = {
        number: "order-" + index,
        branchId,
        fulfillment,
        status,
        customer: { address: "Test address" },
      };
      await db.query("insert into public.hpa_orders(id,data) values($1,$2)", [
        id,
        JSON.stringify(order),
      ]);
      await db.query(
        "insert into public.hpa_delivery_assignments values($1,$2)",
        [id, rider],
      );
    }
    const dashboard = async () =>
      (await db.query("select public.hpa_my_delivery_dashboard() as profile"))
        .rows[0].profile;
    await db.exec("set role anon");
    await assert.rejects(dashboard, /permission denied/);
    await db.exec("reset role; set role authenticated");
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      uid,
    ]);
    const profile = await dashboard();
    assert.deepEqual(
      profile.orders.map((o) => o.number),
      ["order-0"],
    );
    assert.equal(profile.orders[0].pickup, "Barra pickup");
    await assert.rejects(
      db.query("select * from public.hpa_delivery_assignments"),
      /permission denied/,
    );
    await assert.rejects(
      db.query("update public.hpa_delivery_partners set enabled=true"),
      /permission denied/,
    );
    await db.exec("reset role");
    await db.query(
      "update public.hpa_delivery_partners set enabled=false where user_id=$1",
      [uid],
    );
    await db.exec("set role authenticated");
    assert.equal(await dashboard(), null);
  } finally {
    await db.close();
  }
});
