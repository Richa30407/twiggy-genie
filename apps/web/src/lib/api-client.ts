export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: Record<string, unknown>;

  constructor(
    status: number,
    code: string,
    message: string,
    details?: Record<string, unknown>
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export async function apiFetch<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const res = await fetch(path, {
    ...init,
    headers,
    credentials: "include",
    cache: "no-store"
  });

  const payload = (await res.json().catch(() => ({}))) as Record<string, unknown>;

  if (!res.ok) {
    throw new ApiClientError(
      res.status,
      typeof payload.code === "string" ? payload.code : "REQUEST_FAILED",
      typeof payload.error === "string"
        ? payload.error
        : `Request failed with status ${res.status}`,
      payload.details && typeof payload.details === "object"
        ? (payload.details as Record<string, unknown>)
        : undefined
    );
  }

  return payload as T;
}

export function formatINR(amount: number): string {
  return `₹${amount.toLocaleString("en-IN")}`;
}

export function formatAllergenLabel(allergen: string): string {
  return allergen
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatDietLabel(diet: string): string {
  switch (diet) {
    case "veg":
      return "Vegetarian";
    case "jain":
      return "Jain";
    case "eggetarian":
      return "Eggetarian";
    case "nonveg":
      return "Non-Veg";
    default:
      return diet;
  }
}
