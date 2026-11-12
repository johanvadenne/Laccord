/**
 * Validateur minimal d'OpenAPI 3.0 (sous-ensemble produit par @hono/zod-openapi) pour comparer les REPONSES REELLES des routes au
 * contrat publie : types, `nullable`, `required`, `enum`, `items`, `$ref`, `anyOf/oneOf/allOf`, `additionalProperties`. Une propriété
 * absente du schéma est signalée (dérive du contrat), comme une propriété requise manquante ou un `null` non déclaré `nullable`.
 */
export type Schema = {
  $ref?: string;
  type?: string;
  nullable?: boolean;
  enum?: unknown[];
  properties?: Record<string, Schema>;
  required?: string[];
  items?: Schema;
  anyOf?: Schema[];
  oneOf?: Schema[];
  allOf?: Schema[];
  additionalProperties?: boolean | Schema;
  format?: string;
  minimum?: number;
  maximum?: number;
};

export interface OpenApiDoc {
  paths: Record<string, Record<string, { responses: Record<string, { content?: Record<string, { schema?: Schema }> }> }>>;
  components?: { schemas?: Record<string, Schema> };
}

export function validate(value: unknown, schema: Schema, doc: OpenApiDoc, path = "$"): string[] {
  if (schema.$ref) {
    const name = schema.$ref.replace("#/components/schemas/", "");
    const target = doc.components?.schemas?.[name];
    return target ? validate(value, target, doc, path) : [`${path}: référence inconnue ${schema.$ref}`];
  }
  if (value === null) return schema.nullable === true || (schema.anyOf ?? schema.oneOf ?? []).some((s) => validate(null, s, doc, path).length === 0) ? [] : [`${path}: null non autorisé (le schéma n'est pas nullable)`];
  if (schema.allOf) return schema.allOf.flatMap((s) => validate(value, s, doc, path));
  for (const key of ["anyOf", "oneOf"] as const) {
    const alternatives = schema[key];
    if (alternatives) {
      const results = alternatives.map((s) => validate(value, s, doc, path));
      return results.some((r) => r.length === 0) ? [] : [`${path}: aucune alternative ne correspond (${results.map((r) => r[0]).join(" | ")})`];
    }
  }
  const errors: string[] = [];
  if (schema.enum && !schema.enum.includes(value)) errors.push(`${path}: valeur ${JSON.stringify(value)} hors énumération ${JSON.stringify(schema.enum)}`);
  switch (schema.type) {
    case "string":
      if (typeof value !== "string") errors.push(`${path}: chaîne attendue, reçu ${typeof value}`);
      else if (schema.format === "date-time" && Number.isNaN(Date.parse(value))) errors.push(`${path}: date-time invalide`);
      break;
    case "number":
    case "integer":
      if (typeof value !== "number" || !Number.isFinite(value)) errors.push(`${path}: nombre attendu, reçu ${typeof value}`);
      else if (schema.type === "integer" && !Number.isInteger(value)) errors.push(`${path}: entier attendu`);
      break;
    case "boolean":
      if (typeof value !== "boolean") errors.push(`${path}: booléen attendu, reçu ${typeof value}`);
      break;
    case "array":
      if (!Array.isArray(value)) errors.push(`${path}: tableau attendu`);
      else if (schema.items) value.forEach((item, i) => errors.push(...validate(item, schema.items as Schema, doc, `${path}[${i}]`)));
      break;
    case "object":
    default:
      if (schema.type === "object" || schema.properties) {
        if (typeof value !== "object" || Array.isArray(value)) {
          errors.push(`${path}: objet attendu`);
          break;
        }
        const record = value as Record<string, unknown>;
        const props = schema.properties ?? {};
        for (const key of schema.required ?? []) if (!(key in record)) errors.push(`${path}.${key}: propriété requise absente`);
        for (const [key, v] of Object.entries(record)) {
          if (key in props) errors.push(...validate(v, props[key] as Schema, doc, `${path}.${key}`));
          else if (typeof schema.additionalProperties === "object") errors.push(...validate(v, schema.additionalProperties, doc, `${path}.${key}`));
          else if (schema.additionalProperties !== true) errors.push(`${path}.${key}: propriété absente du contrat`);
        }
      }
  }
  return errors;
}

/** Schéma de la réponse `status` d'une opération, avec les chemins paramétrés rapprochés d'un chemin réel. */
export function responseSchema(doc: OpenApiDoc, method: string, concretePath: string, status: number): Schema | null {
  const pathOnly = concretePath.split("?")[0] as string;
  for (const [template, operations] of Object.entries(doc.paths)) {
    const regex = new RegExp(`^${template.replace(/\{[^}]+\}/g, "[^/]+")}$`);
    if (!regex.test(pathOnly)) continue;
    const op = operations[method.toLowerCase()];
    const schema = op?.responses[String(status)]?.content?.["application/json"]?.schema;
    if (schema) return schema;
  }
  return null;
}
