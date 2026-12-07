import assert from "node:assert/strict";
import test from "node:test";
import {createApp} from "../src/app.js";

test("a run subscription resumes from the committed sequence and is scoped to its owner", async () => {
  const run = {id:"run_fixture",thread_id:"thread_fixture",status:"completed",error:null,
    started_at:"2026-12-07T04:00:00Z",finished_at:"2026-12-07T04:00:01Z",last_sequence:2};
  const called: unknown[] = [];
  let ready = false;
  const repository = {
    async run(subject: string, id: string) {
      return subject === "subject_owner" && id === run.id ? run : undefined;
    },
    async events(subject: string, id: string, after: number, limit: number, through: number) {
      assert.ok(ready);
      called.push([subject, id, after, limit, through]);
      return [{sequence:2,event_type:"message.delta",payload:{id:"event_two",run_id:id,type:"message.delta",
        text:"第二段",runtime_event_id:"runtime_two"},created_at:run.finished_at}];
    }
  };
  const app = createApp({unitOfWork:{pool:{}}, developmentAuth:true, agent:{repository}} as unknown as Parameters<typeof createApp>[0]);
  const path = "/api/runs/run_fixture/stream";
  const owner = {authorization:"Bearer dev:subject_owner"};
  assert.equal((await app.request(path)).status,401);
  assert.equal((await app.request(path,{headers:{authorization:"Bearer dev:subject_other"}})).status,404);
  assert.equal((await app.request(path+"?after=3",{headers:owner})).status,422);
  ready = true;
  const result = await app.request(path+"?after=1&limit=10",{headers:owner});
  assert.equal(result.status,200);
  assert.match(result.headers.get("content-type") ?? "",/text\/event-stream/u);
  assert.equal(result.headers.get("cache-control"),"no-store");
  const stream = await result.text();
  assert.match(stream,/event: run\.page/u);
  assert.match(stream,/id: 2/u);
  const page = JSON.parse(stream.split("\n").find(line=>line.startsWith("data: "))!.slice(6));
  assert.equal(page.run.status,"completed");
  assert.equal(page.next_after,2);
  assert.equal(page.has_more,false);
  assert.deepEqual(page.events.map((item: {sequence: number})=>item.sequence),[2]);
  assert.deepEqual(called,[["subject_owner","run_fixture",1,10,2]]);
});

test("a running subscription sends new persisted events on the same connection", async () => {
  const run = {id:"run_fixture",thread_id:"thread_fixture",status:"running",error:null,
    started_at:"2026-12-07T04:00:00Z",finished_at:null as string|null,last_sequence:0};
  const repository = {
    async run() { return {...run}; },
    async events() {
      return [{sequence:1,event_type:"message.delta",payload:{id:"event_live",run_id:run.id,type:"message.delta",
        text:"运行完成",runtime_event_id:"runtime_live"},created_at:run.finished_at}];
    }
  };
  const app = createApp({unitOfWork:{pool:{}}, developmentAuth:true, agent:{repository}} as unknown as Parameters<typeof createApp>[0]);
  const result = await app.request("/api/runs/run_fixture/stream",{headers:{authorization:"Bearer dev:subject_owner"}});
  const reader = result.body!.getReader();
  const decoder = new TextDecoder();
  const initial = await reader.read();
  assert.match(decoder.decode(initial.value),/"status":"running"/u);
  run.status = "completed";
  run.finished_at = "2026-12-07T04:00:01Z";
  run.last_sequence = 1;
  let received = "";
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    received += decoder.decode(chunk.value,{stream:true});
  }
  received += decoder.decode();
  assert.match(received,/"status":"completed"/u);
  assert.match(received,/运行完成/u);
});
