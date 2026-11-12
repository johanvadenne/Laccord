import { randomUUID } from "node:crypto";
import { LastAdminError, type AnnouncementSettingsPatch, type GroupRepository, type PollSettingsPatch, type RoleChangeTx } from "../../src/domain/repositories";
import type {
  AnonymatMode,
  Group,
  Invitation,
  Membership,
  MembershipRole,
  MembershipStatus,
  ModerationJournalEntry,
  Sanction,
} from "../../src/domain/types";

export class MemoryGroupRepo implements GroupRepository {
  groups: Group[] = [];
  memberships: Membership[] = [];
  invitations: Invitation[] = [];
  /**
   * Tranche 5 : tableau des sanctions, normalement détenu par
   * `MemoryModerationRepo` — partagé ici par injection (voir son
   * constructeur) pour que `findMembership` puisse voir les suspensions
   * posées via le service de modération, exactement comme le ferait une
   * requête Prisma unique sur la même base en production.
   */
  sanctions: Sanction[];
  /** Tranche 17 : journal partagé avec `MemoryModerationRepo` (même idée que `sanctions`) pour les écritures de rôle sous verrou. */
  journal: ModerationJournalEntry[];
  /** Tranche 17 : comptes dont la suppression est demandée (le dépôt mémoire ne connaît pas les utilisateurs). */
  deletionPendingUserIds = new Set<string>();
  /** Remplaçable par un test d'application qui connaît les utilisateurs. */
  isDeletionPending: (userId: string) => boolean = (userId) => this.deletionPendingUserIds.has(userId);
  /** Tranche 17 : file d'attente par groupe qui imite le verrou consultatif. */
  private roleLocks = new Map<string, Promise<unknown>>();

  constructor(deps: { sanctions?: Sanction[]; journal?: ModerationJournalEntry[] } = {}) {
    this.sanctions = deps.sanctions ?? [];
    this.journal = deps.journal ?? [];
  }

  private otherEffectiveAdmin(groupId: string, exceptMembershipId: string, now: Date): boolean {
    return this.memberships.some(
      (m) =>
        m.groupId === groupId &&
        m.role === "ADMINISTRATEUR" &&
        m.status === "ACTIF" &&
        m.id !== exceptMembershipId &&
        !this.sanctions.some((x) => x.userId === m.userId && x.groupId === groupId && x.niveau === "SUSPENSION" && x.expireAt !== null && x.expireAt > now),
    );
  }

  async hasOtherEffectiveAdmin(groupId: string, exceptMembershipId: string, now: Date): Promise<boolean> {
    return this.otherEffectiveAdmin(groupId, exceptMembershipId, now);
  }

  async withMembershipLock<T>(groupId: string, fn: () => Promise<T>): Promise<T> {
    const previous = this.roleLocks.get(groupId) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(fn);
    this.roleLocks.set(groupId, run);
    return run;
  }

  async runLockedRoleChange<T>(groupId: string, fn: (tx: RoleChangeTx) => Promise<T>): Promise<T> {
    const previous = this.roleLocks.get(groupId) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(async () => {
      const snapshot = this.memberships.map((m) => ({ ...m }));
      const journalLength = this.journal.length;
      const tx: RoleChangeTx = {
        findMembershipByUser: async (userId) => this.memberships.find((m) => m.userId === userId && m.groupId === groupId) ?? null,
        hasActiveSuspension: async (userId, now) =>
          this.sanctions.some((x) => x.userId === userId && x.groupId === groupId && x.niveau === "SUSPENSION" && (x.expireAt === null || x.expireAt > now)),
        isAccountDeletionPending: async (userId) => this.isDeletionPending(userId),
        hasOtherActiveAdmin: async (exceptMembershipId, at) => this.otherEffectiveAdmin(groupId, exceptMembershipId, at),
        setRole: async (membershipId, role) => {
          const m = this.memberships.find((x) => x.id === membershipId);
          if (m) m.role = role;
        },
        addRoleJournalEntry: async ({ authorUserId, resumeJson, now }) => {
          this.journal.push({ id: randomUUID(), groupId, type: "ROLE_MODIFIE", authorUserId, resumeJson, createdAt: now });
        },
      };
      try {
        return await fn(tx);
      } catch (err) {
        // Annulation de la transaction : ni rôle ni journal.
        this.memberships.splice(0, this.memberships.length, ...snapshot);
        this.journal.length = journalLength;
        throw err;
      }
    });
    this.roleLocks.set(groupId, run);
    return run;
  }

