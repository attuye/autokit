// Product and module names are lowercase with hyphens ("order-history"). Templates need them in other forms:
// environment variables (ORDER_HISTORY_...) and TypeScript class names (OrderHistorySession).

export const envPrefix = (name: string): string => name.toUpperCase().replace(/-/g, "_");

export const pascalCase = (name: string): string =>
  name
    .split("-")
    .filter(Boolean)
    .map((part) => part[0].toUpperCase() + part.slice(1))
    .join("");

// Placeholders in the product template: folder names, package name, env vars and class names
export const productReplacements = (product: string): Record<string, string> => ({
  __product__: product,
  __PRODUCT__: envPrefix(product),
  __Product__: pascalCase(product),
});

// Placeholders in the module template
export const moduleReplacements = (module: string): Record<string, string> => ({
  __module__: module,
  __Module__: pascalCase(module),
});
