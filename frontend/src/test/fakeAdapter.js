import { AxiosError } from "axios";

/**
 * A stand-in for Axios' network layer. `handler(config)` returns { status, data } (or
 * throws/returns { network: true } for a connection failure). Every request is recorded
 * in `calls`, so tests can assert order, URLs, headers and bodies. Nothing leaves the test.
 */
export function fakeAdapter(handler) {
  const calls = [];
  async function adapter(config) {
    // Snapshot the headers: Axios reuses the same config object when a request is retried,
    // so a stored reference would later show the retry's headers instead of these.
    const headers = config.headers?.toJSON ? config.headers.toJSON() : { ...config.headers };
    calls.push({ ...config, headers });
    const result = (await handler(config)) ?? {};
    if (result.network) {
      throw new AxiosError("Network Error", AxiosError.ERR_NETWORK, config, {});
    }
    const { status = 200, data = {} } = result;
    const response = { data, status, statusText: String(status), headers: {}, config, request: {} };
    if (status >= 400) {
      const code = status >= 500 ? AxiosError.ERR_BAD_RESPONSE : AxiosError.ERR_BAD_REQUEST;
      throw new AxiosError(`Request failed with status code ${status}`, code, config, {}, response);
    }
    return response;
  }
  return { adapter, calls };
}

export const authHeader = (config) => config.headers?.Authorization ?? config.headers?.get?.("Authorization");
