// Life stores non-negative amounts and quantities with at most six fractional digits.
export function micros(value:string):bigint {
  const [whole,fraction=""]=value.split(".");
  if(!/^\d+(?:\.\d{1,6})?$/u.test(value))throw new Error("无效的数量或金额");
  return BigInt(whole+fraction.padEnd(6,"0"));
}
export function formatMicros(value:bigint):string {
  const digits=(value<0n?-value:value).toString().padStart(7,"0");
  const fraction=digits.slice(-6).replace(/0+$/u,"");
  return (value<0n?"-":"")+digits.slice(0,-6)+(fraction?"."+fraction:"");
}
export function budgetUsage(amount:string,spent:string){
  const total=micros(amount),used=micros(spent),delta=total-used;
  const percent=total===0n?null:used*100n/total;
  return {over:delta<0n,difference:formatMicros(delta<0n?-delta:delta),
    percent:percent?.toString()??null,bar:percent===null?null:Number(percent>100n?100n:percent)};
}
