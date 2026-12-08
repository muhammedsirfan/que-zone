import { registerSubscribers } from './subscribers';

registerSubscribers();

export { dispatchPending, subscribe, type DomainEvent, type EventHandler } from './dispatch.service';
export { emit } from './events.service';
