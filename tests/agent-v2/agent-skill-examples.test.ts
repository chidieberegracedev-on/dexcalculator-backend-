import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { validateAgentResponse } from "../../src/server/agent-response-validator.js";
import { AGENT_SKILL_PACKAGES } from "../../src/server/agent-skills.generated.js";

test("every skill has a strict canonical example for every allowed block", () => {
  const root = join(process.cwd(), "skills");
  const directories = readdirSync(root, { withFileTypes: true }).filter((entry) => entry.isDirectory());
  assert.equal(directories.length, AGENT_SKILL_PACKAGES.length);
  for (const directory of directories) {
    const source = readFileSync(join(root, directory.name, "skill.md"), "utf8");
    const frontMatter = source.match(/^---\n([\s\S]*?)\n---/);
    assert.ok(frontMatter, `${directory.name} must have front matter`);
    const allowedLine = frontMatter[1]!.split("\n").find((line) => line.startsWith("allowed_blocks:"));
    assert.ok(allowedLine, `${directory.name} missing allowed_blocks`);
    const allowed = allowedLine!.slice("allowed_blocks:".length).trim().replace(/^\[/,"").replace(/\]$/,"")
      .split(",").map((item) => item.trim()).filter(Boolean);
    const examples = new Map<string, unknown>();
    const regex = /<!-- canonical-example:([a-z_]+) -->\s*`{3}json\s*([\s\S]*?)`{3}/g;
    for (const match of source.matchAll(regex)) {
      const type = match[1]!;
      assert.ok(!examples.has(type), `${directory.name} duplicates ${type} example`);
      examples.set(type, JSON.parse(match[2]!));
    }
    for (const type of allowed) {
      const block = examples.get(type);
      assert.ok(block, `${directory.name} is missing canonical example for ${type}`);
      assert.equal((block as Record<string,unknown>).type, type, `${directory.name} example marker/type mismatch`);
      const envelope = {
        version:"1.0",schemaVersion:"1.0",mode:"answer",title:null,
        summaryText:"Shape-only example.",blocks:[
          {id:"example-opening",type:"paragraph",text:"Shape-only example.",tone:"normal",title:null,fallbackText:"Shape-only example."},
          block
        ],
        continuationSuggestions:[],continuationChips:[],isPartial:false,partialReason:null
      };
      const result = validateAgentResponse(envelope);
      assert.equal(result.valid,true,`${directory.name}/${type}: ${result.errors.join("; ")}`);
    }
  }
});
