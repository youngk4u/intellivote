export function privateBeta() {
  return process.env.IV_PRIVATE_BETA === "1" || process.env.NODE_ENV === "production";
}

export function invited(email: string | null | undefined) {
  if (!email) return false;
  const address = email.trim().toLowerCase();
  return !!address && (process.env.IV_BETA_EMAILS ?? "").split(",").some(
    entry => entry.trim().toLowerCase() === address,
  );
}
