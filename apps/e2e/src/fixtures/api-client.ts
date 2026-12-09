import type { APIRequestContext, APIResponse } from '@playwright/test';

export interface ApiResponse {
  status: number;
  body: unknown;
}

/** Thin JSON client for the real API under test, used to seed state and to assert on contracts. */
export class ApiClient {
  constructor(private readonly request: APIRequestContext) {}

  async get(path: string): Promise<ApiResponse> {
    return this.parse(await this.request.get(path));
  }

  async post(path: string, data?: unknown): Promise<ApiResponse> {
    return this.parse(await this.request.post(path, { data }));
  }

  private async parse(response: APIResponse): Promise<ApiResponse> {
    const text = await response.text();
    return { status: response.status(), body: text ? (JSON.parse(text) as unknown) : null };
  }
}
