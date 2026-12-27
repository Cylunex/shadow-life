import assert from "node:assert/strict";
import test from "node:test";
import { foodSummary, repeatFood, reusableFoods } from "../src/meal-reuse.js";

test("meal reuse whitelists serving fields, scales only by the new fraction and drops old measurements", () => {
  const input = {
    name: "燕麦",
    quantity: "40",
    unit: "g",
    amount_g: "40",
    energy_kcal: "150",
    protein_g: "5",
    calcium_mg: "23",
    consumed_fraction: "0.5",
    estimate: false,
    weight_basis: "measured_net",
    evidence_note: "净重来自厨房秤",
  };
  const food = reusableFoods([
    { ...input, id: "old", source_id: "image", revision: 2, unit_price: "9", iron_mg: null },
  ])![0]!;
  assert.deepEqual(food, input);
  assert.match(foodSummary(food), /75 kcal/);
  const copy = repeatFood(food, "75");
  assert.equal(copy.consumed_fraction, "0.75");
  assert.equal(copy.energy_kcal, "150");
  assert.equal(copy.weight_basis, undefined);
  assert.equal(copy.estimate, true);
  assert.match(foodSummary(copy), /113 kcal/);
  assert.throws(() => repeatFood(food, "101"));
  assert.throws(() => repeatFood(food, "0"));
  assert.equal(reusableFoods([{ name: "缺少单位", quantity: "1" }]), undefined);
  assert.equal(reusableFoods([{ name: "未知" }])![0]?.energy_kcal, undefined);
});
