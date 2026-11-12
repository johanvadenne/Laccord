import { createVoteEnvelopeCodec } from "../../src/domain/voteSecret";

/** Chiffrement des enveloppes du vote final pour les tests d'integration (une seule cle de test). */
export const testVoteCodec = createVoteEnvelopeCodec({ current: "cle-de-test-sondages" });
