import { describe, expect, it } from "vitest";
import type { TodoActionDto } from "@laccord/api/contract";
import { todoHere } from "../src/lib/groupTodo";

const action = (id: string, groupId: string): TodoActionDto =>
  ({ id, kind: "VOTE_FINAL", groupId, groupName: groupId, projectId: null, projectName: null, sujetId: id, title: `T${id}`, echeance: null, count: 1, urgent: false }) as unknown as TodoActionDto;

describe("todoHere : carte « À faire ici »", () => {
  it("absente (null) quand le groupe n'a aucune action : pas de carte vide", () => {
    expect(todoHere([], "g1")).toBeNull();
    expect(todoHere([action("a", "g2")], "g1")).toBeNull();
  });
  it("ne garde que les actions du groupe courant, dans l'ordre de la liste de l'accueil", () => {
    const result = todoHere([action("a", "g1"), action("b", "g2"), action("c", "g1")], "g1")!;
    expect(result.lines.map((l) => l.id)).toEqual(["a", "c"]);
    expect(result.others).toBe(0);
  });
  it("3 lignes au plus et « les N autres » : lignes + autres = actions du groupe dans la liste", () => {
    const all = Array.from({ length: 7 }, (_, i) => action(`x${i}`, "g1")).concat([action("y", "g2")]);
    const result = todoHere(all, "g1")!;
    expect(result.lines).toHaveLength(3);
    expect(result.others).toBe(4);
    expect(result.lines.length + result.others).toBe(all.filter((a) => a.groupId === "g1").length);
  });
  it("exactement 3 actions : pas de lien « autres »", () => {
    expect(todoHere([action("a", "g1"), action("b", "g1"), action("c", "g1")], "g1")!.others).toBe(0);
  });
});
