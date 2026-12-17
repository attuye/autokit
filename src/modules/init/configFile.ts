export interface InitAnswers {
  baseUrl: string;
  loginPath?: string;
  pages: string[];
  authPages?: string[]; // pages behind login; undefined = all of them
  ai: boolean;
}

const pascal = (s: string) =>
  s
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((w) => w[0].toUpperCase() + w.slice(1).toLowerCase())
    .join("");

export const normalizePath = (p: string) => {
  const t = p.trim();
  return t.startsWith("/") ? t : `/${t}`;
};

// "/customers/new" → CustomersNewPage; IDs and route parameters are skipped; "/" → HomePage
export function nameFromPath(path: string): string {
  const words = path
    .split("/")
    .filter((seg) => seg && !/^\d+$/.test(seg) && !seg.startsWith(":") && !seg.startsWith("{"))
    .map((seg) => pascal(seg.replace(/\.\w+$/, "")))
    .join("");
  const base = words || "Home";
  return /^\d/.test(base) ? `Page${base}Page` : `${base}Page`;
}

export function parsePages(input: string): string[] {
  const paths = input
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .map(normalizePath);
  return [...new Set(paths)];
}

// "all" or nothing → undefined (every page needs login); "none" → []; otherwise the listed paths
export function parseAuthPages(input: string): string[] | undefined {
  const t = input.trim().toLowerCase();
  if (t === "" || t === "all") return undefined;
  if (t === "none") return [];
  return parsePages(input);
}

export function buildUiConfig(a: InitAnswers) {
  const used = new Map<string, number>();
  const unique = (name: string) => {
    const n = used.get(name) ?? 0;
    used.set(name, n + 1);
    return n ? name.replace(/Page$/, `${n + 1}Page`) : name;
  };

  // With a list, only those pages get a session; without one, every page does (top-level auth)
  const some = a.loginPath && a.authPages ? new Set(a.authPages) : undefined;
  const allBehindLogin = !!a.loginPath && !some;

  const pages: Record<string, unknown>[] = [];
  if (a.loginPath) {
    pages.push({
      name: unique(nameFromPath(a.loginPath)),
      path: a.loginPath,
      ...(allBehindLogin ? { auth: false } : {}),
    });
  }
  const paths = [...new Set([...a.pages, ...(some ?? [])])]; // a login-only page is scanned too
  for (const path of paths) {
    if (path === a.loginPath) continue; // already added as the login page
    pages.push({ name: unique(nameFromPath(path)), path, ...(some?.has(path) ? { auth: true } : {}) });
  }

  return {
    baseUrl: a.baseUrl.replace(/\/$/, ""),
    ...(allBehindLogin ? { auth: ".autokit/auth.json" } : {}),
    ...(a.ai ? { ai: true } : {}),
    pages,
  };
}
