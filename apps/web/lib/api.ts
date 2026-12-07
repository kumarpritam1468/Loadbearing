import type { Diagram } from '@sds/shared';

/** The route handlers under `app/api`, on the same origin as the page. */
const API_URL = '/api';

export interface SharedDiagram {
  slug: string;
  title: string;
  /** Unchecked: validate (and migrate) with `parseDiagram` before use. */
  diagram: unknown;
  forkedFrom: string | null;
}
export type CreatedDiagram = SharedDiagram & { editToken: string };

export const SLUG_PATTERN = /^[A-Za-z0-9_-]{21}$/;

export class ApiError extends Error {
  constructor(
    message: string,
    /** 0 when the server could not be reached. */
    readonly status: number,
  ) {
    super(message);
  }
}

const MESSAGES: Record<number, string> = {
  404: 'There is no diagram at that link.',
  413: 'This diagram is too large to save.',
  429: 'Too many requests. Wait a minute and try again.',
  503: 'Saving is not available on this server right now.',
};

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...init,
      signal: init.signal ?? AbortSignal.timeout(10_000),
    });
  } catch {
    throw new ApiError('Could not reach the server. Check your connection.', 0);
  }
  if (!response.ok) {
    throw new ApiError(
      MESSAGES[response.status] ?? `The server refused the request (${response.status}).`,
      response.status,
    );
  }
  return (await response.json()) as T;
}

const body = (method: string, data: unknown, token?: string): RequestInit => ({
  method,
  headers: {
    'content-type': 'application/json',
    ...(token && { authorization: `Bearer ${token}` }),
  },
  body: JSON.stringify(data),
});

export const api = {
  get: async (slug: string) => {
    if (!SLUG_PATTERN.test(slug)) throw new ApiError(MESSAGES[404]!, 404);
    return request<SharedDiagram>(`/diagrams/${slug}`);
  },
  create: (title: string, diagram: Diagram) =>
    request<CreatedDiagram>('/diagrams', body('POST', { title, diagram })),
  update: (slug: string, token: string, title: string, diagram: Diagram) =>
    request<SharedDiagram>(`/diagrams/${slug}`, body('PUT', { title, diagram }, token)),
  fork: (slug: string) =>
    request<CreatedDiagram>(`/diagrams/${encodeURIComponent(slug)}/fork`, { method: 'POST' }),
};
