import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { describe, expect, it } from "vitest";

// Static checks for the import rules documented in src/modules/README.md.

const srcRoot = fileURLToPath(new URL("../../src/", import.meta.url));
const appRoot = path.join(srcRoot, "app");
const modulesRoot = path.join(srcRoot, "modules");
const sharedLayers = ["clients", "idempotency", "middleware", "plugins"];

interface LocalImport {
  importer: string;
  target: string;
  runtime: boolean;
  allTypeSpecifiers: boolean;
}

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return full.endsWith(".ts") && !full.endsWith(".d.ts") ? [full] : [];
  });
}

function localImports(file: string): LocalImport[] {
  const source = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest);
  const imports: LocalImport[] = [];

  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement) && !ts.isExportDeclaration(statement)) continue;

    const specifier = statement.moduleSpecifier;
    if (!specifier || !ts.isStringLiteral(specifier) || !specifier.text.startsWith(".")) continue;

    let typeOnly: boolean;
    let allTypeSpecifiers = false;

    if (ts.isImportDeclaration(statement)) {
      const clause = statement.importClause;
      typeOnly = clause?.isTypeOnly === true;
      const named = clause?.namedBindings;
      allTypeSpecifiers =
        !typeOnly &&
        clause?.name === undefined &&
        named !== undefined &&
        ts.isNamedImports(named) &&
        named.elements.length > 0 &&
        named.elements.every((element) => element.isTypeOnly);
    } else {
      typeOnly = statement.isTypeOnly;
    }

    imports.push({
      importer: file,
      target: path.resolve(path.dirname(file), specifier.text).replace(/\.js$/, ".ts"),
      runtime: !typeOnly,
      allTypeSpecifiers,
    });
  }

  return imports;
}

/** Feature module that owns a file, or undefined for files outside src/modules. */
function owningModule(file: string): string | undefined {
  const relative = path.relative(modulesRoot, file);
  if (relative.startsWith("..")) return undefined;
  const [moduleName, ...rest] = relative.split(path.sep);
  return rest.length > 0 ? moduleName : undefined;
}

const display = (file: string) => path.relative(srcRoot, file);
const files = sourceFiles(srcRoot);
const imports = files.flatMap(localImports);
const featureModules = readdirSync(modulesRoot).filter((name) =>
  statSync(path.join(modulesRoot, name)).isDirectory(),
);

describe("module boundaries", () => {
  it("resolves every local import to a source file", () => {
    const unresolved = imports
      .filter((edge) => !existsSync(edge.target))
      .map((edge) => `${display(edge.importer)} -> ${display(edge.target)}`);

    expect(unresolved).toEqual([]);
  });

  it.each(featureModules)("gives %s a public index with explicit exports", (moduleName) => {
    const index = path.join(modulesRoot, moduleName, "index.ts");

    expect(existsSync(index)).toBe(true);
    expect(readFileSync(index, "utf8")).toMatch(/^export /m);
    expect(readFileSync(index, "utf8")).not.toMatch(/^export \* from/m);
  });

  it("imports other modules only through their index", () => {
    const deepImports = imports
      .filter((edge) => {
        const targetModule = owningModule(edge.target);
        return (
          targetModule !== undefined &&
          owningModule(edge.importer) !== targetModule &&
          path.basename(edge.target) !== "index.ts"
        );
      })
      .map((edge) => `${display(edge.importer)} -> ${display(edge.target)}`);

    expect(deepImports).toEqual([]);
  });

  it("never imports a module's own index from inside the module", () => {
    const selfImports = imports
      .filter((edge) => {
        const moduleName = owningModule(edge.importer);
        return (
          moduleName !== undefined && edge.target === path.join(modulesRoot, moduleName, "index.ts")
        );
      })
      .map((edge) => display(edge.importer));

    expect(selfImports).toEqual([]);
  });

  it("reaches shared layers from feature modules only through their index", () => {
    const deepImports = imports
      .filter((edge) => {
        if (owningModule(edge.importer) === undefined) return false;
        const relative = path.relative(srcRoot, edge.target).split(path.sep);
        return sharedLayers.includes(relative[0] ?? "") && relative[1] !== "index.ts";
      })
      .map((edge) => `${display(edge.importer)} -> ${display(edge.target)}`);

    expect(deepImports).toEqual([]);
  });

  it("loads local code outside app only through index files", () => {
    const appImports = imports
      .filter((edge) => edge.importer.startsWith(`${appRoot}${path.sep}`))
      .filter((edge) => !edge.target.startsWith(`${appRoot}${path.sep}`))
      .filter((edge) => path.basename(edge.target) !== "index.ts")
      .map((edge) => display(edge.target));

    expect(appImports).toEqual([]);
  });

  it("uses `import type` when every imported name is a type", () => {
    // With verbatimModuleSyntax, `import { type A }` still loads the module at runtime.
    const retained = imports
      .filter((edge) => edge.allTypeSpecifiers)
      .map((edge) => `${display(edge.importer)} -> ${display(edge.target)}`);

    expect(retained).toEqual([]);
  });

  it("keeps worker source out of API tests", () => {
    const testsRoot = fileURLToPath(new URL("../", import.meta.url));
    const offenders = sourceFiles(testsRoot)
      .filter((file) => /["'](?:\.\.\/)+worker\/src\//.test(readFileSync(file, "utf8")))
      .map((file) => path.relative(testsRoot, file));

    expect(offenders).toEqual([]);
  });

  it("has no runtime import cycles", () => {
    const graph = new Map<string, string[]>();
    for (const edge of imports) {
      if (!edge.runtime) continue;
      graph.set(edge.importer, [...(graph.get(edge.importer) ?? []), edge.target]);
    }

    const cycles: string[] = [];
    const state = new Map<string, "visiting" | "done">();
    const stack: string[] = [];

    const visit = (file: string): void => {
      state.set(file, "visiting");
      stack.push(file);
      for (const next of graph.get(file) ?? []) {
        if (state.get(next) === "visiting") {
          cycles.push([...stack.slice(stack.indexOf(next)), next].map(display).join(" -> "));
        } else if (!state.has(next)) {
          visit(next);
        }
      }
      stack.pop();
      state.set(file, "done");
    };

    for (const file of files) if (!state.has(file)) visit(file);

    expect(cycles).toEqual([]);
  });
});
