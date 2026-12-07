import { readFile, rename, writeFile } from "node:fs/promises";
import {
  EMPTY_SIMULATOR_FIXTURES,
  parseSimulatorFixtures,
  type SimulatorFixtureSet,
  type SimulatorFixtureSource,
  serializeSimulatorFixtures,
} from "@atlas/gateways";

/** Reads the demo fixture file on every request; a missing file means no fixtures. */
export function readSimulatorFixtures(path: string): SimulatorFixtureSource {
  return async (signal) => {
    let text: string;
    try {
      text = await readFile(path, { encoding: "utf8", ...(signal ? { signal } : {}) });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return EMPTY_SIMULATOR_FIXTURES;
      throw error;
    }
    return parseSimulatorFixtures(JSON.parse(text));
  };
}

/** Replaces the fixture file atomically so the worker never reads a partial document. */
export async function writeSimulatorFixtures(
  path: string,
  fixtures: SimulatorFixtureSet,
): Promise<void> {
  const temporary = `${path}.${process.pid}.tmp`;
  await writeFile(temporary, serializeSimulatorFixtures(fixtures), { mode: 0o600 });
  await rename(temporary, path);
}
