import assert from "node:assert/strict";
import test from "node:test";
import { once } from "node:events";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createRequire } from "node:module";
import { createApp } from "../../server/api/src/app.js";
import { reviewFixture, pgOnly } from "../../server/database/test/review-fixture.js";
import { runSkill } from "../../client/cli/src/skill.js";

const { serve } = createRequire(new URL("../../server/api/package.json", import.meta.url))("@hono/node-server");

test("authenticated kitchen record reads go through the real catalog and account-bound Life skill",pgOnly,async t=>{
  const f=await reviewFixture(t);
  const lot=await f.run("life.set_food_stock",{name:"牛奶",unit:"瓶",quantity:"2"});
  const secret="kitchen-record-fixture-trusted-proxy-secret";
  const api=createApp({...f,developmentAuth:false,auth:{issuer:"https://identity.example.com/life",proxyAuth:{secret,subjectId:f.context.subjectId}}});
  const server=serve({fetch:api.fetch,port:0,hostname:"127.0.0.1"});
  if(!server.listening) await once(server,"listening");
  t.after(()=>new Promise<void>(resolve=>server.close(()=>resolve())));
  const dir=await mkdtemp(join(tmpdir(),"life-kitchen-cli-"));
  t.after(()=>rm(dir,{recursive:true,force:true}));
  const config=join(dir,"config.json"),address=server.address();
  assert.ok(address&&typeof address==="object");
  await writeFile(config,JSON.stringify({api:"http://127.0.0.1:"+address.port,proxySecret:secret}),{mode:0o600});
  const catalog=await runSkill(config,"catalog") as Array<{name:string;_meta?:Record<string,number>}>;
  assert.equal(catalog.find(tool=>tool.name==="life.kitchen_record")?._meta?.["shadow.life/source"],1);
  const {scope}=await runSkill(config,"source") as {scope:string};
  const args={kind:"food_stock_lot",id:lot.actual_values.lot_id};
  const result=await runSkill(config,"call-scoped","life.kitchen_record",{scope,arguments:args}) as {kind:string;record:{id:string;name:string}};
  assert.equal(result.kind,args.kind);assert.equal(result.record.id,args.id);assert.equal(result.record.name,"牛奶");
  assert.deepEqual(await runSkill(config,"call-scoped","life.kitchen_record",{scope:"cd".repeat(32),arguments:args}),{isError:true,code:"permission_denied"});
});
