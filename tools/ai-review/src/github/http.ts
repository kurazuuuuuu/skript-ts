import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { redactSecrets } from "../secrets.ts";
import { GitHubError } from "./types.ts";

const execFileAsync = promisify(execFile);

const API = "https://api.github.com";
const PER_PAGE = 100;
const JSON_ACCEPT = "application/vnd.github+json";

export interface HttpOptions {
  token?: () => Promise<string>;
  fetch?: typeof fetch;
}

export interface Http {
  token(): Promise<string>;
  request(method: string, path: string, body?: unknown, accept?: string): Promise<Response>;
  json<T>(method: string, path: string, body?: unknown): Promise<T>;
  send(method: string, path: string, body?: unknown): Promise<void>;
  paginate<T>(path: string, pick?: (page: unknown) => T[]): Promise<T[]>;
  ignoreStatus(work: Promise<unknown>, ...statuses: number[]): Promise<void>;
}

async function defaultToken(): Promise<string> {
  if (process.env.GH_TOKEN) return process.env.GH_TOKEN;
  const { stdout } = await execFileAsync("gh", ["auth", "token"]);
  const token = stdout.trim();
  if (!token) throw new Error("GH_TOKEN が無く、gh auth token も空");
  return token;
}

function asArray<T>(page: unknown): T[] {
  return Array.isArray(page) ? (page as T[]) : [];
}

export function isStatus(error: unknown, ...statuses: number[]): boolean {
  return error instanceof GitHubError && statuses.includes(error.status);
}

export function createHttp(options: HttpOptions): Http {
  const doFetch = options.fetch ?? fetch;
  const tokenSource = options.token ?? defaultToken;
  let cachedToken: Promise<string> | undefined;
  const token = (): Promise<string> => {
    cachedToken ??= tokenSource();
    return cachedToken;
  };

  async function request(
    method: string,
    path: string,
    body?: unknown,
    accept = JSON_ACCEPT,
  ): Promise<Response> {
    const secret = await token();
    const headers: Record<string, string> = {
      Authorization: `Bearer ${secret}`,
      Accept: accept,
      "X-GitHub-Api-Version": "2022-11-28",
    };
    if (body !== undefined) headers["Content-Type"] = "application/json";
    const res = await doFetch(`${API}/${path.replace(/^\//, "")}`, {
      method,
      headers,
      body: body === undefined ? undefined : redactSecrets(JSON.stringify(body), [secret]),
    });
    if (!res.ok) {
      const text = await res.text().catch(() => "");
      throw new GitHubError(res.status, `${method} ${path}: ${res.status} ${text.slice(0, 500)}`);
    }
    return res;
  }

  async function json<T>(method: string, path: string, body?: unknown): Promise<T> {
    const res = await request(method, path, body);
    const text = res.status === 204 ? "" : await res.text();
    if (!text) throw new Error(`${method} ${path}: 本文が空`);
    return JSON.parse(text) as T;
  }

  async function send(method: string, path: string, body?: unknown): Promise<void> {
    const res = await request(method, path, body);
    await res.body?.cancel();
  }

  async function paginate<T>(
    path: string,
    pick: (page: unknown) => T[] = asArray<T>,
  ): Promise<T[]> {
    const sep = path.includes("?") ? "&" : "?";
    const all: T[] = [];
    for (let page = 1; ; page++) {
      const items = pick(
        await json<unknown>("GET", `${path}${sep}per_page=${PER_PAGE}&page=${page}`),
      );
      all.push(...items);
      if (items.length < PER_PAGE) return all;
    }
  }

  async function ignoreStatus(work: Promise<unknown>, ...statuses: number[]): Promise<void> {
    try {
      await work;
    } catch (error) {
      if (!isStatus(error, ...statuses)) throw error;
    }
  }

  return { token, request, json, send, paginate, ignoreStatus };
}

export function contentsPath(repo: string, path: string, ref: string): string {
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return `repos/${repo}/contents/${encoded}?ref=${encodeURIComponent(ref)}`;
}