  async createGroup(data: { name: string; type?: string }): Promise<Group> {
    const group: Group = {
      id: randomUUID(),
      name: data.name,
      type: data.type ?? "village",
      anonymatMode: "NOMINATIF",
      seuilMasquageAuto: 3,
      moderateursPeuventPublierUrgent: false,
      annonceLectureInformation: false,
      annonceLectureImportant: true,
      annonceLectureUrgent: true,
      annonceDureeJours: 14,
      sondageDureeJours: 3,
      sondageSeuilDebatPct: 60,
      sondageSeuilAnonyme: 5,
      nomPrenomExiges: false,
      etapesFermeesAt: null,
      createdAt: new Date(),
    };
    this.groups.push(group);
    return group;
  }

  async updateGroupAnonymatMode(groupId: string, mode: AnonymatMode): Promise<Group> {
    const group = this.groups.find((g) => g.id === groupId);
    if (!group) throw new Error("not found");
    group.anonymatMode = mode;
    return group;
  }

  async updateGroupAnnouncementSettings(groupId: string, patch: AnnouncementSettingsPatch): Promise<Group> {
    const group = this.groups.find((g) => g.id === groupId);
    if (!group) throw new Error("not found");
    Object.assign(group, patch);
    return group;
  }

  async updateGroupPollSettings(groupId: string, patch: PollSettingsPatch): Promise<Group> {
    const group = this.groups.find((g) => g.id === groupId);
    if (!group) throw new Error("not found");
    Object.assign(group, patch);
    return group;
  }

  async updateGroupSeuilMasquageAuto(groupId: string, seuil: number): Promise<Group> {
    const group = this.groups.find((g) => g.id === groupId);
    if (!group) throw new Error("not found");
    group.seuilMasquageAuto = seuil;
    return group;
  }

  private nameLocks = new Map<string, Promise<void>>();
  async withNamesLock<T>(groupIds: string[], fn: () => Promise<T>): Promise<T> {
    const keys = [...new Set(groupIds)].sort();
    const release: Array<() => void> = [];
    for (const k of keys) {
      const prev = this.nameLocks.get(k) ?? Promise.resolve();
      let done!: () => void;
      const mine = new Promise<void>((r) => (done = r));
      this.nameLocks.set(k, prev.then(() => mine));
      await prev;
      release.push(done);
    }
    try {
      return await fn();
    } finally {
      for (const r of release) r();
    }
  }

  async findMembershipsByUserIds(groupId: string, userIds: string[]): Promise<Membership[]> {
    return this.memberships.filter((m) => m.groupId === groupId && userIds.includes(m.userId));
  }

  async setMembershipDisplayName(membershipId: string, displayName: string | null): Promise<Membership> {
    const m = this.memberships.find((x) => x.id === membershipId);
    if (!m) throw new Error("not found");
    m.displayName = displayName;
    return m;
  }

  async setGroupNomPrenomExiges(groupId: string, value: boolean): Promise<Group> {
    const g = this.groups.find((x) => x.id === groupId);
    if (!g) throw new Error("not found");
    g.nomPrenomExiges = value;
    if (value) for (const m of this.memberships) if (m.groupId === groupId) m.displayName = null;
    return g;
  }

  async closeCreatorSteps(groupId: string, now: Date): Promise<void> {
    const g = this.groups.find((x) => x.id === groupId);
    if (g && g.etapesFermeesAt === null) g.etapesFermeesAt = now;
  }

