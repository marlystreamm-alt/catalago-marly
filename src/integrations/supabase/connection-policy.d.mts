type Mode = "production" | "test";
type TargetInput = {mode?: string; url?: string; appOrigin?: string; testRef?: string};
type Target = {mode: Mode; url: string; appOrigin: string};
export function validateTarget(cfg: TargetInput): Target;
export function validatePublic(cfg: TargetInput & {key?: string; browserOrigin?: string}): Target & {key: string; callback: string};
export function validateService(cfg: TargetInput & {key?: string}): Target & {key: string};
export function allowScheduled(cfg: TargetInput & {enabled?: string; context?: string}): boolean;
export function selectServiceKey(cfg: {mode?: string; productionKey?: string; testKey?: string}): string;
