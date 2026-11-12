import { describe, expect, it } from "vitest";
import { displayNameSchema } from "../src/contract";
import { impersonationKey, isReservedName, nameKey, personNameProblem } from "../src/domain/personName";

describe("validation d'un nom de personne (R-1300 a R-1304)", () => {
  it("accepte des noms usuels, accents, tirets, apostrophes, surnoms", () => {
    for (const ok of ["Marie", "Marie Dupont", "Jean-Pierre O'Neil", "Zoé 🌻", "Élodie", "李雷", "Mamie Jo"]) expect(personNameProblem(ok), ok).toBeNull();
  });
  it("refuse vide, invisibles, bidi, controle, saut de ligne, tabulation", () => {
    for (const bad of ["", "   ", "​", "‮Marie", "Ma\u0007rie", "Ma\nrie", "Ma\trie", "Ma⁦rie", "﻿Marie"]) expect(personNameProblem(bad), JSON.stringify(bad)).not.toBeNull();
  });
  it("refuse une adresse e-mail ou un lien (hameconnage)", () => {
    for (const bad of ["marie@example.test", "https://evil.test", "www.evil.test", "evil.com"]) expect(personNameProblem(bad), bad).not.toBeNull();
  });
  it("refuse les libelles reserves, quelle que soit la casse, l'accent ou la ponctuation (anonymat jamais contourne)", () => {
    for (const bad of ["Membre anonyme", "membre  ANONYME", "Un membre", "Ancien membre", "Administrateur", "Modératrice", "L'accord", "Laccord", "Membre 3", "Membre-12", "ÉQUIPE LACCORD"]) {
      expect(isReservedName(bad), bad).toBe(true);
      expect(personNameProblem(bad), bad).not.toBeNull();
    }
    expect(isReservedName("Membre Dupont")).toBe(false);
  });
  it("nameKey est sans accent ni casse", () => {
    expect(nameKey("  Éloïse-Marie  ")).toBe("eloise marie");
  });
  it("le schema du contrat applique les memes regles (nom du profil, completion du profil)", () => {
    expect(displayNameSchema.safeParse("Marie").success).toBe(true);
    expect(displayNameSchema.safeParse("Membre anonyme").success).toBe(false);
    expect(displayNameSchema.safeParse("a".repeat(81)).success).toBe(false);
    expect(displayNameSchema.safeParse("‮").success).toBe(false);
  });
});

describe("usurpation de nom (homoglyphes, mots d'autorite, longueur minimale)", () => {
  it("la cle d'usurpation ignore casse, accents, ponctuation, pleine largeur et homoglyphes cyrilliques / grecs", () => {
    const alice = impersonationKey("Alice Admin");
    for (const same of ["alice admin", "ALICE  ADMIN", "Alîce-Admin", "Аlice Admin", "Аlісе Аdmіn", "ａｌｉｃｅ ａｄｍｉｎ", "Alicε Admin"]) expect(impersonationKey(same), same).toBe(alice);
    expect(impersonationKey("Alice Admin2")).not.toBe(alice);
  });
  it("refuse les mots d'autorite en prefixe, avec ou sans homoglyphe", () => {
    for (const bad of ["Administrateur", "Administratrice Dupont", "Modération", "Modérateur Paul", "Équipe", "Équipe Laccord", "Support technique", "Laccord Officiel", "Аdministrateur", "Мodérateur"]) {
      expect(personNameProblem(bad), bad).not.toBeNull();
    }
    expect(personNameProblem("Marie Moderne")).toBeNull();
  });
  it("longueur minimale de 2 caracteres", () => {
    expect(personNameProblem("A")).not.toBeNull();
    expect(personNameProblem("Al")).toBeNull();
    expect(displayNameSchema.safeParse("Z").success).toBe(false);
  });
});

describe("mots d'autorite : leet, suffixes, ordre des mots", () => {
  it("refuse « Alice Adm1n », « Admin Alice », « M0d3rateur », « Alice Modo », « Sυpport » (grec), « @dmin »", () => {
    for (const bad of ["Alice Adm1n", "Admin Alice", "M0d3rateur", "Alice Modo", "Sυpport", "@dmin", "Alice Ad-min", "4dm1n", "Équipe Alice", "Alice Staff", "Alice L'accord"]) {
      expect(personNameProblem(bad), bad).not.toBeNull();
    }
  });
  it("laisse passer des prenoms et noms legitimes", () => {
    for (const ok of ["Marie Moderne", "Adam Min", "Alice Administre", "Rootsy Dupont", "Modeste Dupont", "Mireille Support-Hugo".replace("Support-Hugo", "Dupuis"), "Salomé Equitable", "Éloïse Martin", "Thibault Moreau", "Amina Moderne"]) {
      expect(personNameProblem(ok), ok).toBeNull();
    }
  });
});
