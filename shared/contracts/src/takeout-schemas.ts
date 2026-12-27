import { z } from "zod";
// A bounded, versioned observation carried by the existing immutable capture text.
export const takeoutCaptureSchema = z
  .object({
    platform: z.enum(["eleme", "meituan", "jd"]),
    width: z.number().int().min(200).max(4000),
    height: z.number().int().min(200).max(30000),
    complete: z.boolean(),
    blocks: z
      .array(
        z.tuple([
          z.number().int().nonnegative(),
          z.number().int().nonnegative(),
          z.number().int().positive(),
          z.number().int().positive(),
          z.string().min(1).max(1000),
        ]),
      )
      .min(1)
      .max(500),
  })
  .strict()
  .refine((v) => v.blocks.every((b) => b[0] + b[2] <= v.width + 5 && b[1] + b[3] <= v.height + 5));
export const takeoutDetailsSchema = z
  .object({
    platform: z.enum(["eleme", "meituan", "jd"]),
    complete: z.boolean(),
    amounts_reconciled: z.boolean(),
    delivery_status: z.string().nullable(),
    payment_method: z.string().nullable(),
    items: z
      .array(
        z
          .object({
            name: z.string(),
            quantity: z.number().int().positive(),
            paid_amount: z.string().nullable(),
            option: z.boolean(),
          })
          .strict(),
      )
      .max(100),
    packing_fee: z.string().nullable(),
    delivery_fee: z.string().nullable(),
    discount_amount: z.string().nullable(),
    issues: z.array(z.string()),
  })
  .strict();
