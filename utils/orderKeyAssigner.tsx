import { Order } from "@/types/custom";
import { OrderTypes } from "./orderTypes";
import { isSheetShape } from "./stringfunctions";
// import { orderKeys } from "./orderKeyAssigner";

export const orderKeys: Record<OrderTypes, string[]> = {
  print: [
    "special-doublesided",
    "special-sequential",
    "special-bda",
    "special-removable",
    "rush-regular",
    "sheets-gloss",
    "sheets-matte",
    "uvink-gloss-tiles",
    "uvink-matte-tiles",
    "sheets-holographic-gloss",
    "sheets-holographic-matte",
    "sheets-glitter-gloss",
    "sheets-glitter-matte",
    "sheets-metallic-ink",
    "white-gloss-regular",
    "white-gloss-tiles",
    "white-gloss-promo",
    "white-matte-regular",
    "white-matte-tiles",
    "white-matte-promo",
    "white-no-lamination",
    "white-metallic-ink",
    "holographic-gloss-regular",
    "holographic-gloss-tiles",
    "holographic-gloss-promo",
    "holographic-matte-regular",
    "holographic-matte-tiles",
    "holographic-matte-promo",
    "holographic-metallic-ink",
    "clear-gloss-regular",
    "clear-gloss-tiles",
    "clear-gloss-promo",
    "clear-matte-regular",
    "clear-matte-tiles",
    "clear-matte-promo",
    "clear-metallic-ink",
    "glitter-gloss-regular",
    "glitter-gloss-tiles",
    "glitter-gloss-promo",
    "glitter-matte-regular",
    "glitter-matte-tiles",
    "glitter-matte-promo",
    "glitter-metallic-ink",
    "20ptmag-gloss-regular",
    "20ptmag-gloss-tiles",
    "20ptmag-gloss-promo",
    "20ptmag-matte-regular",
    "20ptmag-matte-tiles",
    "20ptmag-matte-promo",
    "20ptmag-metallic-ink",
    "30ptmag-gloss-regular",
    "30ptmag-gloss-tiles",
    "30ptmag-matte-regular",
    "30ptmag-matte-tiles",
    "30ptmag-metallic-ink",
    "cling-clear-regular",
    "cling-clear-tiles",
    "cling-white-regular",
    "cling-white-tiles",
    "cling-metallic-ink",
    "reflective-gloss-regular",
    "reflective-gloss-tiles",
    "reflective-gloss-promo",
    "reflective-matte-regular",
    "reflective-matte-tiles",
    "reflective-matte-promo",
    "reflective-metallic-ink",
    "arlon-gloss-regular",
    "arlon-gloss-tiles",
    "arlon-matte-regular",
    "arlon-matte-tiles",
    "arlon-metallic-ink",
    "floor-hard-regular",
    "floor-hard-tiles",
    "floor-carpet-regular",
    "floor-carpet-tiles",
    "floor-metallic-ink",
    "roll-gloss-tiles",
    "roll-matte-tiles",
    "roll-clear-gloss-tiles",
    "roll-clear-matte-tiles",
    "roll-chrome-gloss-tiles",
    "roll-chrome-matte-tiles",
  ],
  cut: ["regular", "roll"],
  prepack: ["regular", "roll"],
  ship: ["regular", "roll"],
  pack: ["regular", "roll"],
  // completed: [], // add this to satisfy the OrderTypes enum
};

export function assignKeyType(
  order: Order,
  orderType: OrderTypes,
): string | null {
  order = Object.fromEntries(
    Object.entries(order).map(([key, value]) => [
      key,
      typeof value === "string" ? value.trim().toLowerCase() : value,
    ]),
  ) as Order;

  const keys = orderKeys[orderType];
  if (!keys) return "unassigned";

  if (orderType === "print") {
    if (order.material === "removable") return "special-removable";

    const suffix = order.quantity?.includes("tiles") ? "tiles" : "regular";

    const isSheet = isSheetShape(order.shape);
    const isMetallic = order.ink?.toLowerCase() === "metallic";

    // Rush takes priority over the remaining categories for non-roll print orders.
    if (order.rush === true && order.material !== "roll") {
      const rushKey = keys.find((k) => k.startsWith("rush"));
      if (rushKey) return rushKey;
    }

    if (order.orderType === 2) {
      const specialKey = keys.find((k) => k.startsWith("special-doublesided")); // this needs to be revised very very soon
      return specialKey || "unassigned";
    }

    if (order.orderType === 3) {
      const specialKey = keys.find((k) => k.startsWith("special-sequential")); // this needs to be revised very very soon
      return specialKey || "unassigned";
    }

    if (order.orderType === 4) {
      const specialKey = keys.find((k) => k.startsWith("special-bda")); // this needs to be revised very very soon
      return specialKey || "unassigned";
    }

    if (isSheet && order.orderType !== 2) {
      if (isMetallic && order.material !== "roll") {
        const metallicSheetsKey = keys.find((k) => k === "sheets-metallic-ink"); // gotta console log whats going on
        if (metallicSheetsKey) return metallicSheetsKey;
      }
      const normalizedLamination = order.lamination?.trim().toLowerCase();
      const lamination =
        normalizedLamination === "gloss"
          ? "gloss"
          : normalizedLamination === "matte"
            ? "matte"
            : "no-lamination";

      const normalizedMaterial = order.material?.trim().toLowerCase();
      const sheetsMaterialKey = keys.find((k) =>
        k.startsWith(`sheets-${normalizedMaterial}-${lamination}`),
      );
      if (sheetsMaterialKey) return sheetsMaterialKey;

      const sheetsKey = keys.find((k) => k.startsWith(`sheets-${lamination}`));
      if (sheetsKey) return sheetsKey;
      const noLaminationKey = keys.find((k) =>
        k.startsWith("sheets-no-lamination"),
      );
      if (noLaminationKey) return noLaminationKey;
    }

    if (isMetallic && order.material !== "roll") {
      const baseMaterial = order.material?.toLowerCase();
      if (baseMaterial) {
        const metallicKey = keys.find(
          (k) => k === `${baseMaterial}-metallic-ink`,
        );
        if (metallicKey) return metallicKey;
      }
    }

    if (order.lamination === "no-lam" && order.material === "white") {
      const noLamKey = keys.find((k) => k.startsWith("white-no-lamination"));
      if (noLamKey) return noLamKey;
    } // force return white no lam

    if (order.orderType === 1) {
      // console.log("Promo detected");
      const promoKey = keys.find(
        (k) =>
          k.endsWith("-promo") &&
          k.startsWith(`${order.material}-${order.lamination}`),
      );
      if (promoKey) return promoKey;
    }

    // Convert for promo and order type here / also change the way they're coming in from the log

    const key = `${order.material}-${order.lamination}-${suffix}`;
    return keys.find((k) => k === key) || "unassigned";
  }

  // 3) For other order types (cut, ship, pack)
  const simpleKey = order.material?.includes("roll") ? "roll" : "regular";
  return keys.find((k) => k === simpleKey) || "unassigned";
}

export function filterBySameKeyType(
  orders: Order[],
  referenceOrder: Order,
  orderType: OrderTypes,
): Order[] {
  const referenceKey = assignKeyType(referenceOrder, orderType);
  if (referenceKey == null) return [];

  return orders.filter((order) => {
    const orderKey = assignKeyType(order, orderType);
    return orderKey === referenceKey;
  });
}
