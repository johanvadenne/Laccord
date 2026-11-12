/**
 * R-201 : sur le web, le « scanner un QR code » est remplacé par la saisie d'un
 * lien ou d'un code d'invitation. On accepte un lien complet
 * (`https://…/rejoindre/<code>`), un chemin (`/rejoindre/<code>`) ou le code
 * seul ; on renvoie `null` pour tout ce qui n'en a pas la forme (jamais de
 * redirection vers une adresse arbitraire : seul le code est repris).
 */
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{8,128}$/;

export function extractInvitationToken(input: string): string | null {
  const value = input.trim();
  if (!value) return null;

  let candidate = value;
  if (value.includes("/")) {
    let path = value;
    try {
      path = new URL(value, "https://exemple.invalid").pathname;
    } catch {
      return null;
    }
    const segments = path.split("/").filter(Boolean);
    const last = segments[segments.length - 1];
    if (!last) return null;
    // Un lien d'invitation est toujours de la forme …/rejoindre/<code>.
    if (segments.length < 2 || segments[segments.length - 2] !== "rejoindre") return null;
    candidate = last;
  }

  return TOKEN_PATTERN.test(candidate) ? candidate : null;
}
