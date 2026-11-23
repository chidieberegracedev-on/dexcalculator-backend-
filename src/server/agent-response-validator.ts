import Ajv, { type AnySchema } from "ajv";
import { AGENT_STRUCTURED_RESPONSE_SCHEMA } from "./agent-response-contract.js";

const ajv = new Ajv({ allErrors: true, strict: false });
const validate = ajv.compile(AGENT_STRUCTURED_RESPONSE_SCHEMA as unknown as AnySchema);

export interface AgentResponseValidation {
  valid: boolean;
  errors: string[];
}

export function validateAgentResponse(value: unknown): AgentResponseValidation {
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
