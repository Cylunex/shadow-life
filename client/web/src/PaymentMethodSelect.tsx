import { paymentMethodSchema } from "@shadow/contracts";

const labels: Record<(typeof paymentMethodSchema.options)[number], string> = {
  alipay: "支付宝",
  wechat: "微信支付",
  jd_pay: "京东支付",
  jd_baitiao: "京东白条",
  huabei: "花呗",
  gift_card: "礼品卡",
  cash: "现金",
  bank_card: "银行卡",
  bank_transfer: "银行转账",
  mixed: "混合支付",
  other: "其他",
};

export function paymentMethodLabel(method: string): string {
  const parsed = paymentMethodSchema.safeParse(method);
  return parsed.success ? labels[parsed.data] : method;
}

export function PaymentMethodSelect({
  value,
  onChange,
  emptyLabel = "未说明",
}: {
  value: string;
  onChange: (value: string) => void;
  emptyLabel?: string;
}) {
  return (
    <label>
      支付方式
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">{emptyLabel}</option>
        {paymentMethodSchema.options.map((method) => (
          <option key={method} value={method}>
            {labels[method]}
          </option>
        ))}
      </select>
    </label>
  );
}
