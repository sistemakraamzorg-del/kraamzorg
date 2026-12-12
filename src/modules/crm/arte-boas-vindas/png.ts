// ponytail: teto técnico do corpo da ação (next.config, serverActions 4 MB,
// com o base64 33% maior); não é regra de negócio.
const BYTES_MAX = 2_900_000;
const ASSINATURA_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/** PNG em base64 (sem o prefixo `data:`), inteiro e dentro do teto da ação. */
export function pngValido(base64: string): boolean {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return false;
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length === 0 || bytes.length > BYTES_MAX) return false;
  return ASSINATURA_PNG.every((b, i) => bytes[i] === b);
}