  async createGroupWithAdminMembership(data: {
    name: string;
    type?: string;
    adminUserId: string;
  }): Promise<{ group: Group; membership: Membership }> {
    const group = await this.createGroup({ name: data.name, type: data.type });
    const membership = await this.createMembership({
      userId: data.adminUserId,
      groupId: group.id,
      role: "ADMINISTRATEUR",
      status: "ACTIF",
    });
    return { group, membership };
  }

  async findGroupById(id: string): Promise<Group | null> {
    return this.groups.find((g) => g.id === id) ?? null;
  }

  async createMembership(data: {
    userId: string;
    groupId: string;
    role: MembershipRole;
    status: MembershipStatus;
  }): Promise<Membership> {
    const existing = this.memberships.find(
      (m) => m.userId === data.userId && m.groupId === data.groupId,
    );
    if (existing) {
      throw new Error("UNIQUE_CONSTRAINT: (userId, groupId) already exists");
    }
    const membership: Membership = {
      id: randomUUID(),
      userId: data.userId,
      groupId: data.groupId,
      role: data.role,
      status: data.status,
      exclu: false,
      refuseAt: null,
      refusVuAt: null,
      displayName: null,
      createdAt: new Date(),
    };
    this.memberships.push(membership);
    return membership;
  }

  async findMembership(userId: string, groupId: string, now: Date): Promise<Membership | null> {
    // `now` est obligatoire, exactement comme sur `GroupRepository` et
    // `PrismaGroupRepo` : ce double de test doit offrir la même garantie
    // que l'implémentation réelle, jamais un "fail open" silencieux si un
    // appelant non typé omettait `now` malgré tout.
    if (!now) {
      throw new Error("findMembership() appelé sans `now` : paramètre obligatoire, la vérification de suspension ne doit jamais être désactivée silencieusement.");
    }
    const membership = this.memberships.find((m) => m.userId === userId && m.groupId === groupId) ?? null;
    if (!membership) return membership;
    // Tranche 5 : voir la doc de l'interface — seul point où l'extension
    // "membre Actif suspendu" est appliquée.
    const activeSuspension = this.sanctions.find(
      (s) =>
        s.userId === userId &&
        s.groupId === groupId &&
        s.niveau === "SUSPENSION" &&
        s.expireAt !== null &&
        s.expireAt.getTime() > now.getTime(),
    );
    if (activeSuspension && membership.status === "ACTIF") {
      return { ...membership, status: "SUSPENDU" };
    }
    return membership;
  }

  async excludeMembership(membershipId: string, now: Date): Promise<Membership | null> {
    const membership = this.memberships.find((m) => m.id === membershipId);
    if (!membership || (membership.status !== "ACTIF" && membership.status !== "SUSPENDU")) return null;
    this.assertNotLastAdmin(membership);
    membership.status = "PARTI";
    membership.exclu = true;
    return membership;
  }

  private assertNotLastAdmin(membership: Membership): void {
    if (membership.role !== "ADMINISTRATEUR" || membership.status !== "ACTIF") return;
    const others = this.memberships.filter(
      (m) => m.groupId === membership.groupId && m.role === "ADMINISTRATEUR" && m.status === "ACTIF" && m.id !== membership.id,
    );
    if (others.length === 0) throw new LastAdminError();
  }

  async findMembershipById(id: string): Promise<Membership | null> {
    return this.memberships.find((m) => m.id === id) ?? null;
  }

  async updateMembershipStatus(id: string, status: MembershipStatus): Promise<Membership> {
    const membership = this.memberships.find((m) => m.id === id);
    if (!membership) throw new Error("not found");
    membership.status = status;
    return membership;
  }

  async updateMembershipStatusIfCurrent(
    id: string,
    from: MembershipStatus,
    to: MembershipStatus,
  ): Promise<Membership | null> {
    const membership = this.memberships.find((m) => m.id === id);
    if (!membership || membership.status !== from) return null;
    membership.status = to;
    return membership;
  }

