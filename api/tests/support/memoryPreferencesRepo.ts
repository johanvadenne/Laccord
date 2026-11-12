import { DEFAULT_PREFERENCES, type DiscoveryKey, type DisplayPreferences, type PreferencesRepository, type StoredPreferences } from "../../src/domain/preferencesService";

export class MemoryPreferencesRepo implements PreferencesRepository {
  rows = new Map<string, StoredPreferences>();
  private ensure(userId: string): StoredPreferences {
    let row = this.rows.get(userId);
    if (!row) {
      row = { ...DEFAULT_PREFERENCES, decouverteVue: [] };
      this.rows.set(userId, row);
    }
    return row;
  }
  async find(userId: string) {
    const r = this.rows.get(userId);
    return r ? { ...r, decouverteVue: [...r.decouverteVue] } : null;
  }
  async upsertDisplay(userId: string, patch: Partial<DisplayPreferences>) {
    Object.assign(this.ensure(userId), patch);
    return (await this.find(userId))!;
  }
  async markDiscoverySeen(userId: string, key: DiscoveryKey) {
    const r = this.ensure(userId);
    if (!r.decouverteVue.includes(key)) r.decouverteVue.push(key);
    return (await this.find(userId))!;
  }
  async resetDiscovery(userId: string) {
    this.ensure(userId).decouverteVue = [];
    return (await this.find(userId))!;
  }
}
