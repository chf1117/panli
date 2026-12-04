export type FetchOptions = { timeoutMs?: number; retries?: number };

async function once(url: string, headers: Record<string, string>, timeoutMs: number): Promise<{ ok: boolean; status: number; response: Response | null; error: string }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal, headers });
    return { ok: response.ok, status: response.status, response, error: "" };
  } catch (error) {
    return { ok: false, status: 0, response: null, error: error instanceof Error ? error.message : "请求失败" };
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchText(
  url: string,
  extraHeaders: Record<string, string> = {},
  options: FetchOptions = {},
): Promise<{ ok: boolean; status: number; body: string }> {
  const headers = {
    "user-agent": "Mozilla/5.0",
    accept: "text/html,application/json;q=0.9,*/*;q=0.8",
    ...extraHeaders,
  };
  const attempts = Math.max(1, (options.retries ?? 0) + 1);
  let last = { ok: false, status: 0, body: "请求失败" };
  for (let i = 0; i < attempts; i += 1) {
    const result = await once(url, headers, options.timeoutMs ?? 8000);
    if (!result.response) {
      last = { ok: false, status: 0, body: result.error };
      continue;
    }
    try {
      const body = await result.response.text();
      last = { ok: result.ok, status: result.status, body };
      if (result.ok) return last;
    } catch (error) {
      last = { ok: false, status: 0, body: error instanceof Error ? error.message : "读取失败" };
    }
  }
  return last;
}

/** 下载二进制（例如日本央行的 PDF 声明）。主机偶尔慢，所以允许重试。 */
export async function fetchBytes(
  url: string,
  options: FetchOptions = {},
): Promise<{ ok: boolean; status: number; bytes: Buffer | null }> {
  const attempts = Math.max(1, (options.retries ?? 0) + 1);
  let status = 0;
  for (let i = 0; i < attempts; i += 1) {
    const result = await once(url, { "user-agent": "Mozilla/5.0" }, options.timeoutMs ?? 20000);
    if (!result.response) continue;
    status = result.status;
    if (!result.ok) continue;
    try {
      return { ok: true, status, bytes: Buffer.from(await result.response.arrayBuffer()) };
    } catch {
      continue;
    }
  }
  return { ok: false, status, bytes: null };
}

export async function fetchJson(
  url: string,
  extraHeaders: Record<string, string> = {},
  options: FetchOptions = {},
): Promise<unknown | null> {
  const result = await fetchText(url, extraHeaders, options);
  if (!result.ok) return null;
  try {
    return JSON.parse(result.body) as unknown;
  } catch {
    return null;
  }
}