  async leaveMembershipUnlessLastAdmin(
    membershipId: string,
  ): Promise<{ outcome: "LEFT"; membership: Membership } | { outcome: "LAST_ADMIN" } | { outcome: "NOT_ACTIVE" }> {
    const current = this.memberships.find((m) => m.id === membershipId);
    if (!current || (current.status !== "ACTIF" && current.status !== "SUSPENDU")) return { outcome: "NOT_ACTIVE" };
    if (current.role === "ADMINISTRATEUR" && current.status === "ACTIF") {
      const otherAdmins = this.memberships.filter(
        (m) => m.groupId === current.groupId && m.role === "ADMINISTRATEUR" && m.status === "ACTIF" && m.id !== current.id,
      );
      if (otherAdmins.length === 0) return { outcome: "LAST_ADMIN" };
    }
    current.status = "PARTI";
    return { outcome: "LEFT", membership: current };
  }

  async deleteMembershipIfPending(membershipId: string): Promise<boolean> {
    const index = this.memberships.findIndex((m) => m.id === membershipId && m.status === "EN_ATTENTE");
    if (index < 0) return false;
    this.memberships.splice(index, 1);
    return true;
  }

  async refuseMembershipIfPending(membershipId: string, now: Date): Promise<Membership | null> {
    const membership = this.memberships.find((m) => m.id === membershipId);
    if (!membership || membership.status !== "EN_ATTENTE") return null;
    membership.status = "PARTI";
    membership.refuseAt = now;
    membership.refusVuAt = null;
    return membership;
  }

  async acknowledgeRefusal(membershipId: string, now: Date): Promise<Membership | null> {
    const membership = this.memberships.find((m) => m.id === membershipId);
    if (!membership || !membership.refuseAt) return null;
    if (!membership.refusVuAt) membership.refusVuAt = now;
    return membership;
  }

  async reopenFormerMembership(membershipId: string): Promise<Membership | null> {
    const membership = this.memberships.find((m) => m.id === membershipId);
    if (!membership || membership.status !== "PARTI" || membership.exclu) return null;
    membership.status = "EN_ATTENTE";
    membership.role = "MEMBRE";
    membership.refuseAt = null;
    membership.refusVuAt = null;
    return membership;
  }

  async listMembershipsForUser(userId: string): Promise<Membership[]> {
    return this.memberships.filter((m) => m.userId === userId);
  }

  async listMembershipsForGroupByStatus(
    groupId: string,
    status: MembershipStatus,
  ): Promise<Membership[]> {
    return this.memberships.filter((m) => m.groupId === groupId && m.status === status);
  }

  async listMembershipsForGroup(groupId: string): Promise<Membership[]> {
    return this.memberships.filter((m) => m.groupId === groupId);
  }

  async createInvitation(data: {
    groupId: string;
    token: string;
    expiresAt: Date | null;
    createdByUserId: string;
  }): Promise<Invitation> {
    const invitation: Invitation = {
      id: randomUUID(),
      groupId: data.groupId,
      token: data.token,
      expiresAt: data.expiresAt,
      revokedAt: null,
      createdByUserId: data.createdByUserId,
      createdAt: new Date(),
    };
    this.invitations.push(invitation);
    return invitation;
  }

  async findInvitationByToken(token: string): Promise<Invitation | null> {
    return this.invitations.find((i) => i.token === token) ?? null;
  }

  async findInvitationById(id: string): Promise<Invitation | null> {
    return this.invitations.find((i) => i.id === id) ?? null;
  }

  async listActiveInvitations(groupId: string, now: Date): Promise<Invitation[]> {
    return this.invitations
      .filter((i) => i.groupId === groupId && i.revokedAt === null && (i.expiresAt === null || i.expiresAt.getTime() > now.getTime()))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime() || (a.id < b.id ? 1 : -1));
  }

  async revokeInvitation(id: string, revokedAt: Date): Promise<Invitation> {
    const invitation = this.invitations.find((i) => i.id === id);
    if (!invitation) throw new Error("not found");
    invitation.revokedAt = revokedAt;
    return invitation;
  }
}
