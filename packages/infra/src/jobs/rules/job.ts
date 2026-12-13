import {
  type DispatchMoneyRuleRunsPayload,
  JOB_NAMES,
  JobPayloadSchemas,
  type ProcessMoneyRuleRunPayload,
} from "@atlas/contract";
import { defineJob } from "../../queue/definition.js";

export const processMoneyRuleRunJob = defineJob<ProcessMoneyRuleRunPayload>({
  name: JOB_NAMES.processMoneyRuleRun,
  parse: (value) => JobPayloadSchemas[JOB_NAMES.processMoneyRuleRun].parse(value),
});

export const dispatchMoneyRuleRunsJob = defineJob<DispatchMoneyRuleRunsPayload>({
  name: JOB_NAMES.dispatchMoneyRuleRuns,
  parse: (value) => JobPayloadSchemas[JOB_NAMES.dispatchMoneyRuleRuns].parse(value),
});
