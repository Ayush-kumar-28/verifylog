import { z } from 'zod';
import { UpstreamError } from '../core/errors.js';

/**
 * Extract a JSON object from raw or markdown-fenced LLM text output.
 */
export function extractJsonObject(raw) {
  if (!raw || typeof raw !== 'string') {
    throw new UpstreamError('LLM returned an empty response.');
  }
  const trimmed = raw.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)\s*```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  const first = candidate.indexOf('{');
  const last = candidate.lastIndexOf('}');
  if (first === -1 || last <= first) {
    throw new UpstreamError('LLM did not return a valid JSON object.');
  }
  try {
    return JSON.parse(candidate.slice(first, last + 1));
  } catch (err) {
    throw new UpstreamError(`Failed to parse LLM JSON output: ${err.message}`);
  }
}

/**
 * Convert a Zod v3 schema into a Gemini-compatible JSON Schema (zero additionalProperties).
 */
export function zodToGeminiSchema(schema) {
  const def = schema?._def;
  if (!def) {
    return { type: 'string' };
  }

  switch (def.typeName) {
    case z.ZodFirstPartyTypeKind.ZodOptional:
    case z.ZodFirstPartyTypeKind.ZodDefault:
      return zodToGeminiSchema(def.innerType);

    case z.ZodFirstPartyTypeKind.ZodNullable: {
      const inner = zodToGeminiSchema(def.innerType);
      return { ...inner, nullable: true };
    }

    case z.ZodFirstPartyTypeKind.ZodString:
      return { type: 'string', ...(schema.description ? { description: schema.description } : {}) };

    case z.ZodFirstPartyTypeKind.ZodNumber:
      return {
        type: def.checks?.some((c) => c.kind === 'int') ? 'integer' : 'number',
        ...(schema.description ? { description: schema.description } : {}),
      };

    case z.ZodFirstPartyTypeKind.ZodBoolean:
      return { type: 'boolean', ...(schema.description ? { description: schema.description } : {}) };

    case z.ZodFirstPartyTypeKind.ZodEnum:
      return { type: 'string', enum: [...def.values] };

    case z.ZodFirstPartyTypeKind.ZodLiteral:
      return { type: typeof def.value === 'number' ? 'number' : 'string', enum: [def.value] };

    case z.ZodFirstPartyTypeKind.ZodArray:
      return {
        type: 'array',
        items: zodToGeminiSchema(def.type),
        ...(schema.description ? { description: schema.description } : {}),
      };

    case z.ZodFirstPartyTypeKind.ZodObject: {
      const shape = typeof def.shape === 'function' ? def.shape() : def.shape;
      const properties = {};
      const required = [];

      for (const [key, fieldSchema] of Object.entries(shape)) {
        properties[key] = zodToGeminiSchema(fieldSchema);
        const isOpt =
          fieldSchema instanceof z.ZodOptional || fieldSchema instanceof z.ZodDefault;
        if (!isOpt) {
          required.push(key);
        }
      }

      const obj = { type: 'object', properties };
      if (required.length > 0) {
        obj.required = required;
      }
      if (schema.description) {
        obj.description = schema.description;
      }
      return obj;
    }

    default:
      return { type: 'string' };
  }
}

/**
 * Validate parsed LLM JSON strictly against a Zod schema.
 */
export function parseWithSchema(rawText, zodSchema, providerLabel) {
  const parsedJson = extractJsonObject(rawText);
  const result = zodSchema.safeParse(parsedJson);
  if (!result.success) {
    const summary = result.error.issues
      .slice(0, 4)
      .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
      .join('; ');
    throw new UpstreamError(`${providerLabel} returned invalid structured JSON (${summary}).`);
  }
  return result.data;
}
