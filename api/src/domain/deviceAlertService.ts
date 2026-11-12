import { hashSecret } from "../lib/crypto";
import { newDeviceMail } from "./accountMails";
import type { DeviceRecordOutcome, KnownDeviceRepository } from "./accountRepositories";
import type { DirectMailPort } from "./dataExportService";
import { sendDetached } from "./emailChangeService";
import type { AuthRepository } from "./repositories";
import { deviceLabel } from "./sessionService";

/**
 * Alerte d'appareil inconnu (R-1325). L'appareil est identifie par une empreinte HMAC du libelle grossier (« Firefox sur Windows ») :
 * ni adresse IP, ni agent brut, rien de personnel. Une seule alerte par nouvel appareil ; jamais a la toute premiere connexion d'un
 * compte (aucun appareil connu) ; plafond de 3 alertes par jour et par compte (un attaquant qui change d'agent ne peut pas inonder
 * la boite). Une panne de l'alerte ne bloque JAMAIS la connexion.
 */
export const MAX_DEVICE_ALERTS_PER_DAY = 3;

export interface DeviceAlertService {
  onLogin(input: { userId: string; userAgent: string | null; now: Date }): Promise<DeviceRecordOutcome | "ERROR">;
}

export function createDeviceAlertService(deps: {
  repo: KnownDeviceRepository;
  authRepo: Pick<AuthRepository, "findUserById">;
  mail: DirectMailPort;
  serverKey: string;
}): DeviceAlertService {
  const { repo, authRepo, mail, serverKey } = deps;
  return {
    async onLogin({ userId, userAgent, now }) {
      try {
        const label = deviceLabel(userAgent);
        const outcome = await repo.record({ userId, fingerprintHash: hashSecret(`device:${label}`, serverKey), label, now, maxAlertsPerDay: MAX_DEVICE_ALERTS_PER_DAY });
        if (outcome === "NEW_ALERT") {
          const user = await authRepo.findUserById(userId);
          if (user && user.deletedAt === null) sendDetached(mail, user.email, newDeviceMail(label, now));
        }
        return outcome;
      } catch {
        // Aucune donnee dans le journal (une erreur d'envoi peut contenir l'adresse).
        // eslint-disable-next-line no-console
        console.error("[compte] alerte d'appareil inconnu impossible");
        return "ERROR";
      }
    },
  };
}
