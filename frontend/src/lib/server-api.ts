import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { ApiError, apiClient } from "./api-client";

/**
 * Server Components: GET from the API on behalf of the logged-in user by forwarding their
 * session cookie. A 404 from the API (missing or someone else's resource) renders the 404 page.
 */
export async function serverGet<T>(path: string): Promise<T> {
  const cookie = (await headers()).get("cookie") ?? "";
  try {
    return await apiClient.get<T>(path, { headers: { cookie }, cache: "no-store" });
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) notFound();
    throw error;
  }
}
