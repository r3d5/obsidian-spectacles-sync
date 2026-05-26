import { requestUrl, RequestUrlResponse } from "obsidian";

export interface UploadEnvelope {
  vaultId: string;
  nonce: string;
  ciphertext: string;
}

export async function uploadVault(backendUrl: string, envelope: UploadEnvelope): Promise<void> {
  const url = backendUrl.replace(/\/+$/, "") + "/sync";
  const body = JSON.stringify(envelope);

  let res: RequestUrlResponse;
  try {
    res = await post(url, body);
  } catch (e) {
    // network error — retry once
    res = await post(url, body);
  }

  if (res.status < 200 || res.status >= 300) {
    throw new Error(`HTTP ${res.status}`);
  }
}

export async function deleteVault(backendUrl: string, vaultId: string): Promise<void> {
  const url = backendUrl.replace(/\/+$/, "") + "/vault/" + encodeURIComponent(vaultId);

  let res: RequestUrlResponse;
  try {
    res = await del(url);
  } catch (e) {
    // network error — retry once
    res = await del(url);
  }

  // treat 404 as already-deleted
  if (res.status !== 404 && (res.status < 200 || res.status >= 300)) {
    throw new Error(`HTTP ${res.status}`);
  }
}

function post(url: string, body: string): Promise<RequestUrlResponse> {
  return requestUrl({
    url,
    method: "POST",
    contentType: "application/json",
    body,
    throw: false,
  });
}

function del(url: string): Promise<RequestUrlResponse> {
  return requestUrl({ url, method: "DELETE", throw: false });
}
