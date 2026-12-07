import { context } from "nsh";

export { createNavStack, NavPage, NavStack } from "nsh/base";

export const PageBottomInset = context<() => number>(() => 0);
