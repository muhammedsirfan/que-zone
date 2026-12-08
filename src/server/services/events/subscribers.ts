/**
 * The one place where modules react to events (PLAN §9). Register handlers here with `subscribe`, without
 * editing the module that emits. The MVP sends no automatic notifications (PLAN Q26), so it is empty.
 */
export function registerSubscribers(): void {}
