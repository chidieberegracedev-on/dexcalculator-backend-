import test from "node:test";
import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  executeAgentLibraryToolCall,
  getAgentLibraryToolDeclarations,
  parseAgentLibraryToolCalls,
} from "../../src/server/agent-library-tools.js";

const db = {} as SupabaseClient;

test("Library exposes strict metadata search, exact metadata get and selective read tools", () => {
  const declarations = getAgentLibraryToolDeclarations();
  assert.deepEqual(declarations.map((item) => item.name), [
    "agent_library_search", "agent_library_get", "agent_library_read",
  ]);
  for (const declaration of declarations) {
    assert.equal(declaration.strict, true);
    const parameters = declaration.parameters as Record<string, any>;
    assert.equal(parameters.additionalProperties, false);
    assert.ok(Array.isArray(parameters.required));
  }
  const read = declarations[2]!.parameters as Record<string, any>;
  assert.deepEqual(read.required, ["resource_type", "resource_id", "scope", "path", "query", "page_range"]);
});

test("Library parser accepts only its three private server tools", () => {
  const calls = parseAgentLibraryToolCalls({ output: [
    { type: "function_call", name: "agent_library_search", call_id: "lib_1", arguments: JSON.stringify({
      query: "invoice pdf", scope: "user_library", kind: "all", limit: 6,
    }) },
    { type: "function_call", name: "agent_library_get", call_id: "lib_2", arguments: {
      resource_type: "uploaded_file", resource_id: "00000000-0000-4000-8000-000000000001", scope: "user_library",
    } },
    { type: "function_call", name: "agent_library_read", call_id: "lib_3", arguments: "{}" },
    { type: "function_call", name: "run_android_action", call_id: "android_1", arguments: "{}" },
  ] });
  assert.equal(calls.length, 3);
  assert.deepEqual(calls.map((call) => call.name), [
    "agent_library_search", "agent_library_get", "agent_library_read",
  ]);
});

test("Library search rejects malformed requests before any database access", async () => {
  const result = await executeAgentLibraryToolCall(db, {
    userId: "00000000-0000-4000-8000-000000000001",
    threadId: "00000000-0000-4000-8000-000000000002",
    call: { callId: "bad", name: "agent_library_search", arguments: {
      query: "x", scope: "all_threads", kind: "all", limit: 999,
    } },
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, "INVALID_LIBRARY_SEARCH_ARGUMENTS");
});

test("Library metadata get requires a real discovered resource UUID and an explicit scope", async () => {
  const result = await executeAgentLibraryToolCall(db, {
    userId: "00000000-0000-4000-8000-000000000001",
    threadId: "00000000-0000-4000-8000-000000000002",
    call: { callId: "bad", name: "agent_library_get", arguments: {
      resource_type: "generated_artifact", resource_id: "not-an-id", scope: "user_library",
    } },
  });
  assert.equal(result.ok, false);
  assert.equal(result.code, "INVALID_LIBRARY_GET_ARGUMENTS");
});

test("Library read requires exact artifact paths or one bounded uploaded-file selector", async () => {
  const invalidArtifactPath = await executeAgentLibraryToolCall(db, {
    userId: "00000000-0000-4000-8000-000000000001",
    threadId: "00000000-0000-4000-8000-000000000002",
    call: { callId: "bad_path", name: "agent_library_read", arguments: {
      resource_type: "generated_artifact",
      resource_id: "00000000-0000-4000-8000-000000000003",
      scope: "user_library",
      path: "../secrets.env",
      query: null,
      page_range: null,
    } },
  });
  assert.equal(invalidArtifactPath.ok, false);
  assert.equal(invalidArtifactPath.code, "INVALID_ARTIFACT_PATH");

  const ambiguousUploadRead = await executeAgentLibraryToolCall(db, {
    userId: "00000000-0000-4000-8000-000000000001",
    threadId: "00000000-0000-4000-8000-000000000002",
    call: { callId: "ambiguous", name: "agent_library_read", arguments: {
      resource_type: "uploaded_file",
      resource_id: "00000000-0000-4000-8000-000000000003",
      scope: "user_library",
      path: null,
      query: "revenue",
      page_range: { start_page: 1, end_page: 2 },
    } },
  });
  assert.equal(ambiguousUploadRead.ok, false);
  assert.equal(ambiguousUploadRead.code, "UPLOADED_FILE_READ_REQUIRES_QUERY_OR_PAGE_RANGE");
});

test("Library parser rejects a missing tool call ID", () => {
  assert.throws(() => parseAgentLibraryToolCalls({ output: [
    { type: "function_call", name: "agent_library_search", arguments: "{}" },
  ] }), /AGENT_LIBRARY_TOOL_CALL_ID_MISSING/);
});
