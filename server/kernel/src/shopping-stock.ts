import { conflict } from "./errors.js";

export function checkShoppingStockSource(
  item: { state: string; revision: number; purchase_item_id: string | null; list_state: string } | undefined,
  expectedRevision: number,
  purchaseItemId: string | undefined,
) {
  if (!item || item.revision !== expectedRevision || item.purchase_item_id !== (purchaseItemId ?? null))
    throw conflict("购物项或关联购买明细已变化，请刷新清单。");
  if (item.state !== "bought" || item.list_state === "cancelled")
    throw conflict("仅可从未取消清单的已买项记录库存。");
}
