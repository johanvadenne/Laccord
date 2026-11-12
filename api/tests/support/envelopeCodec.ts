import { createEnvelopeCodec } from "../../src/domain/pollSecret";

/** Chiffrement des enveloppes pour les tests d'integration (une seule cle de test). */
export const testCodec = createEnvelopeCodec({ current: "cle-de-test-sondages" });
