/**
 * Fenêtres glissantes tenues en mémoire du processus, partagées par les limiteurs (routes publiques, utilisateurs authentifiés,
 * demandes d'adhésion). Les clés sont BORNÉES (`maxKeys` : au-delà, les plus anciennes sont oubliées) pour qu'un attaquant ne puisse
 * pas épuiser la mémoire en variant les clés. Les passages refusés ne comptent pas (ils ne prolongent pas le blocage).
 */
export class SlidingWindows {
  private readonly hits = new Map<string, number[]>();
  constructor(
    private readonly windowMs: number,
    private readonly maxKeys: number,
  ) {}

  /** Retourne les secondes à attendre si `max` est atteint, sinon `0` ET enregistre le passage. */
  take(key: string, max: number, at: number): number {
    const recent = (this.hits.get(key) ?? []).filter((t) => at - t < this.windowMs);
    if (recent.length >= max) {
      this.hits.set(key, recent);
      return Math.max(1, Math.ceil(((recent[0] ?? at) + this.windowMs - at) / 1000));
    }
    recent.push(at);
    // Réinsère la clé en fin de table (ordre d'insertion = ordre de récence pour l'éviction).
    this.hits.delete(key);
    this.hits.set(key, recent);
    this.evict();
    return 0;
  }

  /** Secondes à attendre si la clé a déjà `max` entrées dans la fenêtre (sans en ajouter). */
  blocked(key: string, max: number, at: number): number {
    const recent = (this.hits.get(key) ?? []).filter((t) => at - t < this.windowMs);
    if (recent.length < max) return 0;
    return Math.max(1, Math.ceil(((recent[0] ?? at) + this.windowMs - at) / 1000));
  }

  add(key: string, at: number): void {
    const recent = (this.hits.get(key) ?? []).filter((t) => at - t < this.windowMs);
    recent.push(at);
    this.hits.delete(key);
    this.hits.set(key, recent);
    this.evict();
  }

  sweep(at: number): void {
    for (const [key, times] of this.hits) {
      const last = times[times.length - 1];
      if (last === undefined || at - last >= this.windowMs) this.hits.delete(key);
    }
  }

  private evict(): void {
    while (this.hits.size > this.maxKeys) {
      const oldest = this.hits.keys().next().value;
      if (oldest === undefined) break;
      this.hits.delete(oldest);
    }
  }

  get size(): number {
    return this.hits.size;
  }
}
