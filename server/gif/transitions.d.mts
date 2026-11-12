export const TRANSITIONS: readonly ['slide', 'push', 'fade', 'cut', 'zoom'];
export type Transition = (typeof TRANSITIONS)[number];
export function nextTransition(current: string | null | undefined, rand?: () => number): Transition;
