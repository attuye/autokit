import { describe, expect, it } from "vitest";
import { envPrefix, moduleReplacements, pascalCase, productReplacements } from "../../src/modules/platform/naming.js";

describe("platform naming", () => {
  it("turns names into env prefixes and class names", () => {
    expect(envPrefix("product1")).toBe("PRODUCT1");
    expect(envPrefix("order-history")).toBe("ORDER_HISTORY");
    expect(pascalCase("product1")).toBe("Product1");
    expect(pascalCase("order-history")).toBe("OrderHistory");
  });

  it("gives the placeholders for product and module templates", () => {
    expect(productReplacements("my-shop")).toEqual({
      __product__: "my-shop",
      __PRODUCT__: "MY_SHOP",
      __Product__: "MyShop",
    });
    expect(moduleReplacements("order")).toEqual({ __module__: "order", __Module__: "Order" });
  });
});
