export function generatePin(): string {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  return (arr[0] % 1000000).toString().padStart(6, "0");
}

export function generateVaultId(): string {
  return crypto.randomUUID();
}
