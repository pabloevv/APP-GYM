export type Page = "plan" | "library" | "progress" | "strength" | "import" | "edit-plan" | "exercises" | "profile" | "management" | "nutrition";
export type AppRoute = { page: Page; day?: number; exerciseId?: string; planId?: string };

const pagePaths: Record<Page, string> = {
  plan: "/plan",
  library: "/routines",
  progress: "/progress",
  strength: "/strength-progress",
  import: "/import",
  "edit-plan": "/routines/edit",
  exercises: "/exercises",
  profile: "/profile",
  management: "/admin/management",
  nutrition: "/nutrition",
};

export function readRoute(): AppRoute {
  const path = window.location.pathname.replace(/\/+$/, "") || "/";
  const parts = path.split("/").filter(Boolean);
  const requestedDay = Number(new URLSearchParams(window.location.search).get("day"));
  const day = Number.isInteger(requestedDay) && requestedDay > 0 ? requestedDay : undefined;

  if (parts[0] === "plan" && parts[1] === "exercise" && parts[2]) {
    return { page: "plan", day, exerciseId: decodeURIComponent(parts[2]) };
  }
  if (path === "/" || path === pagePaths.plan) return { page: "plan", day };
  if (path === pagePaths.library) return { page: "library" };
  if (parts[0] === "routines" && parts[1] === "edit" && parts[2]) {
    return { page: "edit-plan", planId: decodeURIComponent(parts[2]) };
  }
  if (path === pagePaths.progress) return { page: "progress" };
  if (path === pagePaths.strength) return { page: "strength" };
  if (path === pagePaths.import) return { page: "import" };
  if (path === pagePaths.exercises) return { page: "exercises" };
  if (path === pagePaths.profile) return { page: "profile" };
  if (path === pagePaths.nutrition) return { page: "nutrition" };
  if (path === pagePaths.management) return { page: "management" };
  return { page: "plan", day };
}

export function routePath(route: AppRoute) {
  if (route.page === "plan") {
    const path = route.exerciseId
      ? `${pagePaths.plan}/exercise/${encodeURIComponent(route.exerciseId)}`
      : pagePaths.plan;
    return route.day ? `${path}?day=${route.day}` : path;
  }
  if (route.page === "edit-plan" && route.planId) {
    return `${pagePaths["edit-plan"]}/${encodeURIComponent(route.planId)}`;
  }
  return pagePaths[route.page];
}

export function historyIndex() {
  const state = window.history.state as { pulsoIndex?: unknown } | null;
  return typeof state?.pulsoIndex === "number" ? state.pulsoIndex : 0;
}
