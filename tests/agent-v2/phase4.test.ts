import test from "node:test";
import assert from "node:assert/strict";
import {
  canStoreMemoryCandidate,
  containsSensitiveMemoryContent,
  hasMemorySignal,
  shouldRefreshUserMemorySummary,
} from "../../src/server/agent-memory.js";

test("Phase 4 only accepts allowlisted memory kinds and high-confidence statements", () => {
  const base = {
    kind: "preference",
    key: "response format",
    value: "Prefers concise step-by-step explanations",
    confidence: 0.92,
    userMessage: "Please keep your explanations concise and step by step.",
    action: "add",
  };
  assert.equal(canStoreMemoryCandidate(base), true);
  assert.equal(canStoreMemoryCandidate({ ...base, kind: "medical_profile" }), false);
  assert.equal(canStoreMemoryCandidate({ ...base, confidence: 0.7 }), false);
});

test("Phase 4 does not store sensitive identity, credential or health content", () => {
  assert.equal(containsSensitiveMemoryContent("My BVN is 12345678901"), true);
  assert.equal(containsSensitiveMemoryContent("My password is qwerty"), true);
  assert.equal(containsSensitiveMemoryContent("I have a diagnosed health condition"), true);
  assert.equal(containsSensitiveMemoryContent("I prefer short answers"), false);
  assert.equal(containsSensitiveMemoryContent("I run a small printing business"), false);
});

test("Phase 4 financial context requires an explicit remember request", () => {
  const candidate = {
    kind: "financial_context",
    key: "monthly savings target",
    value: "NGN 50,000 monthly savings target",
    confidence: 0.96,
    action: "add",
  };
  assert.equal(canStoreMemoryCandidate({
    ...candidate,
    userMessage: "My savings target is NGN 50,000 monthly.",
  }), false);
  assert.equal(canStoreMemoryCandidate({
    ...candidate,
    userMessage: "Please remember my savings target is NGN 50,000 monthly.",
  }), true);
});

test("Phase 4 only deletes memories after an explicit forget request", () => {
  const candidate = {
    kind: "preference",
    key: "reply style",
    value: "",
    confidence: 0.95,
    action: "delete",
  };
  assert.equal(canStoreMemoryCandidate({
    ...candidate,
    userMessage: "I prefer shorter answers.",
  }), false);
  assert.equal(canStoreMemoryCandidate({
    ...candidate,
    userMessage: "Please forget my old reply style preference.",
  }), true);
});

test("Phase 4 allows an explicit forget request to delete financial context", () => {
  assert.equal(canStoreMemoryCandidate({
    kind: "financial_context",
    key: "savings target",
    value: "",
    confidence: 0.95,
    action: "delete",
    userMessage: "Please forget my savings target.",
  }), true);
});

test("Phase 4 user summary refreshes after ten new facts, one week, or invalidation", () => {
  assert.equal(shouldRefreshUserMemorySummary({
    activeMemoryCount: 2, newMemoriesSinceSummary: 0, lastSummaryAt: "2026-11-22T10:00:00Z",
    summaryInvalidated: true,
    now: Date.parse("2026-11-23T10:00:00Z"),
  }), true);
  assert.equal(shouldRefreshUserMemorySummary({
    activeMemoryCount: 12, newMemoriesSinceSummary: 10, lastSummaryAt: "2026-11-22T10:00:00Z",
    now: Date.parse("2026-11-23T10:00:00Z"),
  }), true);
  assert.equal(shouldRefreshUserMemorySummary({
    activeMemoryCount: 12, newMemoriesSinceSummary: 1, lastSummaryAt: "2026-11-01T10:00:00Z",
    now: Date.parse("2026-11-23T10:00:00Z"),
  }), true);
  assert.equal(shouldRefreshUserMemorySummary({
    activeMemoryCount: 12, newMemoriesSinceSummary: 1, lastSummaryAt: "2026-11-22T10:00:00Z",
    now: Date.parse("2026-11-23T10:00:00Z"),
  }), false);
});

test("Phase 4 summary is not generated for an empty memory collection", () => {
  assert.equal(shouldRefreshUserMemorySummary({
    activeMemoryCount: 0, newMemoriesSinceSummary: 0, lastSummaryAt: null,
  }), false);
});

test("Phase 4 skips ordinary chat and detects user-stated memories", () => {
  assert.equal(hasMemorySignal("Hello, how are you today?"), false);
  assert.equal(hasMemorySignal("What is compound interest?"), false);
  assert.equal(hasMemorySignal("I prefer short answers."), true);
  assert.equal(hasMemorySignal("I am based in Lagos."), true);
  assert.equal(hasMemorySignal("Please remember my business is called Northstar Prints."), true);
  assert.equal(hasMemorySignal("I am a software engineer."), true);
});

test("Phase 4 rejects religious, political, sexual-orientation and health facts", () => {
  assert.equal(containsSensitiveMemoryContent("I am Christian."), true);
  assert.equal(containsSensitiveMemoryContent("I support a political party."), true);
  assert.equal(containsSensitiveMemoryContent("I am bisexual."), true);
  assert.equal(containsSensitiveMemoryContent("I have diabetes."), true);
});
