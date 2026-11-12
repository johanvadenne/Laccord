import { BlockList, isIP } from "node:net";

/**
 * Adresse IP du visiteur derrière nos proxys (Caddy, le serveur web du BFF) : `X-Forwarded-For` n'est cru QUE si la connexion
 * vient d'un proxy de confiance (réseau Docker interne). Venant d'un autre pair, l'en-tête est ignoré : un client direct ne peut
 * pas se donner l'adresse qu'il veut pour échapper à la limite de débit.
 *
 * Lecture de l'en-tête : de droite à gauche, on saute les adresses de proxys de confiance ; la première adresse qui n'en est pas une
 * est celle du visiteur (les entrées plus à gauche sont écrites par le client, donc non fiables).
 */
export interface ClientIpResolver {
  (peer: string | undefined, forwardedFor: string | undefined): string;
}

function normalize(address: string): string {
  const trimmed = address.trim();
  // IPv4 présentée en IPv6 (::ffff:10.0.0.5) par la pile réseau.
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/i.exec(trimmed);
  return mapped?.[1] ?? trimmed;
}

export function createClientIpResolver(trustedCidrs: string[]): ClientIpResolver {
  const trusted = new BlockList();
  for (const cidr of trustedCidrs) {
    const [network, prefixText] = cidr.split("/");
    if (!network) continue;
    const family = isIP(network);
    if (family === 0) continue;
    const prefix = prefixText === undefined ? (family === 4 ? 32 : 128) : Number(prefixText);
    if (!Number.isInteger(prefix)) continue;
    trusted.addSubnet(network, prefix, family === 4 ? "ipv4" : "ipv6");
  }
  const isTrusted = (address: string): boolean => {
    const family = isIP(address);
    if (family === 0) return false;
    return trusted.check(address, family === 4 ? "ipv4" : "ipv6");
  };

  return (peer, forwardedFor) => {
    if (!peer) return "unknown";
    const peerAddress = normalize(peer);
    if (isIP(peerAddress) === 0) return "unknown";
    if (!isTrusted(peerAddress) || !forwardedFor) return peerAddress;
    const entries = forwardedFor.split(",").map(normalize);
    for (let i = entries.length - 1; i >= 0; i--) {
      const entry = entries[i] as string;
      // Une entrée qui n'est pas une adresse : l'en-tête est inutilisable, on garde l'adresse du proxy.
      if (isIP(entry) === 0) return peerAddress;
      if (!isTrusted(entry)) return entry;
    }
    // Tous les relais sont des proxys de confiance : aucune adresse de visiteur lisible, on garde celle du pair (jamais une entrée
    // écrite par le client).
    return peerAddress;
  };
}

/**
 * Clé de limitation d'une adresse : IPv6 regroupée par préfixe /64 (un abonné reçoit au moins un /64 : sans cela il changerait
 * d'adresse à volonté pour échapper aux plafonds) ; IPv4 et « unknown » inchangés.
 */
export function limiterKey(address: string): string {
  if (isIP(address) !== 6) return address;
  const full = expandIpv6(address);
  return full ? `${full.slice(0, 4).join(":")}::/64` : address;
}

function expandIpv6(address: string): string[] | null {
  const lower = address.toLowerCase().split("%")[0] ?? "";
  const halves = lower.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const missing = 8 - head.length - tail.length;
  if (halves.length === 1 ? missing !== 0 : missing < 0) return null;
  const groups = [...head, ...Array<string>(halves.length === 2 ? missing : 0).fill("0"), ...tail];
  if (groups.length !== 8 || groups.some((g) => !/^[0-9a-f]{1,4}$/.test(g))) return null;
  return groups.map((g) => g.padStart(4, "0"));
}
