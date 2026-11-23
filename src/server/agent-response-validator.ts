import Ajv, { type AnySchema, type ValidateFunction } from "ajv";
import { AGENT_STRUCTURED_RESPONSE_SCHEMA } from "./agent-response-contract.js";

const ajv = new Ajv({ allErrors: true, strict: false });
const validators = new WeakMap<object, ValidateFunction>();
const defaultSchema = AGENT_STRUCTURED_RESPONSE_SCHEMA as unknown as AnySchema;
const defaultValidator = ajv.compile(defaultSchema);
validators.set(defaultSchema as object, defaultValidator);

export interface AgentResponseValidation {
  valid: boolean;
  errors: string[];
}

function getValidator(schema: AnySchema): ValidateFunction {
  const key = schema as object;
  const cached = validators.get(key);
  if (cached) return cached;
  const compiled = ajv.compile(schema);
  validators.set(key, compiled);
  return compiled;
}

export function validateAgentResponse(
  value: unknown,
  schema: AnySchema = defaultSchema,
): AgentResponseValidation {
  const validate = getValidator(schema);
  const valid = validate(value) === true;
  return {
    valid,
    errors: valid
      ? []
      : (validate.errors ?? []).map((error) => {
          const location = error.instancePath || "$";
          return `${location} ${error.message ?? "is invalid"}`;
        }).slice(0, 30),
  };
}
