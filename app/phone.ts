export function isSamePhone(a?: string | null, b?: string | null) {
  const digitsA = (a ?? "").replace(/\D/g, "").slice(-9);
  const digitsB = (b ?? "").replace(/\D/g, "").slice(-9);
  return digitsA.length === 9 && digitsA === digitsB;
}
